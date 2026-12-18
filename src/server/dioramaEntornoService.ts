import type {
  DioramaBiome,
  DioramaEntornoMapa,
  DioramaTileLayer,
  EntornoAguaOsm,
  EntornoEdificacionOsm,
  EntornoElevationGrid,
  EntornoViaOsm,
  EntornoZonaVerdeOsm,
  LatLonCoord,
} from '../types/diorama';
import { inferDominicanLocationFromCoords } from '../utils/osmGeocode';

export interface DependenciasDioramaServidor {
  fetchFn?: typeof fetch;
  ahoraMs?: () => number;
}

interface CacheEntornoEntry {
  expiraEnMs: number;
  data: DioramaEntornoMapa;
}

interface CacheTileEntry {
  expiraEnMs: number;
  contentType: string;
  buffer: Buffer;
}

const TTL_ENTORNO_MS = 30 * 60 * 1000;
const TTL_TILE_MS = 6 * 60 * 60 * 1000;
const MAX_TILE_CACHE_ENTRIES = 360;

const cacheEntorno = new Map<string, CacheEntornoEntry>();
const cacheTiles = new Map<string, CacheTileEntry>();

export function reiniciarCachesDioramaParaPruebas(): void {
  cacheEntorno.clear();
  cacheTiles.clear();
}

export function validarParametrosEntorno(params: {
  lat: unknown;
  lon: unknown;
  spanM: unknown;
}): { ok: true; lat: number; lon: number; spanM: number } | { ok: false; error: string } {
  const lat = Number(params.lat);
  const lon = Number(params.lon);
  const rawSpan = params.spanM === undefined ? 260 : Number(params.spanM);

  if (!Number.isFinite(lat) || lat < -85 || lat > 85) {
    return { ok: false, error: 'Latitud inválida para consulta de entorno 3D.' };
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { ok: false, error: 'Longitud inválida para consulta de entorno 3D.' };
  }
  const spanM = Number.isFinite(rawSpan)
    ? Math.max(60, Math.min(2800, Math.round(rawSpan)))
    : 260;
  return { ok: true, lat, lon, spanM };
}

export function construirUrlTileUpstream(params: {
  layer: unknown;
  z: unknown;
  x: unknown;
  y: unknown;
}):
  | { ok: true; layer: DioramaTileLayer; z: number; x: number; y: number; url: string }
  | { ok: false; error: string } {
  const layerRaw = typeof params.layer === 'string' ? params.layer.trim() : '';
  if (layerRaw !== 'satelite' && layerRaw !== 'osm' && layerRaw !== 'topo') {
    return { ok: false, error: 'Capa cartográfica no permitida.' };
  }
  const z = Number(params.z);
  const x = Number(params.x);
  const y = Number(params.y);
  if (!Number.isInteger(z) || z < 1 || z > 19) {
    return { ok: false, error: 'Nivel de zoom inválido (1-19).' };
  }
  const maxIndex = (1 << z) - 1;
  if (!Number.isInteger(x) || x < 0 || x > maxIndex || !Number.isInteger(y) || y < 0 || y > maxIndex) {
    return { ok: false, error: 'Índices de tile X/Y fuera de rango.' };
  }

  const url =
    layerRaw === 'satelite'
      ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
      : layerRaw === 'topo'
      ? `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`
      : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

  return { ok: true, layer: layerRaw, z, x, y, url };
}

function calcularBboxEntorno(lat: number, lon: number, spanM: number) {
  const halfM = Math.max(150, Math.min(1800, spanM * 1.35));
  const metersPerDegLat = 111132;
  const metersPerDegLon = Math.max(20000, 111320 * Math.cos((lat * Math.PI) / 180));
  const dLat = halfM / metersPerDegLat;
  const dLon = halfM / metersPerDegLon;
  return {
    minLat: Number((lat - dLat).toFixed(6)),
    maxLat: Number((lat + dLat).toFixed(6)),
    minLon: Number((lon - dLon).toFixed(6)),
    maxLon: Number((lon + dLon).toFixed(6)),
  };
}

