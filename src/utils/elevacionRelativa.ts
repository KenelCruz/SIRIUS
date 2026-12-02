import type { GeoPoint, KmzFeature } from '../types/geodesy';

export interface RelativeElevationItem {
  featureId: string;
  name: string;
  geometryType: KmzFeature['geometryType'];
  avgElevM: number;
  minElevM: number;
  maxElevM: number;
  /** Normalized relative elevation in [0, 1] across the file's terrain range */
  elevacionRelativa: number;
  /** Relative elevation delta in meters above terrain minimum */
  elevacionRelativaM: number;
  /** Negative Y-axis pixel offset for CSS transform (0 = lowest, -maxOffsetPx = highest) */
  offsetYPx: number;
  /** Ready-to-apply CSS transform string */
  cssTransform: string;
  /** Stacking hierarchy z-index ordered by elevation */
  zIndex: number;
}

export interface RelativeElevationVertex {
  elevM: number;
  elevacionRelativa: number;
  elevacionRelativaM: number;
  offsetYPx: number;
  cssTransform: string;
  zIndex: number;
}

export interface KmzRelativeElevationMap {
  terrainMinElevM: number;
  terrainMaxElevM: number;
  terrainSpanElevM: number;
  factor: number;
  maxOffsetPx: number;
  /** Features sorted descending by elevacionRelativa (highest terrain first) */
  hierarchy: RelativeElevationItem[];
  byFeatureId: Record<string, RelativeElevationItem>;
  getVertexElevation: (pt: GeoPoint) => RelativeElevationVertex;
}

export function normalizeElevationFactor(propValue: number | boolean | undefined): number {
  if (propValue === false) return 0;
  if (propValue === true || propValue === undefined) return 1;
  if (!Number.isFinite(propValue)) return 1;
  return Math.max(0, Math.min(3, propValue));
}

/**
 * Computes normalized relative elevation ('elevacionRelativa') and CSS Y-axis transform offsets
 * for every feature and vertex in a loaded KMZ/KML/GeoJSON file.
 */
export function computeKmzRelativeElevation(
  features: KmzFeature[],
  centroid: GeoPoint,
  elevacionRelativaProp: number | boolean = 1,
  maxOffsetPx: number = 28
): KmzRelativeElevationMap {
  const factor = normalizeElevationFactor(elevacionRelativaProp);
  const allPoints = features.flatMap((f) => f.points);
  const refPoints = allPoints.length > 0 ? allPoints : [centroid];

  let minElev = Infinity;
  let maxElev = -Infinity;
  for (const pt of refPoints) {
    if (pt.elev < minElev) minElev = pt.elev;
    if (pt.elev > maxElev) maxElev = pt.elev;
  }

  if (!Number.isFinite(minElev)) minElev = centroid.elev;
  if (!Number.isFinite(maxElev)) maxElev = centroid.elev;
  const spanElev = Math.max(0, maxElev - minElev);

  const buildItemMetrics = (
    normRaw: number,
    deltaM: number
  ): { norm: number; offsetYPx: number; cssTransform: string; zIndex: number } => {
    const clampedNorm = Math.max(0, Math.min(1, normRaw));
    const rawOffset =
      factor <= 0 || clampedNorm <= 0
        ? 0
        : -Number((clampedNorm * maxOffsetPx * factor).toFixed(2));
    const effectiveOffset = rawOffset === 0 ? 0 : rawOffset;
    return {
      norm: Number(clampedNorm.toFixed(4)),
      offsetYPx: effectiveOffset,
      cssTransform: `translate3d(0px, ${effectiveOffset}px, 0px)`,
      zIndex: 100 + Math.round(clampedNorm * 900),
    };
  };

  const byFeatureId: Record<string, RelativeElevationItem> = {};
  const items: RelativeElevationItem[] = [];

  for (const feat of features) {
    let fMin = Infinity;
    let fMax = -Infinity;
    let fSum = 0;
    for (const pt of feat.points) {
      if (pt.elev < fMin) fMin = pt.elev;
      if (pt.elev > fMax) fMax = pt.elev;
      fSum += pt.elev;
    }
    const avgElev = feat.points.length > 0 ? fSum / feat.points.length : centroid.elev;
    if (!Number.isFinite(fMin)) fMin = avgElev;
    if (!Number.isFinite(fMax)) fMax = avgElev;

    const deltaM = Math.max(0, avgElev - minElev);
    let normRaw: number;
    if (typeof feat.elevacionRelativa === 'number' && Number.isFinite(feat.elevacionRelativa)) {
      // Allow explicit override in [0..1] or meters
      normRaw =
        feat.elevacionRelativa > 1 && spanElev > 0.05
          ? feat.elevacionRelativa / spanElev
          : feat.elevacionRelativa;
    } else if (spanElev > 0.05) {
      normRaw = deltaM / spanElev;
    } else {
      normRaw = 0;
    }

    const metrics = buildItemMetrics(normRaw, deltaM);
    const item: RelativeElevationItem = {
      featureId: feat.id,
      name: feat.name,
      geometryType: feat.geometryType,
      avgElevM: Number(avgElev.toFixed(2)),
      minElevM: Number(fMin.toFixed(2)),
      maxElevM: Number(fMax.toFixed(2)),
      elevacionRelativa: metrics.norm,
      elevacionRelativaM: Number(deltaM.toFixed(2)),
      offsetYPx: metrics.offsetYPx,
      cssTransform: metrics.cssTransform,
      zIndex: metrics.zIndex,
    };
    byFeatureId[feat.id] = item;
    items.push(item);
  }

  const hierarchy = [...items].sort((a, b) => b.elevacionRelativa - a.elevacionRelativa);

  const getVertexElevation = (pt: GeoPoint): RelativeElevationVertex => {
    const deltaM = Math.max(0, pt.elev - minElev);
    let normRaw = 0;
    if (typeof pt.elevacionRelativa === 'number' && Number.isFinite(pt.elevacionRelativa)) {
      normRaw =
        pt.elevacionRelativa > 1 && spanElev > 0.05
          ? pt.elevacionRelativa / spanElev
          : pt.elevacionRelativa;
    } else if (spanElev > 0.05) {
      normRaw = deltaM / spanElev;
    }
    const metrics = buildItemMetrics(normRaw, deltaM);
    return {
      elevM: Number(pt.elev.toFixed(2)),
      elevacionRelativa: metrics.norm,
      elevacionRelativaM: Number(deltaM.toFixed(2)),
      offsetYPx: metrics.offsetYPx,
      cssTransform: metrics.cssTransform,
      zIndex: metrics.zIndex,
    };
  };

  return {
    terrainMinElevM: Number(minElev.toFixed(2)),
    terrainMaxElevM: Number(maxElev.toFixed(2)),
    terrainSpanElevM: Number(spanElev.toFixed(2)),
    factor,
    maxOffsetPx,
    hierarchy,
    byFeatureId,
    getVertexElevation,
  };
}
