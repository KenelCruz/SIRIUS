import fs from 'fs';
import path from 'path';
import {
  LIMITE_DIARIO_SATELITE_DEFAULT,
  LIMITE_DIARIO_SATELITE_MAX,
  LIMITE_DIARIO_SATELITE_MIN,
  evaluarLimiteDiario,
  validarRangoFechasNdvi,
  type RespuestaNdviServidor,
} from '../domain/satelite';
import { obtenerFechaHoyAST, sumarDiasIso } from '../domain/tecnico';

export const MENSAJE_SATELITE_DESHABILITADO = 'Análisis satelital deshabilitado';

export interface CredencialesEarthEngine {
  projectId: string;
  serviceAccountKey: {
    client_email: string;
    private_key: string;
    [k: string]: unknown;
  };
}

export interface ResultadoEjecucionNdviGee {
  ndviPromedio: number;
  ndviMinimo: number;
  ndviMaximo: number;
  fechaImagen: string;
  porcentajeNubes: number;
  escenasEvaluadas: number;
  miniaturaDataUrl?: string;
}

export interface ContadorDiarioNdvi {
  fecha: string;
  count: number;
}

export interface DependenciasServicioNdvi {
  env?: Record<string, string | undefined>;
  repoRootDir?: string;
  hoyIso?: () => string;
  leerArchivo?: (filePath: string) => string;
  ejecutorGee?: (params: {
    credenciales: CredencialesEarthEngine;
    coordinates: number[][][];
    fechaInicio: string;
    fechaFin: string;
    incluirMiniatura: boolean;
  }) => Promise<ResultadoEjecucionNdviGee>;
  contador?: ContadorDiarioNdvi;
}

const contadorGlobalMemoria: ContadorDiarioNdvi = {
  fecha: obtenerFechaHoyAST(),
  count: 0,
};

let eeAuthCacheKey: string | null = null;
let eeAuthPromise: Promise<any> | null = null;

export function reiniciarCacheEarthEngineParaPruebas() {
  eeAuthCacheKey = null;
  eeAuthPromise = null;
  contadorGlobalMemoria.fecha = obtenerFechaHoyAST();
  contadorGlobalMemoria.count = 0;
}

function obtenerContadorActual(
  contador: ContadorDiarioNdvi,
  hoyIso: string
): ContadorDiarioNdvi {
  if (contador.fecha !== hoyIso) {
    contador.fecha = hoyIso;
    contador.count = 0;
  }
  return contador;
}

/**
 * Lee y valida exclusivamente desde variables de entorno del servidor:
 * - EE_PROJECT_ID
 * - EE_SERVICE_ACCOUNT_FILE (ruta absoluta fuera del repositorio)
 * Nunca expone credenciales ni rutas en errores o respuestas.
 */
export function resolverCredencialesEarthEngine(params?: {
  env?: Record<string, string | undefined>;
  repoRootDir?: string;
  leerArchivo?: (filePath: string) => string;
}): CredencialesEarthEngine | null {
  const env = params?.env ?? process.env;
  const projectId = typeof env.EE_PROJECT_ID === 'string' ? env.EE_PROJECT_ID.trim() : '';
  const rawFile =
    typeof env.EE_SERVICE_ACCOUNT_FILE === 'string' ? env.EE_SERVICE_ACCOUNT_FILE.trim() : '';

  if (!projectId || !rawFile) {
    return null;
  }

  if (!path.isAbsolute(rawFile)) {
    return null;
  }

  const resolvedFile = path.resolve(rawFile);
  if (params?.repoRootDir) {
    const resolvedRepo = path.resolve(params.repoRootDir);
    const repoPrefix = resolvedRepo.endsWith(path.sep) ? resolvedRepo : `${resolvedRepo}${path.sep}`;
    if (resolvedFile === resolvedRepo || resolvedFile.startsWith(repoPrefix)) {
      return null;
    }
  }

  try {
    const readFn = params?.leerArchivo ?? ((fp: string) => fs.readFileSync(fp, 'utf-8'));
    const rawJson = readFn(resolvedFile);
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : '';
    const privateKey = typeof parsed.private_key === 'string' ? parsed.private_key.trim() : '';

    if (
      !clientEmail ||
      !clientEmail.includes('@') ||
      !privateKey ||
      !privateKey.includes('BEGIN') ||
      !privateKey.includes('PRIVATE KEY')
    ) {
      return null;
    }

    return {
      projectId,
      serviceAccountKey: {
        ...parsed,
        client_email: clientEmail,
        private_key: privateKey,
      },
    };
  } catch {
    return null;
  }
}

