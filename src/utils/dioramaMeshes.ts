import * as THREE from 'three';
import type { DioramaBiome } from '../types/diorama';
import {
  pointInPolygonXZ,
  type Kml3dGroundExtent,
  type Kml3dSceneModel,
  type ScenePoint3D,
  type SceneProjectedPoint,
  type SceneSurroundingBuilding,
} from './kml3dGeometry';

const HYPSO_LOW = new THREE.Color('#0284C7');
const HYPSO_MID = new THREE.Color('#10B981');
const HYPSO_HIGH = new THREE.Color('#F59E0B');
const HYPSO_PEAK = new THREE.Color('#EF4444');
const _tmpColor = new THREE.Color();

export function computeGroundUv(
  x: number,
  z: number,
  extent: Kml3dGroundExtent
): [number, number] {
  const w = Math.max(0.01, extent.width);
  const d = Math.max(0.01, extent.depth);
  const u = (x - extent.minX) / w;
  // North = groundExtent.minZ must map to v = 1 (top of CanvasTexture)
  const v = (extent.maxZ - z) / d;
  return [u, v];
}

function sampleHypsoColor(t: number, out: THREE.Color): void {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped < 0.38) {
    out.copy(HYPSO_LOW).lerp(HYPSO_MID, clamped / 0.38);
  } else if (clamped < 0.75) {
    out.copy(HYPSO_MID).lerp(HYPSO_HIGH, (clamped - 0.38) / 0.37);
  } else {
    out.copy(HYPSO_HIGH).lerp(HYPSO_PEAK, (clamped - 0.75) / 0.25);
  }
}

