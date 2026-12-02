import { describe, expect, it } from 'vitest';
import type { GeoPoint, KmzFeature } from '../../types/geodesy';
import { latLonToUtm19N } from '../../utils/geodesy';
import { buildKml3dSceneModel, pointInPolygonXZ } from '../../utils/kml3dGeometry';

function makeRectPolygon(elevs: [number, number, number, number]): {
  feature: KmzFeature;
  centroid: GeoPoint;
} {
  const p1 = latLonToUtm19N(18.6341, -68.4218, elevs[0]);
  const p2 = latLonToUtm19N(18.6341, -68.4162, elevs[1]);
  const p3 = latLonToUtm19N(18.6304, -68.4162, elevs[2]);
  const p4 = latLonToUtm19N(18.6304, -68.4218, elevs[3]);
  const closing = latLonToUtm19N(18.6341, -68.4218, elevs[0]);

  const feature: KmzFeature = {
    id: 'poly-test-1',
    name: 'Parcela Matriz 408-A',
    geometryType: 'Polygon',
    points: [p1, p2, p3, p4, closing],
    areaM2: 241000,
    perimeterM: 1980,
  };
  const centroid = latLonToUtm19N(18.63225, -68.419, (elevs[0] + elevs[1] + elevs[2] + elevs[3]) / 4);
  return { feature, centroid };
}

describe('kml3dGeometry', () => {
  it('deduplicates closing ring vertex and centers polygon in right-handed 3D space', () => {
    const { feature, centroid } = makeRectPolygon([16, 18, 42, 20]);
    const model = buildKml3dSceneModel([feature], centroid);

    expect(model.polygons).toHaveLength(1);
    expect(model.polygons[0].vertices).toHaveLength(5);
    expect(model.polygons[0].uniqueVertices).toHaveLength(4);
    expect(model.primaryVertices).toHaveLength(4);
    expect(model.stats.hasRealElevationVariance).toBe(true);
    expect(model.stats.minElevM).toBe(16);
    expect(model.stats.maxElevM).toBe(42);
    expect(model.stats.desnivelM).toBe(26);
    expect(model.stats.avgSlopePct).toBeGreaterThan(0);

    // Highest vertex should sit meaningfully higher in +Y than lowest vertex
    const vMin = model.primaryVertices[0];
    const vMax = model.primaryVertices[2];
    expect(vMax.y).toBeGreaterThan(vMin.y + 0.9);
    // Easting increases -> +X, Northing decreases (south) -> +Z
    expect(model.primaryVertices[1].x).toBeGreaterThan(model.primaryVertices[0].x);
    expect(model.primaryVertices[2].z).toBeGreaterThan(model.primaryVertices[1].z);
  });

  it('evaluates IDW heightAt accurately at vertices and interior', () => {
    const { feature, centroid } = makeRectPolygon([1180, 1200, 1225, 1195]);
    const model = buildKml3dSceneModel([feature], centroid);

    for (const v of model.primaryVertices) {
      expect(model.heightAt(v.x, v.z)).toBeCloseTo(v.y, 4);
    }

    expect(model.isInsidePrimaryPolygon(model.bbox.centerX, model.bbox.centerZ)).toBe(true);
    expect(model.isInsidePrimaryPolygon(model.bbox.maxX + 2, model.bbox.maxZ + 2)).toBe(false);
  });

  it('supports LineString and Point KML geometries without polygons', () => {
    const a = latLonToUtm19N(18.48, -69.93, 12);
    const b = latLonToUtm19N(18.485, -69.925, 15);
    const lineFeature: KmzFeature = {
      id: 'line-1',
      name: 'Trazo Vial',
      geometryType: 'LineString',
      points: [a, b],
      areaM2: 0,
      perimeterM: 760,
    };
    const ptFeature: KmzFeature = {
      id: 'pt-1',
      name: 'PG-01',
      geometryType: 'Point',
      points: [a],
      areaM2: 0,
      perimeterM: 0,
    };
    const liveGps = latLonToUtm19N(18.482, -69.928, 13.5);
    const model = buildKml3dSceneModel([lineFeature, ptFeature], a, liveGps);

    expect(model.polygons).toHaveLength(0);
    expect(model.lines).toHaveLength(1);
    expect(model.markers).toHaveLength(1);
    expect(model.liveGpsScenePoint).not.toBeNull();
    expect(model.elevationProfile).toHaveLength(2);
    expect(model.neighborParcels).toHaveLength(4);
  });

  it('pointInPolygonXZ handles concave L-shaped parcels accurately', () => {
    const lShape = [
      { x: -2, z: -2 },
      { x: 2, z: -2 },
      { x: 2, z: 0 },
      { x: 0, z: 0 },
      { x: 0, z: 2 },
      { x: -2, z: 2 },
    ];
    expect(pointInPolygonXZ(-1, 1, lShape)).toBe(true);
    expect(pointInPolygonXZ(1, 1, lShape)).toBe(false);
  });
});
