import {
  clasificarCodigoWmo,
  determinarFuenteClimaPorFecha,
  esFechaIsoClimaValida,
  type DatosClimaDiario,
  type DiaPronosticoClima,
  type FuenteDatosClima,
  type VentanaHorariaClima,
} from '../domain/clima';
import { obtenerFechaHoyAST, sumarDiasIso } from '../domain/tecnico';

export interface DependenciasClimaServidor {
  fetchFn?: typeof fetch;
  hoyIso?: () => string;
  ahoraMs?: () => number;
}

interface EntradaCacheClima {
  expiraEnMs: number;
  datos: DatosClimaDiario;
}

const TTL_CACHE_CLIMA_MS = 30 * 60 * 1000;
const cacheClimaMemoria = new Map<string, EntradaCacheClima>();

export function reiniciarCacheClimaParaPruebas() {
  cacheClimaMemoria.clear();
}

function calcularIrradianciaWm2(mjPorM2: number | null): number | null {
  if (mjPorM2 === null || !Number.isFinite(mjPorM2) || mjPorM2 < 0) return null;
  // Conversión aproximada de radiación solar diaria (MJ/m² sobre ~11.5h diurnas en el Caribe) a W/m² pico/medio diurno
  return Math.round((mjPorM2 * 1_000_000) / (11.5 * 3600));
}

function construirVentanasHorarias(
  hourly: Record<string, unknown> | undefined,
  fechaObjetivoIso: string
): VentanaHorariaClima[] {
  if (!hourly || !Array.isArray(hourly.time)) return [];

  const times = hourly.time as unknown[];
  const temps = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
  const winds = Array.isArray(hourly.wind_speed_10m) ? hourly.wind_speed_10m : [];
  const gusts = Array.isArray(hourly.wind_gusts_10m) ? hourly.wind_gusts_10m : [];
  const precips = Array.isArray(hourly.precipitation) ? hourly.precipitation : [];
  const probs = Array.isArray(hourly.precipitation_probability)
    ? hourly.precipitation_probability
    : [];
  const clouds = Array.isArray(hourly.cloud_cover) ? hourly.cloud_cover : [];
  const codes = Array.isArray(hourly.weather_code) ? hourly.weather_code : [];

  const resultado: VentanaHorariaClima[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const t = typeof times[i] === 'string' ? (times[i] as string) : '';
    if (!t.startsWith(fechaObjetivoIso)) continue;
    const hora = t.slice(11, 13);
    const hNum = Number(hora);
    if (!Number.isInteger(hNum) || hNum < 6 || hNum > 18) continue;

    const horaFinNum = Math.min(23, hNum + 1);
    resultado.push({
      horaInicio: `${String(hNum).padStart(2, '0')}:00`,
      horaFin: `${String(horaFinNum).padStart(2, '0')}:00`,
      temperaturaC: Number(temps[i] ?? 27),
      vientoKmh: Number(winds[i] ?? 0),
      rafagasKmh: Number(gusts[i] ?? winds[i] ?? 0),
      precipitacionMm: Number(precips[i] ?? 0),
      probabilidadLluviaPct: Number(probs[i] ?? 0),
      nubosidadPct: Number(clouds[i] ?? 0),
      codigoWmo: Number(codes[i] ?? 0),
    });
  }

  return resultado;
}