export function createBiomeTerrainTexture(biome: DioramaBiome): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const palettes: Record<
    DioramaBiome,
    { c0: string; c1: string; c2: string; dotA: string; dotB: string; grid: string }
  > = {
    costero: {
      c0: '#9BB88A',
      c1: '#B8C496',
      c2: '#D8CFA8',
      dotA: 'rgba(245, 232, 199, 0.14)',
      dotB: 'rgba(74, 124, 89, 0.08)',
      grid: 'rgba(255, 255, 255, 0.08)',
    },
    montana: {
      c0: '#244A2B',
      c1: '#2F5E34',
      c2: '#3B663B',
      dotA: 'rgba(134, 239, 172, 0.055)',
      dotB: 'rgba(30, 58, 42, 0.12)',
      grid: 'rgba(226, 244, 255, 0.07)',
    },
    urbano: {
      c0: '#CBD5E1',
      c1: '#D8E1EB',
      c2: '#C3CFD9',
      dotA: 'rgba(148, 163, 184, 0.12)',
      dotB: 'rgba(241, 245, 249, 0.18)',
      grid: 'rgba(71, 85, 105, 0.11)',
    },
    rural: {
      c0: '#356834',
      c1: '#427B3D',
      c2: '#2F5C30',
      dotA: 'rgba(134, 239, 172, 0.06)',
      dotB: 'rgba(20, 83, 45, 0.08)',
      grid: 'rgba(226, 244, 255, 0.08)',
    },
  };

  const p = palettes[biome];
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, p.c0);
    grad.addColorStop(0.5, p.c1);
    grad.addColorStop(1, p.c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1500; i++) {
      const px = ((Math.sin(i * 19.31) * 43758.5453) % 1 + 1) % 1;
      const py = ((Math.sin(i * 73.17) * 29431.117) % 1 + 1) % 1;
      const r = 3 + (i % 12);
      ctx.fillStyle = i % 2 === 0 ? p.dotA : p.dotB;
      ctx.beginPath();
      ctx.arc(px * size, py * size, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    const step = 64;
    for (let g = 0; g <= size; g += step) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

export function createStrataSideTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#2F4D2A');
    grad.addColorStop(0.16, '#4B3A2C');
    grad.addColorStop(0.45, '#5C4838');
    grad.addColorStop(0.74, '#475569');
    grad.addColorStop(1.0, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 32; y < 240; y += 26) {
      ctx.fillStyle = 'rgba(15, 41, 66, 0.14)';
      ctx.fillRect(0, y, 256, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createDioramaContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.06,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(15, 41, 66, 0.44)');
    grad.addColorStop(0.55, 'rgba(15, 41, 66, 0.14)');
    grad.addColorStop(1, 'rgba(15, 41, 66, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Extended continuous surrounding terrain mesh spanning `groundExtent`
 * with georeferenced 1:1 UVs so satellite/OSM map tiles align seamlessly to KMZ + OSM geometry,
 * plus geological cut-away side walls forming a sculpted architectural maquette base.
 */
export function buildExtendedSurroundingTerrain(
  groundExtent: Kml3dGroundExtent,
  heightAt: (x: number, z: number) => number,
  surfaceMat: THREE.Material,
  sideMat: THREE.Material,
  segments = 52
): THREE.Group {
  const group = new THREE.Group();
  const cols = segments + 1;
  const rows = segments + 1;
  const count = cols * rows;

  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);
  const ySamples = new Float32Array(count);

  let minY = Infinity;
  let maxY = -Infinity;

  for (let r = 0; r < rows; r++) {
    const tz = r / segments;
    const z = groundExtent.minZ + tz * groundExtent.depth;
    for (let c = 0; c < cols; c++) {
      const tx = c / segments;
      const x = groundExtent.minX + tx * groundExtent.width;
      const idx = r * cols + c;
      const y = heightAt(x, z);
      ySamples[idx] = y;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      const [u, v] = computeGroundUv(x, z, groundExtent);
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  const spanY = Math.max(0.05, maxY - minY);
  for (let i = 0; i < count; i++) {
    sampleHypsoColor((ySamples[i] - minY) / spanY, _tmpColor);
    colors[i * 3] = _tmpColor.r;
    colors[i * 3 + 1] = _tmpColor.g;
    colors[i * 3 + 2] = _tmpColor.b;
  }

  const indices: number[] = [];
  for (let r = 0; r < segments; r++) {
    for (let c = 0; c < segments; c++) {
      const a = r * cols + c;
      const b = r * cols + c + 1;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + c + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const terrainGeom = new THREE.BufferGeometry();
  terrainGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  terrainGeom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  terrainGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeom.setIndex(indices);
  terrainGeom.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(terrainGeom, surfaceMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.userData = { role: 'topSurface', isSurroundingGround: true, defaultMat: surfaceMat };
  group.add(terrainMesh);

  const cadWire = new THREE.LineSegments(
    new THREE.WireframeGeometry(terrainGeom),
    new THREE.LineBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.24,
    })
  );
  cadWire.position.y = 0.008;
  cadWire.visible = false;
  cadWire.userData = { role: 'cadWire' };
  group.add(cadWire);

  // Geological cut-away skirt along the 4 edges of groundExtent
  const baseFloorY = Math.min(-0.65, minY - 0.55);
  const sidePos: number[] = [];
  const sideUv: number[] = [];
  const sideIdx: number[] = [];
  let cursor = 0;

  const pushStrip = (coords: Array<{ x: number; z: number; y: number }>) => {
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[i];
      const p1 = coords[i + 1];
      const u0 = i / (coords.length - 1);
      const u1 = (i + 1) / (coords.length - 1);
      sidePos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p1.x, baseFloorY, p1.z, p0.x, baseFloorY, p0.z);
      sideUv.push(u0, 1, u1, 1, u1, 0, u0, 0);
      sideIdx.push(cursor, cursor + 2, cursor + 1, cursor, cursor + 3, cursor + 2);
      cursor += 4;
    }
  };

  // North, East, South, West edges
  const northEdge: Array<{ x: number; z: number; y: number }> = [];
  for (let c = 0; c < cols; c++) northEdge.push({ x: positions[c * 3], z: positions[c * 3 + 2], y: ySamples[c] });
  pushStrip(northEdge.reverse());

  const eastEdge: Array<{ x: number; z: number; y: number }> = [];
  for (let r = 0; r < rows; r++) {
    const idx = r * cols + (cols - 1);
    eastEdge.push({ x: positions[idx * 3], z: positions[idx * 3 + 2], y: ySamples[idx] });
  }
  pushStrip(eastEdge.reverse());

  const southEdge: Array<{ x: number; z: number; y: number }> = [];
  for (let c = 0; c < cols; c++) {
    const idx = (rows - 1) * cols + c;
    southEdge.push({ x: positions[idx * 3], z: positions[idx * 3 + 2], y: ySamples[idx] });
  }
  pushStrip(southEdge);

  const westEdge: Array<{ x: number; z: number; y: number }> = [];
  for (let r = 0; r < rows; r++) {
    const idx = r * cols;
    westEdge.push({ x: positions[idx * 3], z: positions[idx * 3 + 2], y: ySamples[idx] });
  }
  pushStrip(westEdge);

  const skirtGeom = new THREE.BufferGeometry();
  skirtGeom.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
  skirtGeom.setAttribute('uv', new THREE.Float32BufferAttribute(sideUv, 2));
  skirtGeom.setIndex(sideIdx);
  skirtGeom.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(skirtGeom, sideMat);
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  return group;
}

function subdivideTriangles2D(
  contour: Array<[number, number]>,
  faces: number[][],
  iterations: number
): { vertices2D: Array<[number, number]>; indices: number[] } {
  const pts: Array<[number, number]> = contour.map(([x, z]) => [x, z]);
  let tris: Array<[number, number, number]> = faces.map(([a, b, c]) => [a, b, c]);

  for (let iter = 0; iter < iterations; iter++) {
    const edgeCache = new Map<string, number>();
    const getMid = (i1: number, i2: number): number => {
      const a = Math.min(i1, i2);
      const b = Math.max(i1, i2);
      const key = `${a}_${b}`;
      const existing = edgeCache.get(key);
      if (existing !== undefined) return existing;
      const p1 = pts[a];
      const p2 = pts[b];
      const idx = pts.length;
      pts.push([(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5]);
      edgeCache.set(key, idx);
      return idx;
    };

    const nextTris: Array<[number, number, number]> = [];
    for (const [a, b, c] of tris) {
      const ab = getMid(a, b);
      const bc = getMid(b, c);
      const ca = getMid(c, a);
      nextTris.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    tris = nextTris;
  }

  const indices: number[] = [];
  for (const [a, b, c] of tris) indices.push(a, b, c);
  return { vertices2D: pts, indices };
}

function dedupeRing<T extends { x: number; z: number }>(ring: T[]): T[] {
  const out: T[] = [];
  for (const pt of ring) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 1e-4) {
      out.push(pt);
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) <= 1e-4) {
      out.pop();
    }
  }
  return out;
}

export function buildTopographicPolygonSlab(
  ring: ScenePoint3D[],
  heightAt: (x: number, z: number) => number,
  groundExtent: Kml3dGroundExtent,
  topMat: THREE.Material,
  sideMat: THREE.Material,
  liftOffset = 0.024
): THREE.Group {
  const group = new THREE.Group();
  const dedupedRing = dedupeRing(ring);
  if (dedupedRing.length < 3) return group;

  const vec2Contour = dedupedRing.map((p) => new THREE.Vector2(p.x, p.z));
  if (THREE.ShapeUtils.isClockWise(vec2Contour)) {
    vec2Contour.reverse();
  }
  const orderedRing: Array<[number, number]> = vec2Contour.map((v) => [v.x, v.y]);
  const rawFaces = THREE.ShapeUtils.triangulateShape(vec2Contour, []);
  if (rawFaces.length === 0) return group;

  const subdivisionLevel = orderedRing.length <= 12 ? 3 : orderedRing.length <= 30 ? 2 : 1;
  const { vertices2D, indices } = subdivideTriangles2D(orderedRing, rawFaces, subdivisionLevel);

  const topPositions = new Float32Array(vertices2D.length * 3);
  const topUvs = new Float32Array(vertices2D.length * 2);
  const topColors = new Float32Array(vertices2D.length * 3);
  const vySamples = new Float32Array(vertices2D.length);

  let minVy = Infinity;
  let maxVy = -Infinity;
  for (let i = 0; i < vertices2D.length; i++) {
    const [vx, vz] = vertices2D[i];
    const vy = heightAt(vx, vz) + liftOffset;
    vySamples[i] = vy;
    if (vy < minVy) minVy = vy;
    if (vy > maxVy) maxVy = vy;
  }
  const vySpan = Math.max(0.01, maxVy - minVy);

  for (let i = 0; i < vertices2D.length; i++) {
    const [vx, vz] = vertices2D[i];
    const vy = vySamples[i];
    topPositions[i * 3] = vx;
    topPositions[i * 3 + 1] = vy;
    topPositions[i * 3 + 2] = vz;
    const [u, v] = computeGroundUv(vx, vz, groundExtent);
    topUvs[i * 2] = u;
    topUvs[i * 2 + 1] = v;
    sampleHypsoColor((vy - minVy) / vySpan, _tmpColor);
    topColors[i * 3] = _tmpColor.r;
    topColors[i * 3 + 1] = _tmpColor.g;
    topColors[i * 3 + 2] = _tmpColor.b;
  }

  const topGeom = new THREE.BufferGeometry();
  topGeom.setAttribute('position', new THREE.BufferAttribute(topPositions, 3));
  topGeom.setAttribute('uv', new THREE.BufferAttribute(topUvs, 2));
  topGeom.setAttribute('color', new THREE.BufferAttribute(topColors, 3));
  topGeom.setIndex(indices);
  topGeom.computeVertexNormals();

  const normAttr = topGeom.getAttribute('normal');
  if (normAttr && normAttr.count > 0 && normAttr.getY(0) < 0) {
    const flipped: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      flipped.push(indices[i], indices[i + 2], indices[i + 1]);
    }
    topGeom.setIndex(flipped);
    topGeom.computeVertexNormals();
  }

  const topMesh = new THREE.Mesh(topGeom, topMat);
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  topMesh.userData = { role: 'topSurface', isParcel: true, defaultMat: topMat };
  group.add(topMesh);

  const cadWire = new THREE.LineSegments(
    new THREE.WireframeGeometry(topGeom),
    new THREE.LineBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.45,
    })
  );
  cadWire.position.y = 0.008;
  cadWire.visible = false;
  cadWire.userData = { role: 'cadWire' };
  group.add(cadWire);

  // Side rim skirt anchoring raised parcel cleanly into the surrounding terrain
  const baseFloorY = Math.min(-0.45, minVy - 0.35);
  const edgeSegmentsPerSide = Math.pow(2, subdivisionLevel);
  const sidePos: number[] = [];
  const sideUv: number[] = [];
  const sideIdx: number[] = [];
  let vCursor = 0;

  for (let i = 0; i < orderedRing.length; i++) {
    const [ax, az] = orderedRing[i];
    const [bx, bz] = orderedRing[(i + 1) % orderedRing.length];
    for (let s = 0; s < edgeSegmentsPerSide; s++) {
      const t0 = s / edgeSegmentsPerSide;
      const t1 = (s + 1) / edgeSegmentsPerSide;
      const x0 = ax + (bx - ax) * t0;
      const z0 = az + (bz - az) * t0;
      const x1 = ax + (bx - ax) * t1;
      const z1 = az + (bz - az) * t1;
      const y0 = heightAt(x0, z0) + liftOffset;
      const y1 = heightAt(x1, z1) + liftOffset;

      sidePos.push(x0, y0, z0, x1, y1, z1, x1, baseFloorY, z1, x0, baseFloorY, z0);
      sideUv.push(t0, 1, t1, 1, t1, 0, t0, 0);
      sideIdx.push(vCursor, vCursor + 2, vCursor + 1, vCursor, vCursor + 3, vCursor + 2);
      vCursor += 4;
    }
  }

  const sideGeom = new THREE.BufferGeometry();
  sideGeom.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
  sideGeom.setAttribute('uv', new THREE.Float32BufferAttribute(sideUv, 2));
  sideGeom.setIndex(sideIdx);
  sideGeom.computeVertexNormals();
  const sideMesh = new THREE.Mesh(sideGeom, sideMat);
  sideMesh.castShadow = true;
  sideMesh.receiveShadow = true;
  group.add(sideMesh);

  return group;
}

/**
 * Triangulated architectural building grounded cleanly on `baseY`
 * with extruded facade walls, roof cap, and parapet trim for both KMZ & OSM buildings.
 */
export function buildExtrudedBuildingFootprint(
  ring: ReadonlyArray<{ x: number; z: number }>,
  baseY: number,
  heightUnits: number,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  isKmzHero: boolean
): THREE.Group {
  const group = new THREE.Group();
  const deduped = dedupeRing([...ring]);
  if (deduped.length < 3) return group;

  const vec2 = deduped.map((p) => new THREE.Vector2(p.x, p.z));
  if (THREE.ShapeUtils.isClockWise(vec2)) {
    vec2.reverse();
  }
  const faces = THREE.ShapeUtils.triangulateShape(vec2, []);
  if (faces.length === 0) return group;

  const floorY = baseY - 0.08;
  const roofY = baseY + Math.max(0.22, heightUnits);

  // 1. Vertical Facade Walls
  const wallPos: number[] = [];
  const wallIdx: number[] = [];
  let cursor = 0;
  for (let i = 0; i < vec2.length; i++) {
    const a = vec2[i];
    const b = vec2[(i + 1) % vec2.length];
    wallPos.push(
      a.x, roofY, a.y,
      b.x, roofY, b.y,
      b.x, floorY, b.y,
      a.x, floorY, a.y
    );
    wallIdx.push(cursor, cursor + 2, cursor + 1, cursor, cursor + 3, cursor + 2);
    cursor += 4;
  }
  const wallGeom = new THREE.BufferGeometry();
  wallGeom.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeom.setIndex(wallIdx);
  wallGeom.computeVertexNormals();

  const wallMesh = new THREE.Mesh(wallGeom, wallMat);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  // 2. Roof Cap
  const roofPos = new Float32Array(vec2.length * 3);
  for (let i = 0; i < vec2.length; i++) {
    roofPos[i * 3] = vec2[i].x;
    roofPos[i * 3 + 1] = roofY;
    roofPos[i * 3 + 2] = vec2[i].y;
  }
  const roofIdx: number[] = [];
  for (const [a, b, c] of faces) roofIdx.push(a, b, c);
  const roofGeom = new THREE.BufferGeometry();
  roofGeom.setAttribute('position', new THREE.BufferAttribute(roofPos, 3));
  roofGeom.setIndex(roofIdx);
  roofGeom.computeVertexNormals();
  const norm = roofGeom.getAttribute('normal');
  if (norm && norm.count > 0 && norm.getY(0) < 0) {
    const flipped: number[] = [];
    for (let i = 0; i < roofIdx.length; i += 3) {
      flipped.push(roofIdx[i], roofIdx[i + 2], roofIdx[i + 1]);
    }
    roofGeom.setIndex(flipped);
    roofGeom.computeVertexNormals();
  }

  const roofMesh = new THREE.Mesh(roofGeom, roofMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  group.add(roofMesh);

  // 3. Crisp architectural roof perimeter trim so buildings read sharply over satellite/map textures
  const edgePts = [...vec2.map((v) => new THREE.Vector3(v.x, roofY + 0.01, v.y))];
  if (edgePts.length > 0) edgePts.push(edgePts[0].clone());
  const rimLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(edgePts),
    new THREE.LineBasicMaterial({
      color: isKmzHero ? 0x0f2942 : 0x64748b,
      transparent: true,
      opacity: isKmzHero ? 0.78 : 0.42,
    })
  );
  group.add(rimLine);

  return group;
}

/**
 * Continuous terrain-hugging ribbon mesh for KMZ roads/rivers & OSM streets/waterways.
 */
export function buildTerrainRibbonMesh(
  points: ReadonlyArray<{ x: number; z: number }>,
  widthUnits: number,
  heightAt: (x: number, z: number) => number,
  yOffset: number,
  material: THREE.Material
): THREE.Mesh | null {
  if (points.length < 2) return null;

  // Subdivide segments so ribbon drapes smoothly over hills without clipping
  const sampled: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 1e-4) continue;
    const steps = Math.max(1, Math.min(8, Math.ceil(segLen / 0.55)));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      sampled.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  sampled.push(points[points.length - 1]);
  if (sampled.length < 2) return null;

  const halfW = widthUnits * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sampled.length; i++) {
    const curr = sampled[i];
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Perpendicular vector in XZ plane
    const nx = -dz;
    const nz = dx;

    const lx = curr.x - nx * halfW;
    const lz = curr.z - nz * halfW;
    const rx = curr.x + nx * halfW;
    const rz = curr.z + nz * halfW;

    const ly = heightAt(lx, lz) + yOffset;
    const ry = heightAt(rx, rz) + yOffset;

    positions.push(lx, ly, lz, rx, ry, rz);

    if (i < sampled.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, material);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Draped water polygon mesh (lakes, ponds, coastal bays, KMZ pools/lagoons)
 */
export function buildDrapedPolygonMesh(
  points: ReadonlyArray<{ x: number; z: number }>,
  heightAt: (x: number, z: number) => number,
  yOffset: number,
  material: THREE.Material
): THREE.Mesh | null {
  const deduped = dedupeRing([...points]);
  if (deduped.length < 3) return null;

  const vec2 = deduped.map((p) => new THREE.Vector2(p.x, p.z));
  if (THREE.ShapeUtils.isClockWise(vec2)) vec2.reverse();
  const faces = THREE.ShapeUtils.triangulateShape(vec2, []);
  if (faces.length === 0) return null;

  const ordered: Array<[number, number]> = vec2.map((v) => [v.x, v.y]);
  const { vertices2D, indices } = subdivideTriangles2D(ordered, faces, ordered.length <= 14 ? 2 : 1);

  const pos = new Float32Array(vertices2D.length * 3);
  for (let i = 0; i < vertices2D.length; i++) {
    const [vx, vz] = vertices2D[i];
    pos[i * 3] = vx;
    pos[i * 3 + 1] = heightAt(vx, vz) + yOffset;
    pos[i * 3 + 2] = vz;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  const norm = geom.getAttribute('normal');
  if (norm && norm.count > 0 && norm.getY(0) < 0) {
    const flipped: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      flipped.push(indices[i], indices[i + 2], indices[i + 1]);
    }
    geom.setIndex(flipped);
    geom.computeVertexNormals();
  }

  const mesh = new THREE.Mesh(geom, material);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Composite 3D Perimeter Fence / Lindero (galvanized posts + dual rails)
 */
export function buildKmzLinderoFence(
  points: ReadonlyArray<{ x: number; z: number }>,
  heightAt: (x: number, z: number) => number
): THREE.Group {
  const group = new THREE.Group();
  if (points.length < 2) return group;

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.65,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.4,
    metalness: 0.5,
  });

  const railUpperPts: THREE.Vector3[] = [];
  const railLowerPts: THREE.Vector3[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const segs = Math.max(1, Math.min(10, Math.ceil(dist / 0.85)));
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      const py = heightAt(px, pz) + 0.02;

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.24, 6), postMat);
      post.position.set(px, py + 0.12, pz);
      post.castShadow = true;
      group.add(post);

      railUpperPts.push(new THREE.Vector3(px, py + 0.21, pz));
      railLowerPts.push(new THREE.Vector3(px, py + 0.11, pz));
    }
  }
  const last = points[points.length - 1];
  const lastY = heightAt(last.x, last.z) + 0.02;
  const endPost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.24, 6), postMat);
  endPost.position.set(last.x, lastY + 0.12, last.z);
  group.add(endPost);
  railUpperPts.push(new THREE.Vector3(last.x, lastY + 0.21, last.z));
  railLowerPts.push(new THREE.Vector3(last.x, lastY + 0.11, last.z));

  if (railUpperPts.length >= 2) {
    const upperCurve = new THREE.CatmullRomCurve3(railUpperPts, false, 'centripetal', 0.05);
    const lowerCurve = new THREE.CatmullRomCurve3(railLowerPts, false, 'centripetal', 0.05);
    group.add(
      new THREE.Mesh(new THREE.TubeGeometry(upperCurve, railUpperPts.length * 2, 0.011, 5, false), railMat),
      new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, railLowerPts.length * 2, 0.009, 5, false), railMat)
    );
  }

  return group;
}

