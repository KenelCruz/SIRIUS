import type { GeoPoint, KmzFeature } from '../types/geodesy';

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
  vertices: ScenePoint3D[];
  uniqueVertices: ScenePoint3D[];
  areaM2: number;
  perimeterM: number;
}

export interface SceneLine3D {
  featureId: string;
  name: string;
  vertices: ScenePoint3D[];
  lengthM: number;
}

export interface SceneMarker3D {
  featureId: string;
  name: string;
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

export interface Kml3dSceneModel {
  polygons: ScenePolygon3D[];
  lines: SceneLine3D[];
  markers: SceneMarker3D[];
  primaryVertices: ScenePoint3D[];
  liveGpsScenePoint: ScenePoint3D | null;
  stats: Kml3dTerrainStats;
  bbox: Kml3dBoundingBox;
  elevationProfile: ElevationProfileSample[];
  neighborParcels: NeighborSilhouette[];
  heightAt: (x: number, z: number) => number;
  isInsidePrimaryPolygon: (x: number, z: number) => boolean;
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

/**
 * Deterministic spatial hash for subtle organic micro-relief & foliage placement.
 */
function deterministicHash2D(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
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

/**
 * Converts real WGS84 / UTM 19N KmzFeatures into a normalized right-handed 3D scene model
 * (+X = East, -Z = North, +Y = Elevation) with IDW terrain heightfield and surveying metrics.
 */
export function buildKml3dSceneModel(
  features: KmzFeature[],
  centroid: GeoPoint,
  liveGpsPoint?: GeoPoint | null
): Kml3dSceneModel {
  const allPoints = features.flatMap((f) => f.points);
  const referencePoints = allPoints.length > 0 ? allPoints : [centroid];

  let minE = Infinity;
  let maxE = -Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  let minElev = Infinity;
  let maxElev = -Infinity;
  let elevSum = 0;

  for (const pt of referencePoints) {
    if (pt.easting < minE) minE = pt.easting;
    if (pt.easting > maxE) maxE = pt.easting;
    if (pt.northing < minN) minN = pt.northing;
    if (pt.northing > maxN) maxN = pt.northing;
    if (pt.elev < minElev) minElev = pt.elev;
    if (pt.elev > maxElev) maxElev = pt.elev;
    elevSum += pt.elev;
  }

  const centerE = Number.isFinite(minE) ? (minE + maxE) / 2 : centroid.easting;
  const centerN = Number.isFinite(minN) ? (minN + maxN) / 2 : centroid.northing;
  const spanE = Math.max(12, maxE - minE);
  const spanN = Math.max(12, maxN - minN);
  const spanMeters = Math.max(spanE, spanN);
  const scaleUnitsPerMeter = (TARGET_RADIUS_UNITS * 2) / spanMeters;
  const scaleMetersPerUnit = 1 / scaleUnitsPerMeter;

  const avgElevM = referencePoints.length > 0 ? elevSum / referencePoints.length : centroid.elev;
  const desnivelM = Math.max(0, maxElev - minElev);
  const hasRealElevationVariance = desnivelM > 0.25;

  const elevToY = (elevM: number, x: number, z: number): number => {
    if (hasRealElevationVariance) {
      const normalized = (elevM - minElev) / Math.max(desnivelM, 0.01);
      const micro = 0.03 * Math.sin(x * 0.9) * Math.cos(z * 0.9);
      return SLAB_BASE_ELEV_Y + normalized * MAX_RELIEF_Y + micro;
    }
    // Flat coastal or uniform parcel: subtle natural terrain crown so diorama reads 3D
    const micro = 0.08 * Math.sin(x * 0.65 + 0.4) * Math.cos(z * 0.65 - 0.2) + 0.06;
    return SLAB_BASE_ELEV_Y + micro;
  };

  const toScenePoint = (
    pt: GeoPoint,
    vertexIndex: number,
    closingDup: boolean
  ): ScenePoint3D => {
    const x = (pt.easting - centerE) * scaleUnitsPerMeter;
    const z = -(pt.northing - centerN) * scaleUnitsPerMeter;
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
    if (feat.geometryType === 'Polygon' && feat.points.length >= 3) {
      const first = feat.points[0];
      const vertices = feat.points.map((pt, idx) =>
        toScenePoint(pt, idx, isClosingDup(pt, first, idx, feat.points.length))
      );
      const uniqueVertices = vertices.filter((v) => !v.isClosingDuplicate);
      polygons.push({
        featureId: feat.id,
        name: feat.name,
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
        vertices,
        lengthM: feat.perimeterM,
      });
    } else if (feat.points.length >= 1) {
      feat.points.forEach((pt, idx) => {
        markers.push({
          featureId: `${feat.id}-${idx}`,
          name: feat.name,
          point: toScenePoint(pt, idx, false),
        });
      });
    }
  }

  const primaryVertices: ScenePoint3D[] =
    polygons[0]?.uniqueVertices ??
    lines[0]?.vertices ??
    markers.map((m) => m.point);

  // Build IDW heightfield anchored to all real vertices
  const controlSamples =
    primaryVertices.length > 0
      ? primaryVertices
      : [toScenePoint(centroid, 0, false)];

  const heightAt = (x: number, z: number): number => {
    if (!hasRealElevationVariance) {
      return (
        SLAB_BASE_ELEV_Y +
        0.06 +
        0.075 * Math.sin(x * 0.65 + 0.4) * Math.cos(z * 0.65 - 0.2) +
        0.025 * Math.cos(x * 1.3 - z * 0.9)
      );
    }

    let weightSum = 0;
    let valSum = 0;
    for (let i = 0; i < controlSamples.length; i++) {
      const s = controlSamples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 1e-4) {
        return s.y;
      }
      const w = 1 / (distSq + 0.28);
      weightSum += w;
      valSum += w * s.y;
    }
    const base = weightSum > 0 ? valSum / weightSum : SLAB_BASE_ELEV_Y;
    const micro = 0.025 * Math.sin(x * 0.9) * Math.cos(z * 0.9);
    return base + micro;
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

  // Compute bounding box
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

  // Ensure non-zero bbox extents for single-point or thin line KMLs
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

  // Live GPS point projected only if within reasonable proximity (< 15x span); clamp marker gracefully if distant
  let liveGpsScenePoint: ScenePoint3D | null = null;
  if (liveGpsPoint) {
    const rawX = (liveGpsPoint.easting - centerE) * scaleUnitsPerMeter;
    const rawZ = -(liveGpsPoint.northing - centerN) * scaleUnitsPerMeter;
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
  let maxEdgeSlopePct = 0;
  let slopeSum = 0;
  let slopeCount = 0;
  let distAccumM = 0;
  const elevationProfile: ElevationProfileSample[] = [];
  const profileSource = primaryVertices.length > 0 ? primaryVertices : [toScenePoint(centroid, 0, false)];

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
        if (slopePct > maxEdgeSlopePct) maxEdgeSlopePct = slopePct;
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

  // Topographic Complexity / Survey Completeness Score (0..100%)
  // Combines geometric closure, elevation sampling, and GPS/control point richness
  const hasClosedPoly = polygons.length > 0;
  const hasControlPoint = markers.length > 0 || Boolean(liveGpsPoint);
  const vertexCoverage = Math.min(1, primaryVertices.length / 6);
  const rawIndex =
    (hasClosedPoly ? 52 : 35) +
    vertexCoverage * 24 +
    (hasRealElevationVariance ? 14 : 8) +
    (hasControlPoint ? 10 : 0);
  const topographyIndexPct = Math.min(100, Math.round(rawIndex));

  // Generate subtle neighboring cadastral context footprints fading around the hero slab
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
    const jitter = (deterministicHash2D(centerE + idx, centerN - idx) - 0.5) * 0.08;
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

  const primaryPolyRing = polygons[0]?.uniqueVertices ?? [];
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
    elevationProfile,
    neighborParcels,
    heightAt,
    isInsidePrimaryPolygon,
  };
}
