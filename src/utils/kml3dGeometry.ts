import type {
  DioramaBiome,
  DioramaEntornoMapa,
  KmzPartRole,
} from '../types/diorama';
import type { GeoPoint, KmzFeature } from '../types/geodesy';
import { inferDominicanLocationFromCoords } from './osmGeocode';

const WEBMERCATOR_R = 6378137.0;

function lonToMercX(lon: number): number {
  return ((lon * Math.PI) / 180) * WEBMERCATOR_R;
}

function latToMercY(lat: number): number {
  const clamped = Math.max(-85.051128, Math.min(85.051128, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2)) * WEBMERCATOR_R;
}

function mercXToLon(mx: number): number {
  return ((mx / WEBMERCATOR_R) * 180) / Math.PI;
}

function mercYToLat(my: number): number {
  return ((2 * Math.atan(Math.exp(my / WEBMERCATOR_R)) - Math.PI / 2) * 180) / Math.PI;
}

export interface ScenePoint3D {
  x: number;
  z: number;
  y: number;
  elevM: number;
  point: GeoPoint;
  vertexIndex: number;
  isClosingDuplicate: boolean;
}

export interface ScenePolygon3D {
  featureId: string;
  name: string;
  partRole: KmzPartRole;
  extrudeHeightUnits: number;
  vertices: ScenePoint3D[];
  uniqueVertices: ScenePoint3D[];
  areaM2: number;
  perimeterM: number;
}

export interface SceneLine3D {
  featureId: string;
  name: string;
  partRole: KmzPartRole;
  vertices: ScenePoint3D[];
  lengthM: number;
}

export interface SceneMarker3D {
  featureId: string;
  name: string;
  partRole: KmzPartRole;
  point: ScenePoint3D;
}

export interface ElevationProfileSample {
  label: string;
  vertexIndex: number;
  elevM: number;
  distAccumM: number;
  pct: number;
}

export interface NeighborSilhouette {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  label: string;
}

export interface SceneProjectedPoint {
  x: number;
  z: number;
  y: number;
}

export interface SceneSurroundingBuilding {
  id: string;
  name?: string;
  kind: string;
  levels: number;
  heightUnits: number;
  ring: SceneProjectedPoint[];
  baseY: number;
}

export interface SceneSurroundingRoad {
  id: string;
  name?: string;
  highway: string;
  widthUnits: number;
  points: SceneProjectedPoint[];
}

export interface SceneSurroundingWater {
  id: string;
  name?: string;
  kind: 'line' | 'polygon';
  points: SceneProjectedPoint[];
}

export interface SceneSurroundingGreenZone {
  id: string;
  name?: string;
  kind: string;
  ring: SceneProjectedPoint[];
}

export interface Kml3dTerrainStats {
  minElevM: number;
  maxElevM: number;
  avgElevM: number;
  desnivelM: number;
  avgSlopePct: number;
  totalVertices: number;
  hasRealElevationVariance: boolean;
  scaleMetersPerUnit: number;
  spanMeters: number;
  topographyIndexPct: number;
}

export interface Kml3dBoundingBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
}