/**
 * 5-part composite surveying boundary monument (Mojón / Hito Catastral)
 */
export function buildSurveyMonument(
  labelIndex: number,
  isSelected: boolean,
  hitTargets: THREE.Object3D[],
  monumentRefs: Map<number, { cap: THREE.Mesh; ring: THREE.Mesh; pole: THREE.Mesh }>,
  monumentScale = 1.0,
  showRing = true
): THREE.Group {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.125, 0.08, 8),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85, metalness: 0.05 })
  );
  plinth.position.y = 0.04;
  plinth.castShadow = true;
  group.add(plinth);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.065, 0.05, 12),
    new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.35, metalness: 0.65 })
  );
  collar.position.y = 0.105;
  group.add(collar);

  const poleMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xf59e0b : 0xf8fafc,
    roughness: 0.38,
    metalness: 0.3,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.38, 10), poleMat);
  pole.position.y = 0.31;
  pole.castShadow = true;
  group.add(pole);

  const capMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xf59e0b : 0x0284c7,
    emissive: isSelected ? 0xd97706 : 0x0369a1,
    emissiveIntensity: isSelected ? 0.45 : 0.18,
    roughness: 0.25,
    metalness: 0.72,
  });
  const cap = new THREE.Mesh(new THREE.OctahedronGeometry(isSelected ? 0.095 : 0.072, 0), capMat);
  cap.position.y = 0.54;
  cap.castShadow = true;
  group.add(cap);

  const ringMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xfbbf24 : 0x38bdf8,
    emissive: isSelected ? 0xf59e0b : 0x0284c7,
    emissiveIntensity: isSelected ? 0.6 : 0.2,
    roughness: 0.3,
    metalness: 0.5,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.013, 8, 24), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.018;
  ring.visible = showRing || isSelected;
  group.add(ring);

  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitProxy.position.y = 0.28;
  hitProxy.userData = { vertexIndex: labelIndex };
  hitTargets.push(hitProxy);
  group.add(hitProxy);

  group.scale.setScalar(monumentScale);
  monumentRefs.set(labelIndex, { cap, ring, pole });
  return group;
}

