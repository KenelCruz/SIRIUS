import * as d3 from 'd3';
import type { GeoPoint, KmzFeature } from '../types/geodesy';
import { haversineMeters } from './geodesy';

export interface PerspectiveCameraConfig {
  width: number;
  height: number;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
  extrusionScale: number;
  focalDistance?: number;
}

export interface ProjectedVertex3D {
  x: number; // viewport px
  y: number; // viewport px
  wx: number; // normalized world x
  wy: number; // normalized world y (elevation)
  wz: number; // normalized world z
  camZ: number; // camera-space depth (larger = farther)
  scale: number; // perspective scale factor
  point: GeoPoint;
  vertexIndex: number;
  featureId: string;
  featureName: string;
}

export interface ShadedWallFace3D {
  id: string;
  featureId: string;
  featureName: string;
  edgeIndex: number;
  fromLabel: string;
  toLabel: string;
  fromVertexIndex: number;
  toVertexIndex: number;
  points2D: Array<[number, number]>;
  avgCamZ: number;
  lightIntensity: number; // 0..1
  fillColor: string;
  strokeColor: string;
  horizontalDistM: number;
  azimuthDeg: number;
  deltaElevM: number;
  slopePct: number;
  fromPoint: GeoPoint;
  toPoint: GeoPoint;
}

export interface ShadedPolygonTop3D {
  id: string;
  feature: KmzFeature;
  topPoints2D: Array<[number, number]>;
  basePoints2D: Array<[number, number]>;
  shadowPoints2D: Array<[number, number]>;
  avgCamZ: number;
  lightAngleDeg: number;
  fillStart: string;
  fillEnd: string;
  minElevM: number;
  maxElevM: number;
  vertices: ProjectedVertex3D[];
}

export interface ShadedLine3D {
  id: string;
  feature: KmzFeature;
  topPoints2D: Array<[number, number]>;
  basePoints2D: Array<[number, number]>;
  shadowPoints2D: Array<[number, number]>;
  curtainQuads: Array<{
    points2D: Array<[number, number]>;
    avgCamZ: number;
    fillColor: string;
  }>;
  avgCamZ: number;
  vertices: ProjectedVertex3D[];
}

export interface ShadedMarker3D {
  id: string;
  featureId: string;
  name: string;
  description?: string;
  attributes?: Record<string, string>;
  isLiveGps: boolean;
  top2D: [number, number];
  base2D: [number, number];
  shadow2D: [number, number];
  camZ: number;
  scale: number;
  point: GeoPoint;
}

export interface PerspectiveGridLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isMajor: boolean;
}

export interface D3PerspectiveScene {
  polygons: ShadedPolygonTop3D[];
  walls: ShadedWallFace3D[];
  lines: ShadedLine3D[];
  markers: ShadedMarker3D[];
  gridLines: PerspectiveGridLine[];
  compassNorth: {
    origin: [number, number];
    tip: [number, number];
  };
  elevationRange: {
    minElevM: number;
    maxElevM: number;
    desnivelM: number;
  };
  scaleMetersPerUnit: number;
  spanMeters: number;
  lightDirection: { x: number; y: number; z: number };
}