export function normalizarPoligonoWgs84(
  geometria: unknown
): { valido: true; coordinates: number[][][] } | { valido: false; error: string } {
  if (!geometria || typeof geometria !== 'object') {
    return { valido: false, error: 'Se requiere la geometría del polígono en formato WGS84.' };
  }

  const obj = geometria as Record<string, unknown>;
  const geom =
    obj.type === 'Feature' && obj.geometry && typeof obj.geometry === 'object'
      ? (obj.geometry as Record<string, unknown>)
      : obj;

  let rawRings: unknown;
  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    rawRings = geom.coordinates;
  } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates) && Array.isArray(geom.coordinates[0])) {
    rawRings = geom.coordinates[0];
  } else {
    return {
      valido: false,
      error: 'La geometría debe ser un polígono GeoJSON válido en WGS84.',
    };
  }

  if (!Array.isArray(rawRings) || rawRings.length === 0 || !Array.isArray(rawRings[0])) {
    return {
      valido: false,
      error: 'El polígono no contiene un anillo exterior válido de coordenadas.',
    };
  }

  const normalizedRings: number[][][] = [];
  for (const ringCandidate of rawRings) {
    if (!Array.isArray(ringCandidate) || ringCandidate.length < 3) {
      return {
        valido: false,
        error: 'Cada anillo del polígono requiere al menos 3 vértices WGS84.',
      };
    }

    const ring: number[][] = [];
    for (const pt of ringCandidate) {
      if (!Array.isArray(pt) || pt.length < 2) {
        return { valido: false, error: 'Coordenada de vértice inválida en el polígono.' };
      }
      const lon = Number(pt[0]);
      const lat = Number(pt[1]);
      if (
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        lon < -180 ||
        lon > 180 ||
        lat < -90 ||
        lat > 90
      ) {
        return {
          valido: false,
          error: 'Las coordenadas del polígono deben estar en grados WGS84 válidos.',
        };
      }
      ring.push([Number(lon.toFixed(7)), Number(lat.toFixed(7))]);
    }

    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ring.push([first[0], first[1]]);
    }

    if (ring.length < 4) {
      return {
        valido: false,
        error: 'El polígono cerrado debe tener al menos 4 coordenadas.',
      };
    }

    normalizedRings.push(ring);
  }

  const outer = normalizedRings[0];
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of outer) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  if (maxLon - minLon <= 0 || maxLat - minLat <= 0) {
    return {
      valido: false,
      error: 'El polígono de la parcela tiene área nula o coordenadas colineales.',
    };
  }

  return { valido: true, coordinates: normalizedRings };
}

export function traducirErrorEarthEngine(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object' && 'status' in err && 'message' in err) {
    const custom = err as { status?: unknown; message?: unknown };
    if (typeof custom.status === 'number' && typeof custom.message === 'string') {
      return { status: custom.status, message: custom.message };
    }
  }

  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('permission') ||
    lower.includes('unauth') ||
    lower.includes('credential') ||
    lower.includes('invalid_grant') ||
    lower.includes('403') ||
    lower.includes('401')
  ) {
    return {
      status: 503,
      message: MENSAJE_SATELITE_DESHABILITADO,
    };
  }

  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
    return {
      status: 429,
      message: 'Se alcanzó temporalmente el límite de consultas de Earth Engine. Intenta más tarde.',
    };
  }

  if (
    lower.includes('timeout') ||
    lower.includes('deadline') ||
    lower.includes('timed out') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      status: 504,
      message: 'El servicio de Earth Engine tardó demasiado o no respondió. Intenta nuevamente.',
    };
  }

  if (lower.includes('geometry') || lower.includes('polygon') || lower.includes('region')) {
    return {
      status: 400,
      message: 'La geometría de la parcela no pudo procesarse en Earth Engine.',
    };
  }

  return {
    status: 502,
    message: 'No se pudo completar el análisis satelital NDVI en este momento.',
  };
}

