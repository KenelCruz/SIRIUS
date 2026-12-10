import {
  interpretarNdvi,
  validarRangoFechasNdvi,
  type RespuestaNdviServidor,
} from '../domain/satelite';
import type {
  AnalisisSatelitalParcela,
  ConfiguracionSateliteVersion,
  Ruta,
} from '../types/domain';
import { obtenerFechaHoyAST } from '../domain/tecnico';

export interface EstadoSateliteServidor {
  credencialesDisponibles: boolean;
  consultasHoy: number;
  fechaContador: string;
}

export function extraerPoligonoWgs84DeRuta(
  ruta: Pick<Ruta, 'features'>
): { type: 'Polygon'; coordinates: number[][][] } | null {
  const polygonFeature =
    ruta.features.find((f) => f.geometryType === 'Polygon' && f.points.length >= 3) ??
    ruta.features.find((f) => f.points.length >= 3);

  if (!polygonFeature) {
    return null;
  }

  const ring: number[][] = polygonFeature.points
    .filter((pt) => Number.isFinite(pt.lon) && Number.isFinite(pt.lat))
    .map((pt) => [Number(pt.lon.toFixed(7)), Number(pt.lat.toFixed(7))]);

  if (ring.length < 3) {
    return null;
  }

  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

export async function consultarEstadoSateliteServidor(
  sessionToken: string,
  fetchFn: typeof fetch = fetch
): Promise<EstadoSateliteServidor> {
  const res = await fetchFn('/api/satelite/estado', {
    method: 'GET',
    headers: {
      'x-session-token': sessionToken,
    },
  });

  if (!res.ok) {
    throw new Error('No se pudo verificar el estado satelital del servidor.');
  }

  const data = (await res.json()) as Partial<EstadoSateliteServidor>;
  return {
    credencialesDisponibles: Boolean(data.credencialesDisponibles),
    consultasHoy: typeof data.consultasHoy === 'number' ? data.consultasHoy : 0,
    fechaContador:
      typeof data.fechaContador === 'string' ? data.fechaContador : obtenerFechaHoyAST(),
  };
}

export async function solicitarCalculoNdviServidor(params: {
  sessionToken: string;
  ruta: Pick<Ruta, 'id' | 'codigoParcela' | 'nombre' | 'features'>;
  fechaInicio: string;
  fechaFin: string;
  incluirMiniatura?: boolean;
  sateliteConfig: ConfiguracionSateliteVersion;
  hoyIso?: string;
  fetchFn?: typeof fetch;
}): Promise<{
  analisis: AnalisisSatelitalParcela;
  consultasHoy?: number;
}> {
  const {
    sessionToken,
    ruta,
    fechaInicio,
    fechaFin,
    incluirMiniatura = false,
    sateliteConfig,
    hoyIso,
    fetchFn = fetch,
  } = params;

  if (!sateliteConfig.habilitado) {
    throw new Error('Análisis satelital deshabilitado');
  }

  const rangoCheck = validarRangoFechasNdvi({
    fechaInicio,
    fechaFin,
    hoyIso,
  });
  if (!rangoCheck.valido) {
    throw new Error(rangoCheck.error || 'Rango de fechas inválido para consulta NDVI.');
  }

  const geometria = extraerPoligonoWgs84DeRuta(ruta);
  if (!geometria) {
    throw new Error('La parcela debe contener un polígono válido en WGS84 para calcular NDVI.');
  }

  const res = await fetchFn('/api/satelite/ndvi', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-session-token': sessionToken,
    },
    body: JSON.stringify({
      parcelaId: ruta.id,
      geometria,
      fechaInicio,
      fechaFin,
      incluirMiniatura,
      habilitado: sateliteConfig.habilitado,
      limiteDiario: sateliteConfig.limiteDiarioConsultas,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<RespuestaNdviServidor> & {
    error?: string;
  };

  if (!res.ok || !payload.ok || typeof payload.ndviPromedio !== 'number') {
    throw new Error(payload.error || 'No se pudo calcular el NDVI satelital.');
  }

  const interpretacion = interpretarNdvi(payload.ndviPromedio);
  const analisis: AnalisisSatelitalParcela = {
    parcelaId: ruta.id,
    parcelaCodigo: ruta.codigoParcela,
    parcelaNombre: ruta.nombre,
    fechaCalculoIso: hoyIso ?? obtenerFechaHoyAST(),
    fechaInicio,
    fechaFin,
    ndviPromedio: payload.ndviPromedio,
    ndviMinimo:
      typeof payload.ndviMinimo === 'number' ? payload.ndviMinimo : payload.ndviPromedio,
    ndviMaximo:
      typeof payload.ndviMaximo === 'number' ? payload.ndviMaximo : payload.ndviPromedio,
    fechaImagen:
      typeof payload.fechaImagen === 'string' ? payload.fechaImagen : fechaFin,
    porcentajeNubes:
      typeof payload.porcentajeNubes === 'number' ? payload.porcentajeNubes : 0,
    clasificacion: interpretacion.clasificacion,
    etiquetaClasificacion: interpretacion.etiqueta,
    configVersion: sateliteConfig.version,
    ...(incluirMiniatura && typeof payload.miniaturaDataUrl === 'string'
      ? { miniaturaDataUrl: payload.miniaturaDataUrl }
      : {}),
  };

  return {
    analisis,
    consultasHoy: typeof payload.consultasHoy === 'number' ? payload.consultasHoy : undefined,
  };
}