function normalize3(x: number, y: number, z: number): { x: number; y: number; z: number } {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

/**
 * Computes clockwise azimuth in degrees (0° = North, 90° = East) between two GeoPoints.
 */
export function computeSegmentAzimuthDeg(a: GeoPoint, b: GeoPoint): number {
  const dE = b.easting - a.easting;
  const dN = b.northing - a.northing;
  if (Math.abs(dE) < 1e-9 && Math.abs(dN) < 1e-9) return 0;
  const rad = Math.atan2(dE, dN);
  return ((rad * 180) / Math.PI + 360) % 360;
}

function isClosingDuplicatePoint(
  pt: GeoPoint,
  first: GeoPoint,
  idx: number,
  total: number
): boolean {
  return (
    idx === total - 1 &&
    total > 3 &&
    Math.abs(pt.lat - first.lat) < 1e-6 &&
    Math.abs(pt.lon - first.lon) < 1e-6
  );
}

/**
 * Projects 3D world coordinates through yaw/pitch camera rotation + true perspective division
 * using D3 linear viewport scales.
 */
export function buildD3PerspectiveScene(
  features: KmzFeature[],
  centroid: GeoPoint,
  camera: PerspectiveCameraConfig,
  liveGpsPoint?: GeoPoint | null
): D3PerspectiveScene {
  const width = Math.max(240, camera.width);
  const height = Math.max(200, camera.height);
  const yawRad = (camera.yawDeg * Math.PI) / 180;
  const pitchRad = (Math.max(12, Math.min(86, camera.pitchDeg)) * Math.PI) / 180;
  const zoom = Math.max(0.45, Math.min(3.5, camera.zoom));
  const extrusionScale = Math.max(0.4, Math.min(3.2, camera.extrusionScale));
  const focal = camera.focalDistance ?? 8.5;

  const allPoints = features.flatMap((f) => f.points);
  const refPts = allPoints.length > 0 ? allPoints : [centroid];

  const [rawMinE, rawMaxE] = d3.extent(refPts, (p) => p.easting);
  const [rawMinN, rawMaxN] = d3.extent(refPts, (p) => p.northing);
  const [rawMinElev, rawMaxElev] = d3.extent(refPts, (p) => p.elev);

  const minE = rawMinE ?? centroid.easting;
  const maxE = rawMaxE ?? centroid.easting;
  const minN = rawMinN ?? centroid.northing;
  const maxN = rawMaxN ?? centroid.northing;
  const minElevM = rawMinElev ?? centroid.elev;
  const maxElevM = rawMaxElev ?? centroid.elev;
  const desnivelM = Math.max(0, maxElevM - minElevM);

  const centerE = (minE + maxE) / 2;
  const centerN = (minN + maxN) / 2;
  const spanE = Math.max(12, maxE - minE);
  const spanN = Math.max(12, maxN - minN);
  const spanMeters = Math.max(spanE, spanN);

  const WORLD_RADIUS = 2.6;
  const unitsPerMeter = (WORLD_RADIUS * 2) / spanMeters;
  const scaleMetersPerUnit = 1 / unitsPerMeter;

  // D3 linear scale mapping real elevation (msnm) -> normalized 3D height
  const elevHeightScale = d3
    .scaleLinear()
    .domain([minElevM, desnivelM > 0.2 ? maxElevM : minElevM + 1])
    .range([0.28 * extrusionScale, (desnivelM > 0.2 ? 1.15 : 0.42) * extrusionScale]);

  const baseFoundationY = -0.18;

  // Directional Sun Vector in world space (warm upper-west-south illumination)
  const lightDir = normalize3(-0.62, 0.7, 0.48);

  // D3 Lab color interpolators for physically plausible directional 3D face shading
  const wallColorScale = d3.interpolateLab('#0A2036', '#38BDF8');
  const wallStrokeScale = d3.interpolateLab('#071726', '#7DD3FC');
  const topHighlightScale = d3.interpolateLab('#0369A1', '#38BDF8');

  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  const fitScale = Math.min(width, height) * 0.215 * zoom;
  const xScreenScale = d3.scaleLinear().domain([-1, 1]).range([width * 0.5 - fitScale, width * 0.5 + fitScale]);
  const yScreenScale = d3.scaleLinear().domain([-1, 1]).range([height * 0.54 + fitScale, height * 0.54 - fitScale]);

  const projectWorld = (
    wx: number,
    wy: number,
    wz: number
  ): { sx: number; sy: number; camZ: number; scale: number } => {
    // 1. Yaw rotation around +Y
    const rx = wx * cosY - wz * sinY;
    const rz = wx * sinY + wz * cosY;
    const ry = wy;

    // 2. Pitch tilt around +X
    const ryTilt = ry * cosP - rz * sinP;
    const rzTilt = ry * sinP + rz * cosP;

    // 3. Perspective division (camera positioned at +focal along tilted Z)
    const camZ = focal - rzTilt;
    const persp = focal / Math.max(1.2, camZ);

    return {
      sx: xScreenScale(rx * persp),
      sy: yScreenScale(ryTilt * persp),
      camZ,
      scale: persp,
    };
  };

  const toWorldCoords = (pt: GeoPoint) => {
    const wx = (pt.easting - centerE) * unitsPerMeter;
    const wz = -(pt.northing - centerN) * unitsPerMeter;
    const wy = elevHeightScale(pt.elev);
    return { wx, wy, wz };
  };

  // Cast shadow offset onto ground plane along sun vector
  const projectShadow = (wx: number, wy: number, wz: number) => {
    const heightAboveFloor = Math.max(0.05, wy - (baseFoundationY - 0.05));
    const shadowFactor = heightAboveFloor / Math.max(0.25, lightDir.y);
    const sxw = wx - lightDir.x * shadowFactor * 0.48;
    const szw = wz - lightDir.z * shadowFactor * 0.48;
    return projectWorld(sxw, baseFoundationY - 0.04, szw);
  };

  // Reference 3D Perspective Grid at foundation datum
  const gridLines: PerspectiveGridLine[] = [];
  const gridExtent = 3.4;
  const gridStep = 0.68;
  let gIdx = 0;
  for (let t = -gridExtent; t <= gridExtent + 1e-4; t += gridStep) {
    const isMajor = Math.abs(t) < 1e-3 || Math.abs(Math.abs(t) - gridStep * 2) < 1e-2;
    const a1 = projectWorld(t, baseFoundationY - 0.04, -gridExtent);
    const b1 = projectWorld(t, baseFoundationY - 0.04, gridExtent);
    gridLines.push({ id: `gx-${gIdx++}`, x1: a1.sx, y1: a1.sy, x2: b1.sx, y2: b1.sy, isMajor });

    const a2 = projectWorld(-gridExtent, baseFoundationY - 0.04, t);
    const b2 = projectWorld(gridExtent, baseFoundationY - 0.04, t);
    gridLines.push({ id: `gz-${gIdx++}`, x1: a2.sx, y1: a2.sy, x2: b2.sx, y2: b2.sy, isMajor });
  }

  // North Compass Vector in perspective space
  const compOrigin = projectWorld(gridExtent * 0.88, baseFoundationY - 0.02, gridExtent * 0.85);
  const compTip = projectWorld(gridExtent * 0.88, baseFoundationY - 0.02, gridExtent * 0.45);

  const polygons: ShadedPolygonTop3D[] = [];
  const walls: ShadedWallFace3D[] = [];
  const lines: ShadedLine3D[] = [];
  const markers: ShadedMarker3D[] = [];

  for (const feature of features) {
    if (feature.geometryType === 'Polygon' && feature.points.length >= 3) {
      const first = feature.points[0];
      const uniquePts = feature.points.filter(
        (pt, idx) => !isClosingDuplicatePoint(pt, first, idx, feature.points.length)
      );
      if (uniquePts.length < 3) continue;

      // Signed area in XZ to detect winding and orient outward wall normals consistently
      let signedAreaXZ = 0;
      const worldPts = uniquePts.map((pt) => toWorldCoords(pt));
      for (let i = 0; i < worldPts.length; i++) {
        const curr = worldPts[i];
        const next = worldPts[(i + 1) % worldPts.length];
        signedAreaXZ += curr.wx * next.wz - next.wx * curr.wz;
      }
      const windingSign = signedAreaXZ >= 0 ? 1 : -1;

      const topPoints2D: Array<[number, number]> = [];
      const basePoints2D: Array<[number, number]> = [];
      const shadowPoints2D: Array<[number, number]> = [];
      const projectedVertices: ProjectedVertex3D[] = [];
      let camZSum = 0;
      let polyMinElev = Infinity;
      let polyMaxElev = -Infinity;

      uniquePts.forEach((pt, vIdx) => {
        const w = worldPts[vIdx];
        const pTop = projectWorld(w.wx, w.wy, w.wz);
        const pBase = projectWorld(w.wx, baseFoundationY, w.wz);
        const pShadow = projectShadow(w.wx, w.wy, w.wz);

        topPoints2D.push([pTop.sx, pTop.sy]);
        basePoints2D.push([pBase.sx, pBase.sy]);
        shadowPoints2D.push([pShadow.sx, pShadow.sy]);
        camZSum += pTop.camZ;
        if (pt.elev < polyMinElev) polyMinElev = pt.elev;
        if (pt.elev > polyMaxElev) polyMaxElev = pt.elev;

        projectedVertices.push({
          x: pTop.sx,
          y: pTop.sy,
          wx: w.wx,
          wy: w.wy,
          wz: w.wz,
          camZ: pTop.camZ,
          scale: pTop.scale,
          point: pt,
          vertexIndex: vIdx,
          featureId: feature.id,
          featureName: feature.name,
        });
      });

      // Build extruded 3D side wall faces with Lambertian directional shading
      for (let i = 0; i < uniquePts.length; i++) {
        const nextIdx = (i + 1) % uniquePts.length;
        const pA = uniquePts[i];
        const pB = uniquePts[nextIdx];
        const wA = worldPts[i];
        const wB = worldPts[nextIdx];

        const topA = projectWorld(wA.wx, wA.wy, wA.wz);
        const topB = projectWorld(wB.wx, wB.wy, wB.wz);
        const botB = projectWorld(wB.wx, baseFoundationY, wB.wz);
        const botA = projectWorld(wA.wx, baseFoundationY, wA.wz);

        // Outward normal in XZ plane
        const edgeX = wB.wx - wA.wx;
        const edgeZ = wB.wz - wA.wz;
        const nOut = normalize3(edgeZ * windingSign, 0.18, -edgeX * windingSign);
        const dot = Math.max(-1, Math.min(1, nOut.x * lightDir.x + nOut.y * lightDir.y + nOut.z * lightDir.z));
        const lightIntensity = Math.max(0.08, Math.min(0.98, dot * 0.5 + 0.52));

        const horizontalDistM = haversineMeters(pA.lat, pA.lon, pB.lat, pB.lon);
        const deltaElevM = pB.elev - pA.elev;
        const slopePct = horizontalDistM > 0.2 ? (Math.abs(deltaElevM) / horizontalDistM) * 100 : 0;

        walls.push({
          id: `${feature.id}-wall-${i}`,
          featureId: feature.id,
          featureName: feature.name,
          edgeIndex: i,
          fromLabel: `V${i + 1}`,
          toLabel: `V${nextIdx + 1}`,
          fromVertexIndex: i,
          toVertexIndex: nextIdx,
          points2D: [
            [topA.sx, topA.sy],
            [topB.sx, topB.sy],
            [botB.sx, botB.sy],
            [botA.sx, botA.sy],
          ],
          avgCamZ: (topA.camZ + topB.camZ + botA.camZ + botB.camZ) * 0.25,
          lightIntensity,
          fillColor: wallColorScale(lightIntensity),
          strokeColor: wallStrokeScale(Math.min(1, lightIntensity + 0.12)),
          horizontalDistM: Number(horizontalDistM.toFixed(2)),
          azimuthDeg: Number(computeSegmentAzimuthDeg(pA, pB).toFixed(1)),
          deltaElevM: Number(deltaElevM.toFixed(2)),
          slopePct: Number(slopePct.toFixed(1)),
          fromPoint: pA,
          toPoint: pB,
        });
      }

      // Top face directional light angle rotated with camera yaw
      const lightAngleDeg = ((135 - camera.yawDeg) % 360 + 360) % 360;
      polygons.push({
        id: feature.id,
        feature,
        topPoints2D,
        basePoints2D,
        shadowPoints2D,
        avgCamZ: camZSum / uniquePts.length,
        lightAngleDeg,
        fillStart: topHighlightScale(0.75),
        fillEnd: topHighlightScale(0.22),
        minElevM: Number(polyMinElev.toFixed(2)),
        maxElevM: Number(polyMaxElev.toFixed(2)),
        vertices: projectedVertices,
      });
    } else if (feature.geometryType === 'LineString' && feature.points.length >= 2) {
      const topPoints2D: Array<[number, number]> = [];
      const basePoints2D: Array<[number, number]> = [];
      const shadowPoints2D: Array<[number, number]> = [];
      const curtainQuads: ShadedLine3D['curtainQuads'] = [];
      const projectedVertices: ProjectedVertex3D[] = [];
      let camZSum = 0;

      const worldPts = feature.points.map((pt) => toWorldCoords(pt));
      feature.points.forEach((pt, idx) => {
        const w = worldPts[idx];
        const pTop = projectWorld(w.wx, w.wy + 0.08, w.wz);
        const pBase = projectWorld(w.wx, baseFoundationY, w.wz);
        const pShadow = projectShadow(w.wx, w.wy + 0.08, w.wz);
        topPoints2D.push([pTop.sx, pTop.sy]);
        basePoints2D.push([pBase.sx, pBase.sy]);
        shadowPoints2D.push([pShadow.sx, pShadow.sy]);
        camZSum += pTop.camZ;
        projectedVertices.push({
          x: pTop.sx,
          y: pTop.sy,
          wx: w.wx,
          wy: w.wy + 0.08,
          wz: w.wz,
          camZ: pTop.camZ,
          scale: pTop.scale,
          point: pt,
          vertexIndex: idx,
          featureId: feature.id,
          featureName: feature.name,
        });
      });

      for (let i = 0; i < feature.points.length - 1; i++) {
        const wA = worldPts[i];
        const wB = worldPts[i + 1];
        const tA = projectWorld(wA.wx, wA.wy + 0.08, wA.wz);
        const tB = projectWorld(wB.wx, wB.wy + 0.08, wB.wz);
        const bB = projectWorld(wB.wx, baseFoundationY, wB.wz);
        const bA = projectWorld(wA.wx, baseFoundationY, wA.wz);
        const n = normalize3(wB.wz - wA.wz, 0.25, -(wB.wx - wA.wx));
        const dot = Math.abs(n.x * lightDir.x + n.y * lightDir.y + n.z * lightDir.z);
        curtainQuads.push({
          points2D: [
            [tA.sx, tA.sy],
            [tB.sx, tB.sy],
            [bB.sx, bB.sy],
            [bA.sx, bA.sy],
          ],
          avgCamZ: (tA.camZ + tB.camZ + bA.camZ + bB.camZ) * 0.25,
          fillColor: d3.interpolateLab('#B45309', '#FBBF24')(Math.min(1, dot * 0.7 + 0.25)),
        });
      }

      lines.push({
        id: feature.id,
        feature,
        topPoints2D,
        basePoints2D,
        shadowPoints2D,
        curtainQuads,
        avgCamZ: camZSum / feature.points.length,
        vertices: projectedVertices,
      });
    } else {
      feature.points.forEach((pt, idx) => {
        const w = toWorldCoords(pt);
        const top = projectWorld(w.wx, w.wy + 0.38, w.wz);
        const base = projectWorld(w.wx, baseFoundationY, w.wz);
        const shadow = projectShadow(w.wx, w.wy + 0.38, w.wz);
        markers.push({
          id: `${feature.id}-pt-${idx}`,
          featureId: feature.id,
          name: feature.name,
          description: feature.description,
          attributes: feature.attributes,
          isLiveGps: false,
          top2D: [top.sx, top.sy],
          base2D: [base.sx, base.sy],
          shadow2D: [shadow.sx, shadow.sy],
          camZ: top.camZ,
          scale: top.scale,
          point: pt,
        });
      });
    }
  }

  if (liveGpsPoint) {
    const rawWx = (liveGpsPoint.easting - centerE) * unitsPerMeter;
    const rawWz = -(liveGpsPoint.northing - centerN) * unitsPerMeter;
    const dist = Math.hypot(rawWx, rawWz);
    const wx = dist > 3.6 ? (rawWx / dist) * 3.2 : rawWx;
    const wz = dist > 3.6 ? (rawWz / dist) * 3.2 : rawWz;
    const wy = elevHeightScale(liveGpsPoint.elev) + 0.45;
    const top = projectWorld(wx, wy, wz);
    const base = projectWorld(wx, baseFoundationY, wz);
    const shadow = projectShadow(wx, wy, wz);
    markers.push({
      id: 'live-gps-marker',
      featureId: 'live-gps',
      name: 'Posición GPS en Campo',
      isLiveGps: true,
      top2D: [top.sx, top.sy],
      base2D: [base.sx, base.sy],
      shadow2D: [shadow.sx, shadow.sy],
      camZ: top.camZ,
      scale: top.scale,
      point: liveGpsPoint,
    });
  }

  // Painter's Algorithm sort: farthest (largest camZ) drawn first, closest drawn last
  walls.sort((a, b) => b.avgCamZ - a.avgCamZ);
  polygons.sort((a, b) => b.avgCamZ - a.avgCamZ);
  lines.sort((a, b) => b.avgCamZ - a.avgCamZ);
  markers.sort((a, b) => b.camZ - a.camZ);

  return {
    polygons,
    walls,
    lines,
    markers,
    gridLines,
    compassNorth: {
      origin: [compOrigin.sx, compOrigin.sy],
      tip: [compTip.sx, compTip.sy],
    },
    elevationRange: {
      minElevM: Number(minElevM.toFixed(2)),
      maxElevM: Number(maxElevM.toFixed(2)),
      desnivelM: Number(desnivelM.toFixed(2)),
    },
    scaleMetersPerUnit: Number(scaleMetersPerUnit.toFixed(2)),
    spanMeters: Math.round(spanMeters),
    lightDirection: lightDir,
  };
}