async function inicializarEarthEngine(credenciales: CredencialesEarthEngine): Promise<any> {
  const cacheKey = `${credenciales.projectId}::${credenciales.serviceAccountKey.client_email}`;
  if (eeAuthPromise && eeAuthCacheKey === cacheKey) {
    return eeAuthPromise;
  }

  eeAuthCacheKey = cacheKey;
  eeAuthPromise = (async () => {
    const eeMod = await import('@google/earthengine');
    const ee = (eeMod as { default?: any }).default ?? eeMod;

    await new Promise<void>((resolve, reject) => {
      ee.data.authenticateViaPrivateKey(
        credenciales.serviceAccountKey,
        () => {
          ee.initialize(
            null,
            null,
            () => resolve(),
            (initErr: unknown) =>
              reject(
                new Error(
                  typeof initErr === 'string'
                    ? initErr
                    : 'No se pudo inicializar Earth Engine.'
                )
              ),
            null,
            credenciales.projectId
          );
        },
        (authErr: unknown) =>
          reject(
            new Error(
              typeof authErr === 'string'
                ? authErr
                : 'Error de autenticación con Google Earth Engine.'
            )
          )
      );
    });

    return ee;
  })();

  try {
    return await eeAuthPromise;
  } catch (err) {
    eeAuthCacheKey = null;
    eeAuthPromise = null;
    throw err;
  }
}