async function fetchConTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function obtenerMallaElevacionDem(
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number },
  fetchFn: typeof fetch
): Promise<EntornoElevationGrid | null> {
  const rows = 6;
  const cols = 6;
  const lats: string[] = [];
  const lons: string[] = [];
  for (let r = 0; r < rows; r++) {
    const fracLat = r / (rows - 1);
    // Row 0 = north (maxLat), Row rows-1 = south (minLat)
    const lat = bbox.maxLat - fracLat * (bbox.maxLat - bbox.minLat);
    for (let c = 0; c < cols; c++) {
      const fracLon = c / (cols - 1);
      const lon = bbox.minLon + fracLon * (bbox.maxLon - bbox.minLon);
      lats.push(lat.toFixed(5));
      lons.push(lon.toFixed(5));
    }
  }

  try {
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats.join(',')}&longitude=${lons.join(',')}`;
    const res = await fetchConTimeout(
      fetchFn,
      url,
      { headers: { Accept: 'application/json' } },
      5000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { elevation?: unknown };
    if (!Array.isArray(data?.elevation) || data.elevation.length !== rows * cols) {
      return null;
    }
    const valuesM = data.elevation.map((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
    });
    return {
      minLat: bbox.minLat,
      maxLat: bbox.maxLat,
      minLon: bbox.minLon,
      maxLon: bbox.maxLon,
      rows,
      cols,
      valuesM,
    };
  } catch {
    return null;
  }
}

interface OsmElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  tags?: Record<string, string>;
  geometry?: Array<{ lat?: number; lon?: number }>;
}

function parseGeometry(raw?: Array<{ lat?: number; lon?: number }>): LatLonCoord[] {
  if (!Array.isArray(raw)) return [];
  const pts: LatLonCoord[] = [];
  for (const p of raw) {
    if (
      typeof p?.lat === 'number' &&
      typeof p?.lon === 'number' &&
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lon)
    ) {
      pts.push({ lat: p.lat, lon: p.lon });
    }
  }
  return pts;
}

function parseBuildingLevels(tags: Record<string, string>): number {
  const rawLevels = Number(tags['building:levels']);
  if (Number.isFinite(rawLevels) && rawLevels >= 1 && rawLevels <= 45) {
    return rawLevels;
  }
  const rawHeight = Number(String(tags.height || '').replace(/[^0-9.]/g, ''));
  if (Number.isFinite(rawHeight) && rawHeight > 1.5 && rawHeight < 180) {
    return Math.max(1, rawHeight / 3.2);
  }
  const kind = (tags.building || '').toLowerCase();
  if (kind === 'apartments' || kind === 'commercial' || kind === 'hotel') return 3;
  if (kind === 'industrial' || kind === 'warehouse') return 2;
  if (kind === 'shed' || kind === 'hut' || kind === 'garage') return 1;
  return 1.5;
}

function extraerEntidadesDesdeElementosOsm(elements: OsmElement[]): {
  buildings: EntornoEdificacionOsm[];
  roads: EntornoViaOsm[];
  waters: EntornoAguaOsm[];
  greenZones: EntornoZonaVerdeOsm[];
} {
  const nodeLookup = new Map<number, LatLonCoord>();
  for (const el of elements) {
    if (
      el.type === 'node' &&
      typeof el.id === 'number' &&
      typeof el.lat === 'number' &&
      typeof el.lon === 'number'
    ) {
      nodeLookup.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }

  const buildings: EntornoEdificacionOsm[] = [];
  const roads: EntornoViaOsm[] = [];
  const waters: EntornoAguaOsm[] = [];
  const greenZones: EntornoZonaVerdeOsm[] = [];

  for (const el of elements) {
    if (el.type !== 'way' || !el.tags) continue;
    let pts = parseGeometry(el.geometry);
    if (pts.length === 0 && Array.isArray(el.nodes)) {
      pts = el.nodes
        .map((nid) => nodeLookup.get(nid))
        .filter((coord): coord is LatLonCoord => Boolean(coord));
    }
    if (pts.length < 2) continue;

    const tags = el.tags;
    const id = `osm-${el.id ?? Math.random().toString(36).slice(2, 8)}`;

    if (tags.building && pts.length >= 3 && buildings.length < 95) {
      buildings.push({
        id,
        name: tags.name,
        kind: tags.building,
        levels: parseBuildingLevels(tags),
        points: pts.slice(0, 32),
      });
    } else if (tags.highway && roads.length < 75) {
      roads.push({
        id,
        name: tags.name,
        highway: tags.highway,
        points: pts.slice(0, 60),
      });
    } else if (
      (tags.waterway || tags.natural === 'water' || tags.natural === 'coastline') &&
      waters.length < 25
    ) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      const isClosed =
        pts.length >= 4 && Math.hypot(first.lat - last.lat, first.lon - last.lon) < 1e-4;
      waters.push({
        id,
        name: tags.name,
        kind: tags.natural === 'water' || isClosed ? 'polygon' : 'line',
        points: pts.slice(0, 60),
      });
    } else if (
      (tags.natural === 'wood' ||
        tags.natural === 'scrub' ||
        tags.leisure === 'park' ||
        tags.landuse === 'forest' ||
        tags.landuse === 'farmland' ||
        tags.landuse === 'orchard' ||
        tags.landuse === 'meadow' ||
        tags.landuse === 'park' ||
        tags.landuse === 'grass') &&
      pts.length >= 3 &&
      greenZones.length < 30
    ) {
      greenZones.push({
        id,
        name: tags.name,
        kind: tags.landuse || tags.natural || tags.leisure || 'wood',
        points: pts.slice(0, 40),
      });
    }
  }

  return { buildings, roads, waters, greenZones };
}

async function obtenerEntornoOsm(
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number },
  fetchFn: typeof fetch
): Promise<{
  ok: boolean;
  buildings: EntornoEdificacionOsm[];
  roads: EntornoViaOsm[];
  waters: EntornoAguaOsm[];
  greenZones: EntornoZonaVerdeOsm[];
}> {
  // 1. Primary: Official OpenStreetMap API v0.6 JSON (fast cgimap, no Overpass queue overload)
  // Clamp bbox radius for OSM 0.6 so response stays well under the 50,000-node cap
  const cLat = (bbox.minLat + bbox.maxLat) * 0.5;
  const cLon = (bbox.minLon + bbox.maxLon) * 0.5;
  const clampedMinLat = Math.max(bbox.minLat, cLat - 0.0065);
  const clampedMaxLat = Math.min(bbox.maxLat, cLat + 0.0065);
  const clampedMinLon = Math.max(bbox.minLon, cLon - 0.0065);
  const clampedMaxLon = Math.min(bbox.maxLon, cLon + 0.0065);

  try {
    const osmUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${clampedMinLon.toFixed(
      6
    )},${clampedMinLat.toFixed(6)},${clampedMaxLon.toFixed(6)},${clampedMaxLat.toFixed(6)}`;
    const res = await fetchConTimeout(
      fetchFn,
      osmUrl,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SIRIUS-Geodesy-Diorama/1.0',
        },
      },
      6500
    );
    if (res.ok) {
      const json = (await res.json()) as { elements?: OsmElement[] };
      if (Array.isArray(json?.elements)) {
        const extracted = extraerEntidadesDesdeElementosOsm(json.elements);
        return { ok: true, ...extracted };
      }
    }
  } catch {
    // Fallback to Overpass mirrors below
  }

  // 2. Fallback: Overpass API (for very large extents or if OSM 0.6 rejects node count)
  const bb = `${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}`;
  const query = `[out:json][timeout:6];(way["building"](${bb});way["highway"](${bb});way["waterway"](${bb});way["natural"="water"](${bb});way["leisure"="park"](${bb}););out geom 160;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchConTimeout(
        fetchFn,
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            Accept: 'application/json',
            'User-Agent': 'SIRIUS-Geodesy-Diorama/1.0',
          },
          body: `data=${encodeURIComponent(query)}`,
        },
        5500
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { elements?: OsmElement[] };
      if (!Array.isArray(json?.elements)) continue;
      const extracted = extraerEntidadesDesdeElementosOsm(json.elements);
      return { ok: true, ...extracted };
    } catch {
      // try next mirror
    }
  }

  return { ok: false, buildings: [], roads: [], waters: [], greenZones: [] };
}

export function inferirBiomaEntorno(params: {
  lat: number;
  lon: number;
  province: string;
  avgElevM: number;
  buildingsCount: number;
  roadsCount: number;
  hasCoastOrBeach?: boolean;
}): DioramaBiome {
  const prov = params.province.toLowerCase();
  if (params.avgElevM >= 420 || /vega|constanza|ocoa|monseñor|santiago rodríguez/.test(prov) && params.avgElevM > 220) {
    return 'montana';
  }
  if (params.buildingsCount >= 14 || (params.buildingsCount >= 6 && params.roadsCount >= 5)) {
    return 'urbano';
  }
  if (
    params.hasCoastOrBeach ||
    (params.avgElevM < 45 &&
      /altagracia|samaná|samana|puerto plata|romana|pedernales|barahona|montecristi|maría trinidad/.test(prov))
  ) {
    return 'costero';
  }
  if (/distrito nacional|santo domingo/.test(prov) && params.buildingsCount >= 3) {
    return 'urbano';
  }
  return 'rural';
}

export async function procesarSolicitudEntornoDiorama(
  rawQuery: { lat?: unknown; lon?: unknown; spanM?: unknown },
  deps: DependenciasDioramaServidor = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const valid = validarParametrosEntorno({
    lat: rawQuery.lat,
    lon: rawQuery.lon,
    spanM: rawQuery.spanM,
  });
  if (!valid.ok) {
    return { status: 400, body: { error: valid.error } };
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const ahoraMs = deps.ahoraMs ? deps.ahoraMs() : Date.now();
  const cacheKey = `${valid.lat.toFixed(4)}:${valid.lon.toFixed(4)}:${Math.round(valid.spanM / 50) * 50}`;
  const cached = cacheEntorno.get(cacheKey);
  if (cached && cached.expiraEnMs > ahoraMs) {
    return { status: 200, body: { ok: true, entorno: cached.data } };
  }

  const bbox = calcularBboxEntorno(valid.lat, valid.lon, valid.spanM);
  const geoLoc = inferDominicanLocationFromCoords(valid.lat, valid.lon);

  const [demRes, osmRes] = await Promise.all([
    obtenerMallaElevacionDem(bbox, fetchFn),
    obtenerEntornoOsm(bbox, fetchFn),
  ]);

  const avgDemElev =
    demRes && demRes.valuesM.length > 0
      ? demRes.valuesM.reduce((a, b) => a + b, 0) / demRes.valuesM.length
      : 25;

  const hasCoastOrBeach = osmRes.waters.some(
    (w) => w.kind === 'polygon' || /mar|playa|costa|ocean/i.test(w.name || '')
  );

  const biome = inferirBiomaEntorno({
    lat: valid.lat,
    lon: valid.lon,
    province: geoLoc.province,
    avgElevM: avgDemElev,
    buildingsCount: osmRes.buildings.length,
    roadsCount: osmRes.roads.length,
    hasCoastOrBeach,
  });

  const osmFeatureCount =
    osmRes.buildings.length +
    osmRes.roads.length +
    osmRes.waters.length +
    osmRes.greenZones.length;

  const entorno: DioramaEntornoMapa = {
    center: { lat: valid.lat, lon: valid.lon },
    spanM: valid.spanM,
    province: geoLoc.province,
    dcPrefix: geoLoc.dcPrefix,
    biome,
    elevationGrid: demRes,
    buildings: osmRes.buildings,
    roads: osmRes.roads,
    waters: osmRes.waters,
    greenZones: osmRes.greenZones,
    sources: {
      hasOsm: osmRes.ok,
      hasDem: Boolean(demRes),
      osmFeatureCount,
      fetchedAt: new Date(ahoraMs).toISOString(),
    },
  };

  cacheEntorno.set(cacheKey, {
    expiraEnMs: ahoraMs + TTL_ENTORNO_MS,
    data: entorno,
  });

  return { status: 200, body: { ok: true, entorno } };
}

export async function procesarSolicitudTileDiorama(
  rawQuery: { layer?: unknown; z?: unknown; x?: unknown; y?: unknown },
  deps: DependenciasDioramaServidor = {}
): Promise<
  | { status: 200; contentType: string; buffer: Buffer }
  | { status: number; error: string }
> {
  const parsed = construirUrlTileUpstream({
    layer: rawQuery.layer,
    z: rawQuery.z,
    x: rawQuery.x,
    y: rawQuery.y,
  });
  if (!parsed.ok) {
    return { status: 400, error: parsed.error };
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const ahoraMs = deps.ahoraMs ? deps.ahoraMs() : Date.now();
  const key = `${parsed.layer}:${parsed.z}:${parsed.x}:${parsed.y}`;
  const cached = cacheTiles.get(key);
  if (cached && cached.expiraEnMs > ahoraMs) {
    return { status: 200, contentType: cached.contentType, buffer: cached.buffer };
  }

  try {
    const res = await fetchConTimeout(
      fetchFn,
      parsed.url,
      {
        headers: {
          'User-Agent': 'SIRIUS-Geodesy-Diorama/1.0',
          Accept: 'image/png,image/jpeg,image/webp,*/*',
        },
      },
      6000
    );
    if (!res.ok) {
      return { status: 502, error: 'No se pudo obtener el cuadrante cartográfico.' };
    }
    const contentType = res.headers.get('content-type') || 'image/png';
    if (!contentType.startsWith('image/')) {
      return { status: 502, error: 'Respuesta cartográfica no válida.' };
    }
    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      return { status: 502, error: 'Tile cartográfico vacío o demasiado grande.' };
    }

    if (cacheTiles.size >= MAX_TILE_CACHE_ENTRIES) {
      const oldestKey = cacheTiles.keys().next().value;
      if (oldestKey) cacheTiles.delete(oldestKey);
    }
    cacheTiles.set(key, {
      expiraEnMs: ahoraMs + TTL_TILE_MS,
      contentType,
      buffer,
    });

    return { status: 200, contentType, buffer };
  } catch {
    return { status: 504, error: 'Tiempo de espera agotado al consultar el mapa.' };
  }
}
