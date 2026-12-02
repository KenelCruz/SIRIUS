import { describe, expect, it } from 'vitest';
import type { GeoPoint, KmzFeature } from '../../types/geodesy';
import { latLonToUtm19N } from '../../utils/geodesy';
import {
  buildD3PerspectiveScene,
  computeSegmentAzimuthDeg,
} from '../../utils/d3KmzPerspective';

function buildSampleParcel(): {
  features: KmzFeature[];
  centroid: GeoPoint;
} {
  const p1 = latLonToUtm19N(18.6341, -68.4218, 15.0);
  const p2 = latLonToUtm19N(18.6341, -68.4162, 22.5);
  const p3 = latLonToUtm19N(18.6304, -68.4162, 34.0);
  const p4 = latLonToUtm19N(18.6304, -68.4218, 19.0);
  const closing = latLonToUtm19N(18.6341, -68.4218, 15.0);

  const poly: KmzFeature = {
    id: 'poly-bavaro',
    name: 'Parcela Matriz 408-A',
    description: 'Deslinde costero',
    attributes: { Codigo: 'DC-10-PARC-2026-1402', Provincia: 'La Altagracia' },
    geometryType: 'Polygon',
    points: [p1, p2, p3, p4, closing],
    areaM2: 241000,
    perimeterM: 1980,
  };

  const controlPt: KmzFeature = {
    id: 'pt-pg01',
    name: 'PG-01',
    geometryType: 'Point',
    points: [p1],
    areaM2: 0,
    perimeterM: 0,
  };

  const centroid = latLonToUtm19N(18.63225, -68.419, 22.6);
  return { features: [poly, controlPt], centroid };
}

describe('d3KmzPerspective', () => {
  it('computes cardinal azimuth angles accurately', () => {
    const origin = latLonToUtm19N(18.5, -69.9, 10);
    const north = latLonToUtm19N(18.51, -69.9, 10);
    const east = latLonToUtm19N(18.5, -69.89, 10);

    const azN = computeSegmentAzimuthDeg(origin, north);
    const azE = computeSegmentAzimuthDeg(origin, east);

    expect(azN).toBeLessThan(3);
    expect(azE).toBeGreaterThan(87);
    expect(azE).toBeLessThan(93);
  });

  it('projects extruded polygon walls with directional 3D shading and painter depth sorting', () => {
    const { features, centroid } = buildSampleParcel();
    const scene = buildD3PerspectiveScene(features, centroid, {
      width: 800,
      height: 450,
      yawDeg: -34,
      pitchDeg: 46,
      zoom: 1,
      extrusionScale: 1.5,
    });

    expect(scene.polygons).toHaveLength(1);
    expect(scene.walls).toHaveLength(4);
    expect(scene.markers).toHaveLength(1);
    expect(scene.gridLines.length).toBeGreaterThan(8);
    expect(scene.elevationRange.desnivelM).toBeCloseTo(19, 1);

    // Painter's sort: walls must be ordered from farthest camZ to nearest camZ
    for (let i = 1; i < scene.walls.length; i++) {
      expect(scene.walls[i - 1].avgCamZ).toBeGreaterThanOrEqual(scene.walls[i].avgCamZ);
    }

    // Directional shading must produce distinct light intensities across different wall orientations
    const intensities = new Set(scene.walls.map((w) => w.fillColor));
    expect(intensities.size).toBeGreaterThanOrEqual(3);
  });

  it('adjusts perspective foreshortening and wall illumination when camera yaw/extrusion changes', () => {
    const { features, centroid } = buildSampleParcel();
    const sceneA = buildD3PerspectiveScene(features, centroid, {
      width: 640,
      height: 400,
      yawDeg: -35,
      pitchDeg: 45,
      zoom: 1,
      extrusionScale: 1,
    });
    const sceneB = buildD3PerspectiveScene(features, centroid, {
      width: 640,
      height: 400,
      yawDeg: 115,
      pitchDeg: 32,
      zoom: 1.4,
      extrusionScale: 2.4,
    });

    expect(sceneA.polygons[0].lightAngleDeg).not.toBe(sceneB.polygons[0].lightAngleDeg);
    expect(sceneA.polygons[0].topPoints2D[0]).not.toEqual(sceneB.polygons[0].topPoints2D[0]);
  });

  it('projects LineString elevation curtains and live GPS field marker', () => {
    const a = latLonToUtm19N(18.48, -69.93, 12);
    const b = latLonToUtm19N(18.485, -69.925, 24);
    const lineFeature: KmzFeature = {
      id: 'line-ruta',
      name: 'Tramo Norte',
      geometryType: 'LineString',
      points: [a, b],
      areaM2: 0,
      perimeterM: 760,
    };
    const liveGps = latLonToUtm19N(18.482, -69.928, 18);
    const scene = buildD3PerspectiveScene(
      [lineFeature],
      a,
      { width: 640, height: 400, yawDeg: -30, pitchDeg: 48, zoom: 1, extrusionScale: 1.3 },
      liveGps
    );

    expect(scene.lines).toHaveLength(1);
    expect(scene.lines[0].curtainQuads).toHaveLength(1);
    expect(scene.markers.some((m) => m.isLiveGps)).toBe(true);
  });
});
