import {
  determinarFuenteClimaPorFecha,
  esFechaIsoClimaValida,
  type DatosClimaDiario,
} from '../domain/clima';
import { obtenerFechaHoyAST } from '../domain/tecnico';
import { normalizarRespuestaOpenMeteo } from '../server/climaService';

interface CacheEntradaCliente {
  expiraEnMs: number;
  datos: DatosClimaDiario;
}

const TTL_CLIENTE_MS = 20 * 60 * 1000;
const cacheCliente = new Map<string, CacheEntradaCliente>();

async function consultarOpenMeteoDirecto(params: {
  lat: number;
  lon: number;
  fechaIso: string;
  signal?: AbortSignal;
}): Promise<DatosClimaDiario> {
  const hoyIso = obtenerFechaHoyAST();
  const ruta = determinarFuenteClimaPorFecha(params.fechaIso, hoyIso);

  const dailyFields =
    ruta.fuente === 'archivo_historico' || ruta.fuente === 'referencia_estacional'
      ? 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset'
      : 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,cloud_cover_mean,uv_index_max,sunrise,sunset';

  const hourlyFields =
    ruta.fuente === 'archivo_historico' || ruta.fuente === 'referencia_estacional'
      ? 'temperature_2m,precipitation,cloud_cover,wind_speed_10m,wind_gusts_10m,weather_code'
      : 'temperature_2m,precipitation,precipitation_probability,cloud_cover,wind_speed_10m,wind_gusts_10m,weather_code';

  let url: string;
  if (ruta.fuente === 'pronostico' || ruta.usarPastDaysForecast) {
    const qs = new URLSearchParams({
      latitude: params.lat.toFixed(5),
      longitude: params.lon.toFixed(5),
      daily: dailyFields,
      hourly: hourlyFields,
      timezone: 'America/Santo_Domingo',
    });
    if (ruta.usarPastDaysForecast) {
      qs.set('past_days', '7');
      qs.set('forecast_days', '1');
    } else {
      qs.set('start_date', ruta.fechaConsultaApiIso);
      qs.set('end_date', ruta.fechaConsultaApiIso);
    }
    url = `https://api.open-meteo.com/v1/forecast?${qs.toString()}`;
  } else {
    const qs = new URLSearchParams({
      latitude: params.lat.toFixed(5),
      longitude: params.lon.toFixed(5),
      start_date: ruta.fechaConsultaApiIso,
      end_date: ruta.fechaConsultaApiIso,
      daily: dailyFields,
      hourly: hourlyFields,
      timezone: 'America/Santo_Domingo',
    });
    url = `https://archive-api.open-meteo.com/v1/archive?${qs.toString()}`;
  }

  const res = await fetch(url, { signal: params.signal });
  if (!res.ok) {
    throw new Error(`No se pudo obtener el reporte climático (${res.status}).`);
  }
  const payload = (await res.json()) as Record<string, unknown>;
  return normalizarRespuestaOpenMeteo({
    payload,
    lat: params.lat,
    lon: params.lon,
    fechaSolicitadaIso: params.fechaIso,
    fechaConsultaApiIso: ruta.fechaConsultaApiIso,
    fuente: ruta.fuente,
  });
}

export async function obtenerClimaPorCoordenadasYFecha(params: {
  lat: number;
  lon: number;
  fechaIso: string;
  sessionToken?: string;
  signal?: AbortSignal;
  forzarRecarga?: boolean;
}): Promise<DatosClimaDiario> {
  const { lat, lon, fechaIso, sessionToken, signal, forzarRecarga = false } = params;

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('Coordenadas de parcela inválidas para consultar clima.');
  }
  const fechaSegura = esFechaIsoClimaValida(fechaIso) ? fechaIso : obtenerFechaHoyAST();

  const key = `${lat.toFixed(3)},${lon.toFixed(3)}::${fechaSegura}`;
  if (!forzarRecarga) {
    const cached = cacheCliente.get(key);
    if (cached && cached.expiraEnMs > Date.now()) {
      return cached.datos;
    }
  }

  let datos: DatosClimaDiario | null = null;
  if (sessionToken) {
    try {
      const qs = new URLSearchParams({
        lat: lat.toFixed(5),
        lon: lon.toFixed(5),
        fecha: fechaSegura,
      });
      const res = await fetch(`/api/clima?${qs.toString()}`, {
        headers: {
          'x-session-token': sessionToken,
        },
        signal,
      });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; clima?: DatosClimaDiario; error?: string };
        if (json.ok && json.clima) {
          datos = json.clima;
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        throw err;
      }
      // Continúa al respaldo directo si la ruta local no está disponible
    }
  }

  if (!datos) {
    datos = await consultarOpenMeteoDirecto({
      lat,
      lon,
      fechaIso: fechaSegura,
      signal,
    });
  }

  cacheCliente.set(key, {
    expiraEnMs: Date.now() + TTL_CLIENTE_MS,
    datos,
  });

  return datos;
}