/**
 * 7-part composite GNSS RTK Rover & Survey Tripod Beacon
 */
export function buildGnssRoverBeacon(isLiveGps: boolean): THREE.Group {
  const group = new THREE.Group();

  const legMat = new THREE.MeshStandardMaterial({
    color: isLiveGps ? 0xd97706 : 0x334155,
    roughness: 0.4,
    metalness: 0.65,
  });

  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.58, 8), legMat);
    leg.position.set(Math.cos(angle) * 0.14, 0.27, Math.sin(angle) * 0.14);
    leg.rotation.z = Math.cos(angle) * 0.38;
    leg.rotation.x = -Math.sin(angle) * 0.38;
    leg.castShadow = true;
    group.add(leg);
  }

  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.05, 14),
    new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.35, metalness: 0.7 })
  );
  plate.position.y = 0.54;
  group.add(plate);

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 })
  );
  mast.position.y = 0.76;
  group.add(mast);

  const dome = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.09, 18),
    new THREE.MeshStandardMaterial({
      color: isLiveGps ? 0x16a34a : 0x0284c7,
      emissive: isLiveGps ? 0x15803d : 0x0369a1,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.45,
    })
  );
  dome.position.y = 0.99;
  dome.castShadow = true;
  group.add(dome);

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.15 })
  );
  cap.position.y = 1.03;
  group.add(cap);

  return group;
}