export function normalizarRespuestaOpenMeteo(params: {
  payload: Record<string, unknown>;
  lat: number;
  lon: number;
  fechaSolicitadaIso: string;
  fechaConsultaApiIso: string;
  fuente: FuenteDatosClima;
}): DatosClimaDiario {
  const daily = (params.payload.daily ?? {}) as Record<string, unknown>;
  const dates = Array.isArray(daily.time) ? (daily.time as string[]) : [];
  let idx = dates.findIndex((d) => d === params.fechaConsultaApiIso);
  if (idx < 0) idx = 0;

  if (dates.length === 0) {
    throw new Error('Open-Meteo no devolvió datos diarios para las coordenadas solicitadas.');
  }

  const pickNumAt = (
    key: string,
    index: number,
    fallback: number | null = null
  ): number | null => {
    const arr = daily[key];
    if (!Array.isArray(arr)) return fallback;
    const val = Number(arr[index]);
    return Number.isFinite(val) ? val : fallback;
  };

  const pickStrAt = (key: string, index: number): string | undefined => {
    const arr = daily[key];
    if (!Array.isArray(arr)) return undefined;
    const val = arr[index];
    return typeof val === 'string' && val.trim() ? val : undefined;
  };

  const codigoWmo = pickNumAt('weather_code', idx, 0) ?? 0;
  const infoWmo = clasificarCodigoWmo(codigoWmo);

  const ventanasHorarias = construirVentanasHorarias(
    params.payload.hourly as Record<string, unknown> | undefined,
    dates[idx] ?? params.fechaConsultaApiIso
  );

  const nubosidadDesdeHoras =
    ventanasHorarias.length > 0
      ? Math.round(
          ventanasHorarias.reduce((sum, v) => sum + v.nubosidadPct, 0) /
            ventanasHorarias.length
        )
      : null;

  const radiacionSolarMjM2 = pickNumAt('shortwave_radiation_sum', idx, null);
  const irradianciaMediaWm2 = calcularIrradianciaWm2(radiacionSolarMjM2);

  const pronosticoExtendido: DiaPronosticoClima[] = [];
  for (let i = idx; i < Math.min(dates.length, idx + 14); i += 1) {
    const fechaDia = dates[i];
    if (!fechaDia) continue;
    const wCode = pickNumAt('weather_code', i, 0) ?? 0;
    const wInfo = clasificarCodigoWmo(wCode);
    const radMj = pickNumAt('shortwave_radiation_sum', i, null);
    pronosticoExtendido.push({
      fechaIso: fechaDia,
      codigoWmo: wCode,
      descripcionClima: wInfo.descripcion,
      categoriaClima: wInfo.categoria,
      temperaturaMaxC: Number((pickNumAt('temperature_2m_max', i, 30) ?? 30).toFixed(1)),
      temperaturaMinC: Number((pickNumAt('temperature_2m_min', i, 22) ?? 22).toFixed(1)),
      precipitacionMm: Number((pickNumAt('precipitation_sum', i, 0) ?? 0).toFixed(1)),
      probabilidadLluviaPct: pickNumAt('precipitation_probability_max', i, null),
      vientoMaxKmh: Number((pickNumAt('wind_speed_10m_max', i, 0) ?? 0).toFixed(1)),
      rafagasMaxKmh: Number((pickNumAt('wind_gusts_10m_max', i, 0) ?? 0).toFixed(1)),
      direccionVientoDeg: pickNumAt('wind_direction_10m_dominant', i, null),
      irradianciaMediaWm2: calcularIrradianciaWm2(radMj),
      uvMax: pickNumAt('uv_index_max', i, null),
      nubosidadPct: pickNumAt('cloud_cover_mean', i, null),
    });
  }

  return {
    lat: Number(params.lat.toFixed(5)),
    lon: Number(params.lon.toFixed(5)),
    fechaSolicitadaIso: params.fechaSolicitadaIso,
    fechaEfectivaIso: dates[idx] ?? params.fechaConsultaApiIso,
    fuente: params.fuente,
    zonaHoraria:
      typeof params.payload.timezone === 'string'
        ? params.payload.timezone
        : 'America/Santo_Domingo',
    codigoWmo,
    descripcionClima: infoWmo.descripcion,
    categoriaClima: infoWmo.categoria,
    temperaturaMaxC: Number((pickNumAt('temperature_2m_max', idx, 30) ?? 30).toFixed(1)),
    temperaturaMinC: Number((pickNumAt('temperature_2m_min', idx, 22) ?? 22).toFixed(1)),
    precipitacionMm: Number((pickNumAt('precipitation_sum', idx, 0) ?? 0).toFixed(1)),
    probabilidadLluviaPct: pickNumAt('precipitation_probability_max', idx, null),
    vientoMaxKmh: Number((pickNumAt('wind_speed_10m_max', idx, 0) ?? 0).toFixed(1)),
    rafagasMaxKmh: Number((pickNumAt('wind_gusts_10m_max', idx, 0) ?? 0).toFixed(1)),
    direccionVientoDeg: pickNumAt('wind_direction_10m_dominant', idx, null),
    radiacionSolarMjM2,
    irradianciaMediaWm2,
    nubosidadPct: pickNumAt('cloud_cover_mean', idx, nubosidadDesdeHoras),
    uvMax: pickNumAt('uv_index_max', idx, null),
    amanecerIso: pickStrAt('sunrise', idx),
    atardecerIso: pickStrAt('sunset', idx),
    ventanasHorarias,
    pronosticoExtendido,
  };
}

