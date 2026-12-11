import {
  esFechaIsoClimaValida,
  type DatosClimaDiario,
} from '../domain/clima';
import { obtenerFechaHoyAST } from '../domain/tecnico';
import {
  construirUrlOpenMeteo,
  normalizarRespuestaOpenMeteo,
} from '../server/climaService';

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
  const { url, rutaFecha } = construirUrlOpenMeteo({
    lat: params.lat,
    lon: params.lon,
    fechaRaw: params.fechaIso,
    hoyIso,
  });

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
    fechaConsultaApiIso: rutaFecha.fechaConsultaApiIso,
    fuente: rutaFecha.fuente,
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

  const key = `${lat.toFixed(3)},${lon.toFixed(3)}::${fechaSegura}::v2`;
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