/**
 * 3-part Utility Pole / Lighting Tower marker for KMZ pole points
 */
export function buildUtilityPoleMarker(): THREE.Group {
  const group = new THREE.Group();
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.036, 0.68, 8),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.6 })
  );
  mast.position.y = 0.34;
  mast.castShadow = true;
  group.add(mast);

  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.025, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 })
  );
  arm.position.set(0.06, 0.66, 0);
  group.add(arm);

  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.45 })
  );
  lamp.position.set(0.14, 0.64, 0);
  group.add(lamp);
  return group;
}

function isNearPolylineXZ(
  px: number,
  pz: number,
  pts: ReadonlyArray<{ x: number; z: number }>,
  threshold: number
): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-5) continue;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lenSq));
    const projX = a.x + t * dx;
    const projZ = a.z + t * dz;
    if (Math.hypot(px - projX, pz - projZ) < threshold) return true;
  }
  return false;
}

/**
 * Biome-accurate InstancedMesh vegetation covering:
 * - KMZ interior parcel & explicit `vegetacion` polygons/points
 * - Real OpenStreetMap `surroundingGreenZones`
 * - Sparse surrounding open biome trees (avoiding buildings, roads, and water)
 */
export function buildBiomeVegetationInstanced(
  model: Kml3dSceneModel,
  includeSurroundingTrees: boolean
): THREE.Group | null {
  const {
    bbox,
    groundExtent,
    biome,
    primaryVertices,
    polygons,
    lines,
    markers,
    surroundingBuildings,
    surroundingRoads,
    surroundingWaters,
    surroundingGreenZones,
    isInsidePrimaryPolygon,
    heightAt,
  } = model;

  const kmzVegPolys = polygons.filter((p) => p.partRole === 'vegetacion');
  const kmzBldgPolys = polygons.filter((p) => p.partRole === 'edificacion');
  const kmzWaterPolys = polygons.filter((p) => p.partRole === 'agua');
  const osmWaterPolys = surroundingWaters.filter((w) => w.kind === 'polygon');

  const isBlockedFeature = (px: number, pz: number): boolean => {
    if (Math.hypot(px - bbox.centerX, pz - bbox.centerZ) < 0.72) return true;
    for (const kp of kmzBldgPolys) {
      if (pointInPolygonXZ(px, pz, kp.uniqueVertices)) return true;
    }
    for (const kw of kmzWaterPolys) {
      if (pointInPolygonXZ(px, pz, kw.uniqueVertices)) return true;
    }
    for (const ln of lines) {
      if (isNearPolylineXZ(px, pz, ln.vertices, 0.35)) return true;
    }
    for (const sb of surroundingBuildings) {
      if (pointInPolygonXZ(px, pz, sb.ring)) return true;
    }
    for (const sr of surroundingRoads) {
      if (isNearPolylineXZ(px, pz, sr.points, sr.widthUnits * 1.15)) return true;
    }
    for (const ow of osmWaterPolys) {
      if (pointInPolygonXZ(px, pz, ow.points)) return true;
    }
    return false;
  };

  const candidates: Array<{ x: number; z: number; scale: number; tint: number }> = [];

  // 1. Explicit KMZ point trees
  for (const m of markers) {
    if (m.partRole === 'vegetacion') {
      candidates.push({ x: m.point.x, z: m.point.z, scale: 1.05, tint: 0.4 });
    }
  }

  // 2. Interior KMZ parcel & vegetation polygons
  if (polygons.length > 0) {
    const stepX = Math.max(0.75, bbox.width / 8);
    const stepZ = Math.max(0.75, bbox.depth / 8);
    let seed = 1;
    for (let gx = bbox.minX + 0.45; gx <= bbox.maxX - 0.45; gx += stepX) {
      for (let gz = bbox.minZ + 0.45; gz <= bbox.maxZ - 0.45; gz += stepZ) {
        seed++;
        const px = gx + Math.sin(seed * 17.3) * 0.5 * stepX * 0.42;
        const pz = gz + Math.cos(seed * 31.7) * 0.5 * stepZ * 0.42;
        const insideParcel = isInsidePrimaryPolygon(px, pz);
        const insideKmzVeg = kmzVegPolys.some((vp) => pointInPolygonXZ(px, pz, vp.uniqueVertices));
        if (!insideParcel && !insideKmzVeg) continue;
        if (isBlockedFeature(px, pz)) continue;

        let nearBoundary = false;
        for (let i = 0; i < primaryVertices.length; i++) {
          const a = primaryVertices[i];
          const b = primaryVertices[(i + 1) % primaryVertices.length];
          if (Math.hypot(px - a.x, pz - a.z) < 0.55) {
            nearBoundary = true;
            break;
          }
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const lenSq = dx * dx + dz * dz;
          if (lenSq > 1e-5) {
            const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lenSq));
            if (Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz)) < 0.4) {
              nearBoundary = true;
              break;
            }
          }
        }
        if (nearBoundary && !insideKmzVeg) continue;

        // Reduce random vegetation density inside urban parcels unless explicitly marked
        if (biome === 'urbano' && !insideKmzVeg && seed % 3 !== 0) continue;

        const s = 0.72 + (Math.sin(seed * 53.1) * 0.5 + 0.5) * 0.46;
        const tint = Math.cos(seed * 11.9) * 0.5 + 0.5;
        candidates.push({ x: px, z: pz, scale: s, tint });
        if (candidates.length >= 28) break;
      }
      if (candidates.length >= 28) break;
    }
  }

  // 3. Surrounding OSM Green Zones & Biome Ambient Trees
  if (includeSurroundingTrees) {
    const envStep = biome === 'urbano' ? 2.4 : biome === 'costero' ? 2.0 : 1.7;
    let seed = 101;
    const maxTotal = 95;
    for (let gx = groundExtent.minX + 0.7; gx <= groundExtent.maxX - 0.7; gx += envStep) {
      for (let gz = groundExtent.minZ + 0.7; gz <= groundExtent.maxZ - 0.7; gz += envStep) {
        if (candidates.length >= maxTotal) break;
        seed++;
        const px = gx + Math.sin(seed * 23.7) * 0.55;
        const pz = gz + Math.cos(seed * 41.3) * 0.55;
        if (isInsidePrimaryPolygon(px, pz)) continue;

        const inOsmGreen = surroundingGreenZones.some((gzZone) =>
          pointInPolygonXZ(px, pz, gzZone.ring)
        );
        const hash = Math.abs(Math.sin(seed * 13.37));
        if (!inOsmGreen) {
          if (biome === 'urbano' && hash < 0.78) continue;
          if (biome === 'costero' && hash < 0.52) continue;
          if (biome === 'rural' && hash < 0.42) continue;
          if (biome === 'montana' && hash < 0.25) continue;
        }
        if (isBlockedFeature(px, pz)) continue;

        const s = 0.68 + (Math.sin(seed * 61.9) * 0.5 + 0.5) * 0.52;
        const tint = Math.cos(seed * 19.1) * 0.5 + 0.5;
        candidates.push({ x: px, z: pz, scale: s, tint });
      }
      if (candidates.length >= maxTotal) break;
    }
  }

  if (candidates.length === 0) return null;

  const vegGroup = new THREE.Group();
  const count = candidates.length;

  const isMountain = biome === 'montana';
  const isCoastal = biome === 'costero';
  // Scale down trees cleanly on large geographic spans so they read as crisp trees, never oversized balls
  const sizeScale = Math.max(0.55, Math.min(1.0, 260 / Math.max(120, model.stats.spanMeters)));

  const trunkGeom = isCoastal
    ? new THREE.CylinderGeometry(0.011, 0.021, 0.32, 6)
    : new THREE.CylinderGeometry(0.014, 0.024, 0.19, 6);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: isCoastal ? 0x6b5344 : 0x4e3b2c,
    roughness: 0.9,
    metalness: 0.04,
  });
  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, count);
  trunkInst.castShadow = true;

  const lowerCrownGeom = isMountain
    ? new THREE.ConeGeometry(0.105, 0.24, 6)
    : isCoastal
    ? new THREE.ConeGeometry(0.15, 0.075, 5)
    : new THREE.DodecahedronGeometry(0.095, 0);
  const upperCrownGeom = isMountain
    ? new THREE.ConeGeometry(0.075, 0.18, 6)
    : isCoastal
    ? new THREE.ConeGeometry(0.11, 0.065, 5)
    : new THREE.DodecahedronGeometry(0.07, 0);

  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
    flatShading: true,
  });
  const lowerCrownInst = new THREE.InstancedMesh(lowerCrownGeom, crownMat, count);
  lowerCrownInst.castShadow = true;
  lowerCrownInst.receiveShadow = true;

  const upperCrownInst = new THREE.InstancedMesh(upperCrownGeom, crownMat, count);
  upperCrownInst.castShadow = true;
  upperCrownInst.receiveShadow = true;

  const palette = isMountain
    ? [new THREE.Color(0x1e4d2b), new THREE.Color(0x285e34), new THREE.Color(0x194024)]
    : isCoastal
    ? [new THREE.Color(0x3f8f47), new THREE.Color(0x52a354), new THREE.Color(0x2e7d32)]
    : [
        new THREE.Color(0x27592c),
        new THREE.Color(0x366e35),
        new THREE.Color(0x478542),
        new THREE.Color(0x2e6437),
      ];

  const dummy = new THREE.Object3D();
  candidates.forEach((item, idx) => {
    const gy = heightAt(item.x, item.z) + (isInsidePrimaryPolygon(item.x, item.z) ? 0.085 : 0);
    const s = item.scale * sizeScale;

    const trunkH = isCoastal ? 0.15 : 0.09;
    dummy.position.set(item.x, gy + trunkH * s, item.z);
    dummy.scale.set(s, s, s);
    dummy.rotation.set(
      isCoastal ? (item.tint - 0.5) * 0.16 : 0,
      item.tint * Math.PI * 2,
      isCoastal ? (0.5 - item.tint) * 0.16 : 0
    );
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    const lowerY = isCoastal ? 0.31 : isMountain ? 0.24 : 0.21;
    dummy.position.set(item.x, gy + lowerY * s, item.z);
    dummy.scale.set(s, s * (isCoastal ? 0.9 : 1.0), s);
    dummy.rotation.set(isCoastal ? Math.PI : 0, item.tint * Math.PI * 2, 0);
    dummy.updateMatrix();
    lowerCrownInst.setMatrixAt(idx, dummy.matrix);
    lowerCrownInst.setColorAt(idx, palette[idx % palette.length]);

    const upperY = isCoastal ? 0.34 : isMountain ? 0.36 : 0.265;
    const offX = isCoastal || isMountain ? 0 : Math.cos(item.tint * 6.28) * 0.03 * s;
    const offZ = isCoastal || isMountain ? 0 : Math.sin(item.tint * 6.28) * 0.03 * s;
    dummy.position.set(item.x + offX, gy + upperY * s, item.z + offZ);
    dummy.scale.set(s, s, s);
    dummy.rotation.set(0, item.tint * Math.PI * 2 + 0.6, 0);
    dummy.updateMatrix();
    upperCrownInst.setMatrixAt(idx, dummy.matrix);
    upperCrownInst.setColorAt(idx, palette[(idx + 1) % palette.length]);
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  lowerCrownInst.instanceMatrix.needsUpdate = true;
  upperCrownInst.instanceMatrix.needsUpdate = true;
  if (lowerCrownInst.instanceColor) lowerCrownInst.instanceColor.needsUpdate = true;
  if (upperCrownInst.instanceColor) upperCrownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  lowerCrownInst.computeBoundingSphere();
  upperCrownInst.computeBoundingSphere();

  vegGroup.add(trunkInst, lowerCrownInst, upperCrownInst);
  return vegGroup;
}