export interface Kml3dGroundExtent {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface Kml3dSceneModel {
  polygons: ScenePolygon3D[];
  lines: SceneLine3D[];
  markers: SceneMarker3D[];
  primaryVertices: ScenePoint3D[];
  liveGpsScenePoint: ScenePoint3D | null;
  stats: Kml3dTerrainStats;
  bbox: Kml3dBoundingBox;
  groundExtent: Kml3dGroundExtent;
  biome: DioramaBiome;
  provinceName: string;
  elevationProfile: ElevationProfileSample[];
  neighborParcels: NeighborSilhouette[];
  surroundingBuildings: SceneSurroundingBuilding[];
  surroundingRoads: SceneSurroundingRoad[];
  surroundingWaters: SceneSurroundingWater[];
  surroundingGreenZones: SceneSurroundingGreenZone[];
  heightAt: (x: number, z: number) => number;
  isInsidePrimaryPolygon: (x: number, z: number) => boolean;
  projectLatLonToScene: (lat: number, lon: number) => { x: number; z: number };
}

const TARGET_RADIUS_UNITS = 4.1;
const SLAB_BASE_ELEV_Y = 0.34;
const MAX_RELIEF_Y = 1.25;

function isClosingDup(pt: GeoPoint, first: GeoPoint, idx: number, total: number): boolean {
  return (
    idx === total - 1 &&
    total > 3 &&
    Math.abs(pt.lat - first.lat) < 1e-6 &&
    Math.abs(pt.lon - first.lon) < 1e-6
  );
}

function deterministicHash2D(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Semantic classification of every KMZ Placemark/Feature so buildings, roads,
 * waterways, vegetation zones, fences and control beacons replicate accurately in 3D.
 */
export function clasificarParteKmz(feat: KmzFeature): {
  role: KmzPartRole;
  extrudeHeightM: number;
} {
  const attrText = feat.attributes
    ? Object.entries(feat.attributes)
        .map(([k, v]) => `${k} ${v}`)
        .join(' ')
    : '';
  const text = `${feat.name} ${feat.description ?? ''} ${attrText}`.toLowerCase();

  // Extract explicit height or floor count if present in attributes/description
  let extrudeHeightM = 0;
  if (feat.attributes) {
    for (const [k, v] of Object.entries(feat.attributes)) {
      const kl = k.toLowerCase();
      if (/altura|height|elevacion_estructura/.test(kl)) {
        const n = Number(String(v).replace(/[^0-9.]/g, ''));
        if (Number.isFinite(n) && n > 1 && n < 200) extrudeHeightM = n;
      } else if (/pisos|niveles|levels|plantas/.test(kl)) {
        const n = Number(String(v).replace(/[^0-9.]/g, ''));
        if (Number.isFinite(n) && n >= 1 && n <= 40) extrudeHeightM = n * 3.2;
      }
    }
  }

  if (feat.geometryType === 'Polygon') {
    if (
      /\b(casa|vivienda|edificio|edificacion|nave|almacen|galpon|bodega|caseta|garita|local|oficina|residencia|apartamento|techo|construccion|estructura|hotel|villa|torre|cisterna|building|house|warehouse|roof)\b/.test(
        text
      )
    ) {
      return { role: 'edificacion', extrudeHeightM: extrudeHeightM || 5.2 };
    }
    if (
      /\b(rio|arroyo|canada|cañada|laguna|lago|embalse|estanque|piscina|mar|playa|quebrada|canal|water|river|lake|pond|pool)\b/.test(
        text
      )
    ) {
      return { role: 'agua', extrudeHeightM: 0 };
    }
    if (
      /\b(bosque|arboleda|vegetacion|cultivo|jardin|parque|manglar|area verde|forest|wood|park|orchard|garden)\b/.test(
        text
      )
    ) {
      return { role: 'vegetacion', extrudeHeightM: 0 };
    }
    return { role: 'parcela', extrudeHeightM: 0 };
  }

  if (feat.geometryType === 'LineString') {
    if (
      /\b(rio|arroyo|canada|cañada|quebrada|canal|desague|drenaje|river|stream|creek)\b/.test(text)
    ) {
      return { role: 'agua', extrudeHeightM: 0 };
    }
    if (/\b(lindero|cerca|muro|verja|alambrado|fence|wall|boundary)\b/.test(text)) {
      return { role: 'lindero', extrudeHeightM: 0 };
    }
    return { role: 'via', extrudeHeightM: 0 };
  }

  // Point features
  if (/\b(casa|edificio|caseta|garita|oficina|subestacion)\b/.test(text)) {
    return { role: 'edificacion', extrudeHeightM: extrudeHeightM || 4.0 };
  }
  if (/\b(arbol|palma|mata|tree|palm)\b/.test(text)) {
    return { role: 'vegetacion', extrudeHeightM: 0 };
  }
  if (/\b(poste|luminaria|torre|antena|pole|tower)\b/.test(text)) {
    return { role: 'lindero', extrudeHeightM: 0 };
  }
  return { role: 'control', extrudeHeightM: 0 };
}

function inferOfflineBiome(
  centroid: GeoPoint,
  features: KmzFeature[],
  province: string
): DioramaBiome {
  const combinedText = features
    .map((f) => `${f.name} ${f.description ?? ''}`)
    .join(' ')
    .toLowerCase();
  const prov = province.toLowerCase();

  if (
    centroid.elev >= 380 ||
    /monta|intramont|cordillera|constanza|jarabacoa|tireo|pendiente pronunciada/.test(combinedText)
  ) {
    return 'montana';
  }
  if (
    /urbano|solar|residencial|manzana|avenida|calle|edificio|nave|plaza/.test(combinedText) ||
    /distrito nacional|santo domingo|santiago/.test(prov)
  ) {
    return 'urbano';
  }
  if (
    /playa|costa|bavaro|bávaro|punta cana|mar|turistic|samana|samaná|arena/.test(combinedText) ||
    (centroid.elev < 42 &&
      /altagracia|samaná|samana|puerto plata|romana|pedernales|barahona|montecristi|maría trinidad/.test(
        prov
      ))
  ) {
    return 'costero';
  }
  return 'rural';
}

/**
 * Ray-casting 2D point-in-polygon check in XZ plane.
 */
export function pointInPolygonXZ(
  x: number,
  z: number,
  ring: ReadonlyArray<{ x: number; z: number }>
): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function sampleElevationGridBilinear(
  grid: NonNullable<DioramaEntornoMapa['elevationGrid']>,
  lat: number,
  lon: number
): number {
  const { minLat, maxLat, minLon, maxLon, rows, cols, valuesM } = grid;
  const spanLat = Math.max(1e-6, maxLat - minLat);
  const spanLon = Math.max(1e-6, maxLon - minLon);

  // Row 0 = maxLat (North), Row rows-1 = minLat (South)
  const rFloat = Math.max(0, Math.min(rows - 1, ((maxLat - lat) / spanLat) * (rows - 1)));
  const cFloat = Math.max(0, Math.min(cols - 1, ((lon - minLon) / spanLon) * (cols - 1)));

  const r0 = Math.floor(rFloat);
  const c0 = Math.floor(cFloat);
  const r1 = Math.min(rows - 1, r0 + 1);
  const c1 = Math.min(cols - 1, c0 + 1);
  const tr = rFloat - r0;
  const tc = cFloat - c0;

  const v00 = valuesM[r0 * cols + c0] ?? 0;
  const v01 = valuesM[r0 * cols + c1] ?? v00;
  const v10 = valuesM[r1 * cols + c0] ?? v00;
  const v11 = valuesM[r1 * cols + c1] ?? v00;

  const top = v00 * (1 - tc) + v01 * tc;
  const bot = v10 * (1 - tc) + v11 * tc;
  return top * (1 - tr) + bot * tr;
}

/**
 * Converts real WGS84 / UTM 19N KmzFeatures + optional Map/DEM surrounding context
 * into a normalized right-handed 3D scene model (+X = East, -Z = North, +Y = Elevation).
 */
export function buildKml3dSceneModel(
  features: KmzFeature[],
  centroid: GeoPoint,
  liveGpsPoint?: GeoPoint | null,
  entornoMapa?: DioramaEntornoMapa | null
): Kml3dSceneModel {
  const allPoints = features.flatMap((f) => f.points);
  const referencePoints = allPoints.length > 0 ? allPoints : [centroid];

  let minMx = Infinity;
  let maxMx = -Infinity;
  let minMy = Infinity;
  let maxMy = -Infinity;
  let minElev = Infinity;
  let maxElev = -Infinity;
  let elevSum = 0;

  for (const pt of referencePoints) {
    const mx = lonToMercX(pt.lon);
    const my = latToMercY(pt.lat);
    if (mx < minMx) minMx = mx;
    if (mx > maxMx) maxMx = mx;
    if (my < minMy) minMy = my;
    if (my > maxMy) maxMy = my;
    if (pt.elev < minElev) minElev = pt.elev;
    if (pt.elev > maxElev) maxElev = pt.elev;
    elevSum += pt.elev;
  }

  const centerMx = Number.isFinite(minMx) ? (minMx + maxMx) / 2 : lonToMercX(centroid.lon);
  const centerMy = Number.isFinite(minMy) ? (minMy + maxMy) / 2 : latToMercY(centroid.lat);
  const centerLat = mercYToLat(centerMy);
  const cosCenterLat = Math.max(0.15, Math.cos((centerLat * Math.PI) / 180));

  const spanE = Math.max(12, (maxMx - minMx) * cosCenterLat);
  const spanN = Math.max(12, (maxMy - minMy) * cosCenterLat);
  const spanMeters = Math.max(spanE, spanN);
  const scaleUnitsPerMeter = (TARGET_RADIUS_UNITS * 2) / spanMeters;
  const scaleMetersPerUnit = 1 / scaleUnitsPerMeter;

  const avgElevM = referencePoints.length > 0 ? elevSum / referencePoints.length : centroid.elev;
  const desnivelM = Math.max(0, maxElev - minElev);
  const hasRealElevationVariance = desnivelM > 0.25;

  const geoInfo = inferDominicanLocationFromCoords(centroid.lat, centroid.lon);
  const provinceName = entornoMapa?.province || geoInfo.province;
  const biome: DioramaBiome =
    entornoMapa?.biome || inferOfflineBiome(centroid, features, provinceName);

  const elevToY = (elevM: number, x: number, z: number): number => {
    if (hasRealElevationVariance) {
      const normalized = (elevM - minElev) / Math.max(desnivelM, 0.01);
      const micro = 0.03 * Math.sin(x * 0.9) * Math.cos(z * 0.9);
      return SLAB_BASE_ELEV_Y + normalized * MAX_RELIEF_Y + micro;
    }
    const micro = 0.08 * Math.sin(x * 0.65 + 0.4) * Math.cos(z * 0.65 - 0.2) + 0.06;
    return SLAB_BASE_ELEV_Y + micro;
  };

  const projectLatLonToScene = (lat: number, lon: number): { x: number; z: number } => {
    const mx = lonToMercX(lon);
    const my = latToMercY(lat);
    return {
      x: (mx - centerMx) * cosCenterLat * scaleUnitsPerMeter,
      z: -(my - centerMy) * cosCenterLat * scaleUnitsPerMeter,
    };
  };

  const toScenePoint = (
    pt: GeoPoint,
    vertexIndex: number,
    closingDup: boolean
  ): ScenePoint3D => {
    const { x, z } = projectLatLonToScene(pt.lat, pt.lon);
    return {
      x,
      z,
      y: elevToY(pt.elev, x, z),
      elevM: pt.elev,
      point: pt,
      vertexIndex,
      isClosingDuplicate: closingDup,
    };
  };

  const polygons: ScenePolygon3D[] = [];
  const lines: SceneLine3D[] = [];
  const markers: SceneMarker3D[] = [];

  for (const feat of features) {
    const classified = clasificarParteKmz(feat);
    const extrudeUnits =
      classified.extrudeHeightM > 0
        ? Math.max(0.32, Math.min(2.2, classified.extrudeHeightM * scaleUnitsPerMeter * 1.4))
        : 0;

    if (feat.geometryType === 'Polygon' && feat.points.length >= 3) {
      const first = feat.points[0];
      const vertices = feat.points.map((pt, idx) =>
        toScenePoint(pt, idx, isClosingDup(pt, first, idx, feat.points.length))
      );
      const uniqueVertices = vertices.filter((v) => !v.isClosingDuplicate);
      polygons.push({
        featureId: feat.id,
        name: feat.name,
        partRole: classified.role,
        extrudeHeightUnits: extrudeUnits,
        vertices,
        uniqueVertices,
        areaM2: feat.areaM2,
        perimeterM: feat.perimeterM,
      });
    } else if (feat.geometryType === 'LineString' && feat.points.length >= 2) {
      const vertices = feat.points.map((pt, idx) => toScenePoint(pt, idx, false));
      lines.push({
        featureId: feat.id,
        name: feat.name,
        partRole: classified.role,
        vertices,
        lengthM: feat.perimeterM,
      });
    } else if (feat.points.length >= 1) {
      feat.points.forEach((pt, idx) => {
        markers.push({
          featureId: `${feat.id}-${idx}`,
          name: feat.name,
          partRole: classified.role,
          point: toScenePoint(pt, idx, false),
        });
      });
    }
  }

  const primaryPoly = polygons.find((p) => p.partRole === 'parcela') ?? polygons[0];
  const primaryVertices: ScenePoint3D[] =
    primaryPoly?.uniqueVertices ??
    lines[0]?.vertices ??
    markers.map((m) => m.point);

  // Build IDW heightfield anchored to KMZ vertices + real surrounding DEM relief when present
  const controlSamples =
    primaryVertices.length > 0
      ? primaryVertices
      : [toScenePoint(centroid, 0, false)];

  const demGrid = entornoMapa?.elevationGrid ?? null;
  let demMinM = Infinity;
  let demMaxM = -Infinity;
  if (demGrid && demGrid.valuesM.length > 0) {
    for (const v of demGrid.valuesM) {
      if (v < demMinM) demMinM = v;
      if (v > demMaxM) demMaxM = v;
    }
  }
  const demDesnivelM = Number.isFinite(demMinM) ? Math.max(0, demMaxM - demMinM) : 0;

  // Approximate outer radius of KMZ parcel for smooth blend between KMZ vertices & surrounding DEM
  let parcelRadius = 2.6;
  for (const s of controlSamples) {
    const r = Math.hypot(s.x, s.z);
    if (r > parcelRadius) parcelRadius = r;
  }

  const heightAt = (x: number, z: number): number => {
    // 1. Exact KMZ vertex anchor (preserves exact elevation at vertices for telemetry & unit tests)
    let weightSum = 0;
    let valSum = 0;
    let minDistSq = Infinity;

    if (hasRealElevationVariance) {
      for (let i = 0; i < controlSamples.length; i++) {
        const s = controlSamples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < 1e-4) {
          return s.y;
        }
        if (distSq < minDistSq) minDistSq = distSq;
        const w = 1 / (distSq + 0.28);
        weightSum += w;
        valSum += w * s.y;
      }
    }

    const kmzBaseY = hasRealElevationVariance
      ? (weightSum > 0 ? valSum / weightSum : SLAB_BASE_ELEV_Y) +
        0.025 * Math.sin(x * 0.9) * Math.cos(z * 0.9)
      : SLAB_BASE_ELEV_Y +
        0.06 +
        0.075 * Math.sin(x * 0.65 + 0.4) * Math.cos(z * 0.65 - 0.2) +
        0.025 * Math.cos(x * 1.3 - z * 0.9);

    // 2. Surrounding terrain beyond KMZ vertices (real DEM grid or biome-matched relief)
    const distFromCenter = Math.hypot(x, z);
    if (distFromCenter <= parcelRadius * 0.92 && (!demGrid || demDesnivelM < 1.0)) {
      return kmzBaseY;
    }

    const outerT = Math.max(0, Math.min(1, (distFromCenter - parcelRadius * 0.85) / 2.2));
    if (outerT <= 0.001) return kmzBaseY;

    let envOffsetY = 0;
    if (demGrid && demDesnivelM > 0.6) {
      const approxLat = mercYToLat(centerMy - (z * scaleMetersPerUnit) / cosCenterLat);
      const approxLon = mercXToLon(centerMx + (x * scaleMetersPerUnit) / cosCenterLat);
      const demElev = sampleElevationGridBilinear(demGrid, approxLat, approxLon);
      const centerDemElev = sampleElevationGridBilinear(demGrid, centerLat, mercXToLon(centerMx));
      const relDemM = demElev - centerDemElev;
      const normSpan = Math.max(demDesnivelM, desnivelM, 8);
      envOffsetY = Math.max(-0.55, Math.min(1.45, (relDemM / normSpan) * 1.15));
    } else if (biome === 'montana') {
      envOffsetY =
        0.28 * Math.sin(x * 0.34 + 0.7) * Math.cos(z * 0.31 - 0.3) +
        0.18 * Math.max(0, distFromCenter - parcelRadius) * 0.14;
    } else if (biome === 'costero') {
      envOffsetY = -0.06 * Math.max(0, Math.sin(x * 0.24 + z * 0.18));
    } else {
      envOffsetY = 0.05 * Math.sin(x * 0.42) * Math.cos(z * 0.38);
    }

    return kmzBaseY + outerT * envOffsetY;
  };

  // Re-evaluate vertex Y on exact heightfield so monuments & wireframe align seamlessly
  const snapVertices = (list: ScenePoint3D[]) => {
    for (const v of list) {
      v.y = heightAt(v.x, v.z);
    }
  };
  polygons.forEach((p) => {
    snapVertices(p.vertices);
    snapVertices(p.uniqueVertices);
  });
  lines.forEach((l) => snapVertices(l.vertices));
  markers.forEach((m) => {
    m.point.y = heightAt(m.point.x, m.point.z);
  });

  // Compute bounding box around primary KMZ parcel
  const boxSource =
    primaryVertices.length > 0
      ? primaryVertices
      : [{ x: -2.2, z: -2.2, y: SLAB_BASE_ELEV_Y }, { x: 2.2, z: 2.2, y: SLAB_BASE_ELEV_Y }];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const v of boxSource) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }

  if (maxX - minX < 1.2) {
    const cx = (minX + maxX) / 2;
    minX = cx - 1.4;
    maxX = cx + 1.4;
  }
  if (maxZ - minZ < 1.2) {
    const cz = (minZ + maxZ) / 2;
    minZ = cz - 1.4;
    maxZ = cz + 1.4;
  }

  const bbox: Kml3dBoundingBox = {
    minX,
    maxX,
    minZ,
    maxZ,
    minY: Math.min(0, minY - 0.15),
    maxY: maxY + 0.72,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ,
  };

  // Sculpted surrounding terrain extent (square extent for crisp 1:1 georeferenced map tile UV projection)
  const envHalfSpanUnits = Math.max(6.4, Math.max(bbox.width, bbox.depth) * 1.18);
  const groundMinX = bbox.centerX - envHalfSpanUnits;
  const groundMaxX = bbox.centerX + envHalfSpanUnits;
  const groundMinZ = bbox.centerZ - envHalfSpanUnits;
  const groundMaxZ = bbox.centerZ + envHalfSpanUnits;

  const groundMinLat = mercYToLat(centerMy - (groundMaxZ * scaleMetersPerUnit) / cosCenterLat);
  const groundMaxLat = mercYToLat(centerMy - (groundMinZ * scaleMetersPerUnit) / cosCenterLat);
  const groundMinLon = mercXToLon(centerMx + (groundMinX * scaleMetersPerUnit) / cosCenterLat);
  const groundMaxLon = mercXToLon(centerMx + (groundMaxX * scaleMetersPerUnit) / cosCenterLat);

  const groundExtent: Kml3dGroundExtent = {
    minX: groundMinX,
    maxX: groundMaxX,
    minZ: groundMinZ,
    maxZ: groundMaxZ,
    width: groundMaxX - groundMinX,
    depth: groundMaxZ - groundMinZ,
    minLat: groundMinLat,
    maxLat: groundMaxLat,
    minLon: groundMinLon,
    maxLon: groundMaxLon,
  };

  // Project real OpenStreetMap surrounding entities into scene space
  const isWithinGround = (x: number, z: number, pad = 0.05) =>
    x >= groundMinX - pad &&
    x <= groundMaxX + pad &&
    z >= groundMinZ - pad &&
    z <= groundMaxZ + pad;

  const clampToGround = (x: number, z: number) => ({
    x: Math.max(groundMinX, Math.min(groundMaxX, x)),
    z: Math.max(groundMinZ, Math.min(groundMaxZ, z)),
  });

  const kmzBuildingPolys = polygons.filter((p) => p.partRole === 'edificacion');

  const surroundingBuildings: SceneSurroundingBuilding[] = (entornoMapa?.buildings ?? [])
    .map((b): SceneSurroundingBuilding | null => {
      const projected = b.points.map((pt) => {
        const sc = projectLatLonToScene(pt.lat, pt.lon);
        return { x: sc.x, z: sc.z, y: heightAt(sc.x, sc.z) };
      });
      if (projected.length < 3) return null;
      const cx = projected.reduce((acc, p) => acc + p.x, 0) / projected.length;
      const cz = projected.reduce((acc, p) => acc + p.z, 0) / projected.length;
      if (!isWithinGround(cx, cz, 0.25)) return null;

      // Keep footprint strictly clipped inside sculpted ground block
      const clipped = projected.map((p) => {
        const c = clampToGround(p.x, p.z);
        return { x: c.x, z: c.z, y: heightAt(c.x, c.z) };
      });

      // Avoid duplicating a building already explicitly drawn in the KMZ
      const overlapsKmzBldg = kmzBuildingPolys.some((kp) => pointInPolygonXZ(cx, cz, kp.uniqueVertices));
      if (overlapsKmzBldg) return null;

      const baseY = clipped.reduce((acc, p) => Math.min(acc, p.y), Infinity);
      const metersH = Math.max(3.5, b.levels * 3.3);
      const effectiveScale = Math.max(scaleUnitsPerMeter * 1.85, 0.052);
      const heightUnits = Math.max(0.24, Math.min(1.5, metersH * effectiveScale));

      return {
        id: b.id,
        name: b.name,
        kind: b.kind,
        levels: b.levels,
        heightUnits,
        ring: clipped,
        baseY: Number.isFinite(baseY) ? baseY : SLAB_BASE_ELEV_Y,
      };
    })
    .filter((item): item is SceneSurroundingBuilding => item !== null);

  const clipPolylineToGround = (rawPts: Array<{ x: number; z: number }>): SceneProjectedPoint[][] => {
    const runs: SceneProjectedPoint[][] = [];
    let currentRun: SceneProjectedPoint[] = [];
    const flushRun = () => {
      if (currentRun.length >= 2) {
        runs.push(currentRun);
      }
      currentRun = [];
    };

    for (let i = 0; i < rawPts.length - 1; i++) {
      const a = rawPts[i];
      const b = rawPts[i + 1];
      const aIn = isWithinGround(a.x, a.z, 0.02);
      const bIn = isWithinGround(b.x, b.z, 0.02);

      if (aIn && bIn) {
        if (currentRun.length === 0) {
          currentRun.push({ x: a.x, z: a.z, y: heightAt(a.x, a.z) });
        }
        currentRun.push({ x: b.x, z: b.z, y: heightAt(b.x, b.z) });
      } else if (aIn || bIn) {
        // Clip crossing segment to exact ground box edge via midpoint bisection
        let t0 = 0;
        let t1 = 1;
        for (let iter = 0; iter < 8; iter++) {
          const tm = (t0 + t1) * 0.5;
          const mx = a.x + (b.x - a.x) * tm;
          const mz = a.z + (b.z - a.z) * tm;
          const mIn = isWithinGround(mx, mz, 0.0);
          if (aIn ? mIn : !mIn) t0 = tm;
          else t1 = tm;
        }
        const te = (t0 + t1) * 0.5;
        const ex = Math.max(groundMinX, Math.min(groundMaxX, a.x + (b.x - a.x) * te));
        const ez = Math.max(groundMinZ, Math.min(groundMaxZ, a.z + (b.z - a.z) * te));
        if (aIn) {
          if (currentRun.length === 0) {
            currentRun.push({ x: a.x, z: a.z, y: heightAt(a.x, a.z) });
          }
          currentRun.push({ x: ex, z: ez, y: heightAt(ex, ez) });
          flushRun();
        } else {
          currentRun.push({ x: ex, z: ez, y: heightAt(ex, ez) });
          currentRun.push({ x: b.x, z: b.z, y: heightAt(b.x, b.z) });
        }
      } else {
        flushRun();
      }
    }
    flushRun();
    return runs;
  };

  const surroundingRoads: SceneSurroundingRoad[] = [];
  for (const r of entornoMapa?.roads ?? []) {
    const rawPts = r.points.map((pt) => projectLatLonToScene(pt.lat, pt.lon));
    const hw = r.highway.toLowerCase();
    const roadMeters = /motorway|trunk|primary/.test(hw)
      ? 12
      : /secondary|tertiary/.test(hw)
      ? 9
      : /residential|unclassified|service/.test(hw)
      ? 6.5
      : 4.5;
    const widthUnits = Math.max(
      0.055,
      Math.min(0.16, roadMeters * Math.max(scaleUnitsPerMeter * 1.15, 0.009))
    );

    const clippedRuns = clipPolylineToGround(rawPts);
    clippedRuns.forEach((runPts, idx) => {
      surroundingRoads.push({
        id: `${r.id}-${idx}`,
        name: r.name,
        highway: r.highway,
        widthUnits,
        points: runPts,
      });
    });
  }

  const surroundingWaters: SceneSurroundingWater[] = [];
  for (const w of entornoMapa?.waters ?? []) {
    const rawPts = w.points.map((pt) => projectLatLonToScene(pt.lat, pt.lon));
    if (w.kind === 'polygon') {
      const pts = rawPts
        .filter((sc) => isWithinGround(sc.x, sc.z, envHalfSpanUnits * 0.2))
        .map((sc) => {
          const c = clampToGround(sc.x, sc.z);
          return { x: c.x, z: c.z, y: heightAt(c.x, c.z) };
        });
      if (pts.length >= 3) {
        surroundingWaters.push({
          id: w.id,
          name: w.name,
          kind: w.kind,
          points: pts,
        });
      }
    } else {
      const clippedRuns = clipPolylineToGround(rawPts);
      clippedRuns.forEach((runPts, idx) => {
        surroundingWaters.push({
          id: clippedRuns.length > 1 ? `${w.id}-${idx}` : w.id,
          name: w.name,
          kind: w.kind,
          points: runPts,
        });
      });
    }
  }

  const surroundingGreenZones: SceneSurroundingGreenZone[] = (entornoMapa?.greenZones ?? [])
    .map((gz): SceneSurroundingGreenZone | null => {
      const ring = gz.points
        .map((pt) => {
          const sc = projectLatLonToScene(pt.lat, pt.lon);
          const c = clampToGround(sc.x, sc.z);
          return { x: c.x, z: c.z, y: heightAt(c.x, c.z) };
        });
      if (ring.length < 3) return null;
      return {
        id: gz.id,
        name: gz.name,
        kind: gz.kind,
        ring,
      };
    })
    .filter((item): item is SceneSurroundingGreenZone => item !== null);

  // Live GPS point projected
  let liveGpsScenePoint: ScenePoint3D | null = null;
  if (liveGpsPoint) {
    const projectedLive = projectLatLonToScene(liveGpsPoint.lat, liveGpsPoint.lon);
    const rawX = projectedLive.x;
    const rawZ = projectedLive.z;
    const distUnits = Math.hypot(rawX, rawZ);
    const clampedX = distUnits > 7.5 ? (rawX / distUnits) * 6.5 : rawX;
    const clampedZ = distUnits > 7.5 ? (rawZ / distUnits) * 6.5 : rawZ;
    liveGpsScenePoint = {
      x: clampedX,
      z: clampedZ,
      y: heightAt(clampedX, clampedZ),
      elevM: liveGpsPoint.elev,
      point: liveGpsPoint,
      vertexIndex: -1,
      isClosingDuplicate: false,
    };
  }

  // Compute slope & elevation profile across primary vertices
  let slopeSum = 0;
  let slopeCount = 0;
  let distAccumM = 0;
  const elevationProfile: ElevationProfileSample[] = [];
  const profileSource =
    primaryVertices.length > 0 ? primaryVertices : [toScenePoint(centroid, 0, false)];

  for (let i = 0; i < profileSource.length; i++) {
    const curr = profileSource[i];
    if (i > 0) {
      const prev = profileSource[i - 1];
      const horizM = Math.hypot(
        curr.point.easting - prev.point.easting,
        curr.point.northing - prev.point.northing
      );
      distAccumM += horizM;
      if (horizM > 0.5) {
        const slopePct = (Math.abs(curr.elevM - prev.elevM) / horizM) * 100;
        slopeSum += slopePct;
        slopeCount++;
      }
    }
    const pct = desnivelM > 0.05 ? ((curr.elevM - minElev) / desnivelM) * 100 : 50;
    elevationProfile.push({
      label: `V${curr.vertexIndex + 1}`,
      vertexIndex: curr.vertexIndex,
      elevM: Number(curr.elevM.toFixed(2)),
      distAccumM: Math.round(distAccumM),
      pct: Math.max(8, Math.min(100, Math.round(pct))),
    });
  }

  const avgSlopePct = slopeCount > 0 ? slopeSum / slopeCount : 0;
  const totalVertices = features.reduce((sum, f) => sum + f.points.length, 0);

  const hasClosedPoly = polygons.length > 0;
  const hasControlPoint = markers.length > 0 || Boolean(liveGpsPoint);
  const vertexCoverage = Math.min(1, primaryVertices.length / 6);
  const rawIndex =
    (hasClosedPoly ? 52 : 35) +
    vertexCoverage * 24 +
    (hasRealElevationVariance ? 14 : 8) +
    (hasControlPoint ? 10 : 0);
  const topographyIndexPct = Math.min(100, Math.round(rawIndex));

  // Generate fallback cadastral context footprints around hero slab (used in 2D minimap & CAD fallback)
  const neighborParcels: NeighborSilhouette[] = [];
  const padX = bbox.width * 0.68 + 1.4;
  const padZ = bbox.depth * 0.68 + 1.4;
  const ringOffsets: Array<[number, number, number, number, string]> = [
    [-padX, -padZ * 0.4, bbox.width * 0.62, bbox.depth * 0.58, 'Lote Lind. N-O'],
    [padX, -padZ * 0.45, bbox.width * 0.68, bbox.depth * 0.52, 'Parcela Colind. E'],
    [-padX * 0.85, padZ * 0.72, bbox.width * 0.7, bbox.depth * 0.5, 'Colindante S-O'],
    [padX * 0.8, padZ * 0.75, bbox.width * 0.6, bbox.depth * 0.54, 'Faja Vial / Sur'],
  ];

  ringOffsets.forEach(([ox, oz, w, d, label], idx) => {
    const jitter = (deterministicHash2D(centerMx + idx, centerMy - idx) - 0.5) * 0.08;
    neighborParcels.push({
      id: `nbr-${idx}`,
      x: bbox.centerX + ox,
      z: bbox.centerZ + oz,
      w: Math.max(1.8, w),
      d: Math.max(1.6, d),
      rotY: jitter,
      label,
    });
  });

  const primaryPolyRing = primaryPoly?.uniqueVertices ?? [];
  const isInsidePrimaryPolygon = (x: number, z: number): boolean => {
    if (primaryPolyRing.length >= 3) {
      return pointInPolygonXZ(x, z, primaryPolyRing);
    }
    return x >= bbox.minX && x <= bbox.maxX && z >= bbox.minZ && z <= bbox.maxZ;
  };

  return {
    polygons,
    lines,
    markers,
    primaryVertices,
    liveGpsScenePoint,
    stats: {
      minElevM: Number(minElev.toFixed(2)),
      maxElevM: Number(maxElev.toFixed(2)),
      avgElevM: Number(avgElevM.toFixed(2)),
      desnivelM: Number(desnivelM.toFixed(2)),
      avgSlopePct: Number(avgSlopePct.toFixed(1)),
      totalVertices,
      hasRealElevationVariance,
      scaleMetersPerUnit: Number(scaleMetersPerUnit.toFixed(2)),
      spanMeters: Math.round(spanMeters),
      topographyIndexPct,
    },
    bbox,
    groundExtent,
    biome,
    provinceName,
    elevationProfile,
    neighborParcels,
    surroundingBuildings,
    surroundingRoads,
    surroundingWaters,
    surroundingGreenZones,
    heightAt,
    isInsidePrimaryPolygon,
    projectLatLonToScene,
  };
}