export async function ejecutarNdviConEarthEngine(params: {
  credenciales: CredencialesEarthEngine;
  coordinates: number[][][];
  fechaInicio: string;
  fechaFin: string;
  incluirMiniatura: boolean;
}): Promise<ResultadoEjecucionNdviGee> {
  const ee = await inicializarEarthEngine(params.credenciales);
  const aoi = ee.Geometry.Polygon(params.coordinates);
  const fechaFinExclusiva = sumarDiasIso(params.fechaFin, 1);

  const coleccion = ee
    .ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(aoi)
    .filterDate(params.fechaInicio, fechaFinExclusiva)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20));

  const prepararImagenNdvi = (image: any) => {
    // Máscara de nubes y sombras usando banda de clasificación de escenas (SCL)
    const scl = image.select('SCL');
    const mascaraDespejada = scl
      .neq(1)
      .and(scl.neq(3))
      .and(scl.neq(8))
      .and(scl.neq(9))
      .and(scl.neq(10));
    const ndvi = image
      .updateMask(mascaraDespejada)
      .normalizedDifference(['B8', 'B4'])
      .rename('NDVI');
    return ndvi.copyProperties(image, ['system:time_start', 'CLOUDY_PIXEL_PERCENTAGE']);
  };

  const coleccionNdvi = coleccion.map(prepararImagenNdvi).sort('system:time_start', false);
  const compuesto = coleccionNdvi.median().clip(aoi);

  const reductor = ee.Reducer.mean()
    .combine({ reducer2: ee.Reducer.min(), sharedInputs: true })
    .combine({ reducer2: ee.Reducer.max(), sharedInputs: true });

  const estadisticas = compuesto.reduceRegion({
    reducer: reductor,
    geometry: aoi,
    scale: 10,
    maxPixels: 1e8,
    bestEffort: true,
  });

  const masReciente = ee.Image(coleccionNdvi.first());

  const resumenPayload = ee.Dictionary({
    count: coleccionNdvi.size(),
    stats: estadisticas,
    fechaImagenMs: ee.Algorithms.If(
      coleccionNdvi.size().gt(0),
      masReciente.get('system:time_start'),
      null
    ),
    porcentajeNubes: ee.Algorithms.If(
      coleccionNdvi.size().gt(0),
      masReciente.get('CLOUDY_PIXEL_PERCENTAGE'),
      null
    ),
  });

  const evaluado = await new Promise<{
    count?: number;
    stats?: { NDVI_mean?: number | null; NDVI_min?: number | null; NDVI_max?: number | null };
    fechaImagenMs?: number | null;
    porcentajeNubes?: number | null;
  }>((resolve, reject) => {
    resumenPayload.evaluate((res: any, err: any) => {
      if (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      resolve(res ?? {});
    });
  });

  const count = Number(evaluado.count ?? 0);
  if (!Number.isFinite(count) || count <= 0) {
    throw {
      status: 404,
      message:
        'No se encontraron imágenes Sentinel-2 con cobertura de nubes menor a 20% para esta parcela en el rango seleccionado.',
    };
  }

  const mean = evaluado.stats?.NDVI_mean;
  const min = evaluado.stats?.NDVI_min;
  const max = evaluado.stats?.NDVI_max;

  if (
    typeof mean !== 'number' ||
    !Number.isFinite(mean) ||
    typeof min !== 'number' ||
    !Number.isFinite(min) ||
    typeof max !== 'number' ||
    !Number.isFinite(max)
  ) {
    throw {
      status: 422,
      message:
        'Los píxeles de la parcela quedaron cubiertos por nubes o sombras tras aplicar la máscara SCL. Amplía el rango de fechas.',
    };
  }

  let miniaturaDataUrl: string | undefined;
  if (params.incluirMiniatura) {
    const thumbUrl = await new Promise<string>((resolve, reject) => {
      compuesto.getThumbURL(
        {
          min: -0.2,
          max: 0.9,
          palette: ['8c510a', 'd8b365', 'f6e8c3', 'a6d96a', '1a9850'],
          dimensions: 360,
          region: aoi,
          format: 'png',
        },
        (url: string, thumbErr: unknown) => {
          if (thumbErr || !url) {
            reject(new Error('No se pudo generar la miniatura NDVI.'));
            return;
          }
          resolve(url);
        }
      );
    });

    const thumbRes = await fetch(thumbUrl);
    if (thumbRes.ok) {
      const arrayBuf = await thumbRes.arrayBuffer();
      const base64 = Buffer.from(arrayBuf).toString('base64');
      miniaturaDataUrl = `data:image/png;base64,${base64}`;
    }
  }

  const fechaImagen =
    typeof evaluado.fechaImagenMs === 'number' && Number.isFinite(evaluado.fechaImagenMs)
      ? new Date(evaluado.fechaImagenMs).toISOString().slice(0, 10)
      : params.fechaFin;

  const porcentajeNubes =
    typeof evaluado.porcentajeNubes === 'number' && Number.isFinite(evaluado.porcentajeNubes)
      ? Number(evaluado.porcentajeNubes.toFixed(1))
      : 0;

  return {
    ndviPromedio: Number(mean.toFixed(3)),
    ndviMinimo: Number(min.toFixed(3)),
    ndviMaximo: Number(max.toFixed(3)),
    fechaImagen,
    porcentajeNubes,
    escenasEvaluadas: count,
    ...(miniaturaDataUrl ? { miniaturaDataUrl } : {}),
  };
}