export function construirUrlOpenMeteo(params: {
  lat: number;
  lon: number;
  fechaRaw: string;
  hoyIso: string;
}): {
  url: string;
  rutaFecha: ReturnType<typeof determinarFuenteClimaPorFecha>;
} {
  const rutaFecha = determinarFuenteClimaPorFecha(params.fechaRaw, params.hoyIso);
  const esArchivo =
    rutaFecha.fuente === 'archivo_historico' || rutaFecha.fuente === 'referencia_estacional';

  const dailyFields = esArchivo
    ? 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,shortwave_radiation_sum,sunrise,sunset'
    : 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,shortwave_radiation_sum,cloud_cover_mean,uv_index_max,sunrise,sunset';

  const hourlyFields = esArchivo
    ? 'temperature_2m,precipitation,cloud_cover,wind_speed_10m,wind_gusts_10m,weather_code'
    : 'temperature_2m,precipitation,precipitation_probability,cloud_cover,wind_speed_10m,wind_gusts_10m,weather_code';

  let url: string;
  if (rutaFecha.fuente === 'pronostico' || rutaFecha.usarPastDaysForecast) {
    const qs = new URLSearchParams({
      latitude: params.lat.toFixed(5),
      longitude: params.lon.toFixed(5),
      daily: dailyFields,
      hourly: hourlyFields,
      timezone: 'America/Santo_Domingo',
    });
    if (rutaFecha.usarPastDaysForecast) {
      qs.set('past_days', '7');
      qs.set('forecast_days', '14');
    } else {
      const maxForecastIso = sumarDiasIso(params.hoyIso, 15);
      const candidatoFin = sumarDiasIso(rutaFecha.fechaConsultaApiIso, 13);
      const endIso = candidatoFin <= maxForecastIso ? candidatoFin : maxForecastIso;
      qs.set('start_date', rutaFecha.fechaConsultaApiIso);
      qs.set('end_date', endIso);
    }
    url = `https://api.open-meteo.com/v1/forecast?${qs.toString()}`;
  } else {
    const maxArchiveIso = sumarDiasIso(params.hoyIso, -4);
    const candidatoFin = sumarDiasIso(rutaFecha.fechaConsultaApiIso, 13);
    const endIso =
      candidatoFin <= maxArchiveIso
        ? candidatoFin
        : maxArchiveIso >= rutaFecha.fechaConsultaApiIso
        ? maxArchiveIso
        : rutaFecha.fechaConsultaApiIso;
    const qs = new URLSearchParams({
      latitude: params.lat.toFixed(5),
      longitude: params.lon.toFixed(5),
      start_date: rutaFecha.fechaConsultaApiIso,
      end_date: endIso,
      daily: dailyFields,
      hourly: hourlyFields,
      timezone: 'America/Santo_Domingo',
    });
    url = `https://archive-api.open-meteo.com/v1/archive?${qs.toString()}`;
  }

  return { url, rutaFecha };
}

export async function procesarSolicitudClima(
  rawParams: { lat?: unknown; lon?: unknown; fecha?: unknown },
  deps?: DependenciasClimaServidor
): Promise<{
  status: number;
  body: { ok: true; clima: DatosClimaDiario } | { ok: false; error: string };
}> {
  const lat = Number(rawParams.lat);
  const lon = Number(rawParams.lon);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return {
      status: 400,
      body: { ok: false, error: 'Las coordenadas WGS84 (lat/lon) del KMZ/KML son inválidas.' },
    };
  }

  const hoyIso = deps?.hoyIso ? deps.hoyIso() : obtenerFechaHoyAST();
  const fechaRaw =
    typeof rawParams.fecha === 'string' && rawParams.fecha.trim()
      ? rawParams.fecha.trim()
      : hoyIso;

  if (!esFechaIsoClimaValida(fechaRaw)) {
    return {
      status: 400,
      body: { ok: false, error: 'La fecha consultada debe tener formato YYYY-MM-DD válido.' },
    };
  }

  const ahoraMs = deps?.ahoraMs ? deps.ahoraMs() : Date.now();
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}::${fechaRaw}::${hoyIso}::v2`;
  const cached = cacheClimaMemoria.get(cacheKey);
  if (cached && cached.expiraEnMs > ahoraMs) {
    return { status: 200, body: { ok: true, clima: cached.datos } };
  }

  const { url, rutaFecha } = construirUrlOpenMeteo({
    lat,
    lon,
    fechaRaw,
    hoyIso,
  });
  const fetchFn = deps?.fetchFn ?? fetch;

  try {
    const response = await fetchFn(url, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return {
        status: 502,
        body: {
          ok: false,
          error: `No se pudo obtener el reporte climático para esa ubicación (${response.status}).`,
        },
      };
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const clima = normalizarRespuestaOpenMeteo({
      payload,
      lat,
      lon,
      fechaSolicitadaIso: fechaRaw,
      fechaConsultaApiIso: rutaFecha.fechaConsultaApiIso,
      fuente: rutaFecha.fuente,
    });

    cacheClimaMemoria.set(cacheKey, {
      expiraEnMs: ahoraMs + TTL_CACHE_CLIMA_MS,
      datos: clima,
    });

    return {
      status: 200,
      body: { ok: true, clima },
    };
  } catch {
    return {
      status: 504,
      body: {
        ok: false,
        error: 'No se pudo conectar con el servicio meteorológico en este momento.',
      },
    };
  }
}
