import { describe, expect, it } from 'vitest';
import type { KmzFeature } from '../../types/geodesy';
import { latLonToUtm19N } from '../../utils/geodesy';
import {
  computeKmzRelativeElevation,
  normalizeElevationFactor,
} from '../../utils/elevacionRelativa';

describe('elevacionRelativa', () => {
  const lowPt = latLonToUtm19N(18.63, -68.42, 10);
  const midPt = latLonToUtm19N(18.631, -68.419, 30);
  const highPt = latLonToUtm19N(18.632, -68.418, 50);

  const lowFeature: KmzFeature = {
    id: 'feat-low',
    name: 'Zona Baja',
    geometryType: 'Polygon',
    points: [lowPt, latLonToUtm19N(18.6305, -68.42, 10), latLonToUtm19N(18.63, -68.4195, 10)],
    areaM2: 1200,
    perimeterM: 140,
  };

  const midFeature: KmzFeature = {
    id: 'feat-mid',
    name: 'Terraza Media',
    geometryType: 'LineString',
    points: [midPt, latLonToUtm19N(18.6315, -68.419, 30)],
    areaM2: 0,
    perimeterM: 60,
  };

  const highFeature: KmzFeature = {
    id: 'feat-high',
    name: 'Cumbre Control',
    geometryType: 'Point',
    points: [highPt],
    areaM2: 0,
    perimeterM: 0,
  };

  it('computes visual hierarchy and negative CSS translate3d Y-axis offsets proportional to terrain elevation', () => {
    const map = computeKmzRelativeElevation(
      [lowFeature, midFeature, highFeature],
      midPt,
      true,
      28
    );

    expect(map.terrainMinElevM).toBe(10);
    expect(map.terrainMaxElevM).toBe(50);
    expect(map.terrainSpanElevM).toBe(40);

    // Hierarchy must sort highest elevation first
    expect(map.hierarchy.map((h) => h.featureId)).toEqual([
      'feat-high',
      'feat-mid',
      'feat-low',
    ]);

    expect(map.byFeatureId['feat-low'].elevacionRelativa).toBe(0);
    expect(map.byFeatureId['feat-low'].offsetYPx).toBe(0);
    expect(map.byFeatureId['feat-low'].cssTransform).toBe('translate3d(0px, 0px, 0px)');

    expect(map.byFeatureId['feat-mid'].elevacionRelativa).toBe(0.5);
    expect(map.byFeatureId['feat-mid'].elevacionRelativaM).toBe(20);
    expect(map.byFeatureId['feat-mid'].offsetYPx).toBe(-14);
    expect(map.byFeatureId['feat-mid'].cssTransform).toBe('translate3d(0px, -14px, 0px)');

    expect(map.byFeatureId['feat-high'].elevacionRelativa).toBe(1);
    expect(map.byFeatureId['feat-high'].offsetYPx).toBe(-28);
    expect(map.byFeatureId['feat-high'].zIndex).toBeGreaterThan(
      map.byFeatureId['feat-mid'].zIndex
    );
    expect(map.byFeatureId['feat-mid'].zIndex).toBeGreaterThan(
      map.byFeatureId['feat-low'].zIndex
    );
  });

  it('zeros Y-axis CSS offsets when elevacionRelativa prop is disabled (false or 0)', () => {
    const disabledBool = computeKmzRelativeElevation(
      [lowFeature, highFeature],
      midPt,
      false,
      28
    );
    const disabledZero = computeKmzRelativeElevation(
      [lowFeature, highFeature],
      midPt,
      0,
      28
    );

    expect(disabledBool.byFeatureId['feat-high'].offsetYPx).toBe(0);
    expect(disabledBool.byFeatureId['feat-high'].cssTransform).toBe('translate3d(0px, 0px, 0px)');
    expect(disabledZero.getVertexElevation(highPt).offsetYPx).toBe(0);
    expect(normalizeElevationFactor(undefined)).toBe(1);
  });

  it('respects explicit elevacionRelativa override on individual features', () => {
    const overridden: KmzFeature = {
      ...lowFeature,
      id: 'feat-override',
      elevacionRelativa: 0.75,
    };
    const map = computeKmzRelativeElevation([overridden, highFeature], midPt, 1, 20);
    expect(map.byFeatureId['feat-override'].elevacionRelativa).toBe(0.75);
    expect(map.byFeatureId['feat-override'].offsetYPx).toBe(-15);
  });
});