export async function procesarSolicitudNdvi(
  rawBody: unknown,
  deps?: DependenciasServicioNdvi
): Promise<{ status: number; body: RespuestaNdviServidor | { ok: false; error: string } }> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;

  // 1. Verificar interruptor activo antes de cualquier validación externa o llamada a Earth Engine
  if (body.habilitado !== true) {
    return {
      status: 403,
      body: { ok: false, error: MENSAJE_SATELITE_DESHABILITADO },
    };
  }

  // 2. Verificar credenciales exclusivamente desde variables de entorno del servidor
  const credenciales = resolverCredencialesEarthEngine({
    env: deps?.env,
    repoRootDir: deps?.repoRootDir,
    leerArchivo: deps?.leerArchivo,
  });
  if (!credenciales) {
    return {
      status: 503,
      body: { ok: false, error: MENSAJE_SATELITE_DESHABILITADO },
    };
  }

  // 3. Validar entrada de parcela, fechas y geometría WGS84
  const parcelaId = typeof body.parcelaId === 'string' ? body.parcelaId.trim() : '';
  if (!parcelaId || parcelaId.length > 120) {
    return {
      status: 400,
      body: { ok: false, error: 'Se requiere un identificador de parcela válido.' },
    };
  }

  const hoyIso = deps?.hoyIso ? deps.hoyIso() : obtenerFechaHoyAST();
  const rangoCheck = validarRangoFechasNdvi({
    fechaInicio: typeof body.fechaInicio === 'string' ? body.fechaInicio : '',
    fechaFin: typeof body.fechaFin === 'string' ? body.fechaFin : '',
    hoyIso,
  });
  if (!rangoCheck.valido) {
    return {
      status: 400,
      body: { ok: false, error: rangoCheck.error || 'Rango de fechas inválido.' },
    };
  }

  const geomCheck = normalizarPoligonoWgs84(body.geometria);
  if (!geomCheck.valido) {
    return {
      status: 400,
      body: { ok: false, error: geomCheck.error },
    };
  }

  // 4. Evaluar contador diario en memoria del servidor
  const limiteRaw = Number(body.limiteDiario ?? LIMITE_DIARIO_SATELITE_DEFAULT);
  const limiteDiario = Number.isInteger(limiteRaw)
    ? Math.max(LIMITE_DIARIO_SATELITE_MIN, Math.min(LIMITE_DIARIO_SATELITE_MAX, limiteRaw))
    : LIMITE_DIARIO_SATELITE_DEFAULT;

  const contador = obtenerContadorActual(deps?.contador ?? contadorGlobalMemoria, hoyIso);
  const evalLimite = evaluarLimiteDiario({
    consultasHoy: contador.count,
    limiteDiario,
  });
  if (!evalLimite.permitido) {
    return {
      status: 429,
      body: {
        ok: false,
        error:
          evalLimite.mensaje ||
          'Se alcanzó el límite diario de consultas satelitales. Intenta nuevamente mañana.',
      },
    };
  }

  contador.count += 1;
  const incluirMiniatura = body.incluirMiniatura === true;

  try {
    const ejecutor = deps?.ejecutorGee ?? ejecutarNdviConEarthEngine;
    const resultado = await ejecutor({
      credenciales,
      coordinates: geomCheck.coordinates,
      fechaInicio: String(body.fechaInicio).trim(),
      fechaFin: String(body.fechaFin).trim(),
      incluirMiniatura,
    });

    return {
      status: 200,
      body: {
        ok: true,
        parcelaId,
        ndviPromedio: resultado.ndviPromedio,
        ndviMinimo: resultado.ndviMinimo,
        ndviMaximo: resultado.ndviMaximo,
        fechaImagen: resultado.fechaImagen,
        porcentajeNubes: resultado.porcentajeNubes,
        escenasEvaluadas: resultado.escenasEvaluadas,
        ...(incluirMiniatura && resultado.miniaturaDataUrl
          ? { miniaturaDataUrl: resultado.miniaturaDataUrl }
          : {}),
        consultasHoy: contador.count,
        limiteDiario,
      },
    };
  } catch (err: unknown) {
    const traducido = traducirErrorEarthEngine(err);
    return {
      status: traducido.status,
      body: { ok: false, error: traducido.message },
    };
  }
}

export function obtenerEstadoSateliteServidor(deps?: {
  env?: Record<string, string | undefined>;
  repoRootDir?: string;
  hoyIso?: () => string;
  leerArchivo?: (filePath: string) => string;
  contador?: ContadorDiarioNdvi;
}): {
  credencialesDisponibles: boolean;
  consultasHoy: number;
  fechaContador: string;
} {
  const hoyIso = deps?.hoyIso ? deps.hoyIso() : obtenerFechaHoyAST();
  const contador = obtenerContadorActual(deps?.contador ?? contadorGlobalMemoria, hoyIso);
  const credenciales = resolverCredencialesEarthEngine({
    env: deps?.env,
    repoRootDir: deps?.repoRootDir,
    leerArchivo: deps?.leerArchivo,
  });
  return {
    credencialesDisponibles: Boolean(credenciales),
    consultasHoy: contador.count,
    fechaContador: contador.fecha,
  };
}
