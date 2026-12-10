import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Eye,
  Grid3X3,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Mountain,
  RotateCcw,
  Trees,
} from 'lucide-react';
import type { AreaUnit, GeoPoint, KmzFeature } from '../types/geodesy';
import { formatArea, formatPerimeter } from '../utils/geodesy';
import {
  buildKml3dSceneModel,
  type Kml3dSceneModel,
  type ScenePoint3D,
} from '../utils/kml3dGeometry';

type CameraPreset = 'iso' | 'top' | 'profile';
type DioramaVisualStyle = 'realista' | 'hipsometrico' | 'cad';

// Module-level pre-allocated scratch math helpers (zero GC inside rAF)
const _projVec = new THREE.Vector3();
const _tweenCamTargetPos = new THREE.Vector3();
const _tweenOrbitTarget = new THREE.Vector3();
const _camOffsetVec = new THREE.Vector3();

interface Kmz3dDioramaViewerProps {
  parcelCode: string;
  fileName: string;
  features: KmzFeature[];
  centroid: GeoPoint;
  totalAreaM2: number;
  totalPerimeterM: number;
  areaUnit: AreaUnit;
  selectedVertexIdx: number;
  onSelectVertex: (idx: number) => void;
  liveGpsPoint?: GeoPoint | null;
  onCaptureLiveGps?: () => void;
  isCapturingGps?: boolean;
  onExportCsvVertices?: () => void;
  compact?: boolean;
  onDropFile?: (file: File) => void;
}

interface WebGlCapability {
  supported: boolean;
  isSoftwareGl: boolean;
}

function probeWebGlCapability(): WebGlCapability {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    }) as WebGL2RenderingContext | null;
    if (!gl) {
      return { supported: false, isSoftwareGl: false };
    }
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|WARP|Mesa OffScreen/i.test(rendererStr);
    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

function createTerrainAlbedoTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#2E5E2E');
    grad.addColorStop(0.5, '#3A7238');
    grad.addColorStop(1, '#29542A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle organic turf variation & topographic isoline grain
    for (let i = 0; i < 1600; i++) {
      const px = ((Math.sin(i * 19.31) * 43758.5453) % 1 + 1) % 1;
      const py = ((Math.sin(i * 73.17) * 29431.117) % 1 + 1) % 1;
      const r = 4 + (i % 14);
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(134, 239, 172, 0.055)'
          : i % 2 === 0
          ? 'rgba(20, 83, 45, 0.08)'
          : 'rgba(187, 247, 208, 0.04)';
      ctx.beginPath();
      ctx.arc(px * size, py * size, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle survey blueprint micro-grid lines
    ctx.strokeStyle = 'rgba(226, 244, 255, 0.09)';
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
  tex.repeat.set(2.5, 2.5);
  return tex;
}

function createStrataSideTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Top-to-bottom geological soil cross-section bands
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

function createDioramaContactShadowTexture(): THREE.CanvasTexture {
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
 * Recursive midpoint triangle subdivision so the exact KML outer ring maps cleanly
 * to a dense, smooth displaced topographic terrain surface with zero boundary overhang.
 */
function subdivideTriangles2D(
  contour: Array<[number, number]>,
  faces: number[][],
  iterations: number
): { vertices2D: Array<[number, number]>; indices: number[] } {
  let pts: Array<[number, number]> = contour.map(([x, z]) => [x, z]);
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
  for (const [a, b, c] of tris) {
    indices.push(a, b, c);
  }
  return { vertices2D: pts, indices };
}

function buildTopographicPolygonSlab(
  ring: ScenePoint3D[],
  heightAt: (x: number, z: number) => number,
  bboxWidth: number,
  bboxDepth: number,
  topMat: THREE.Material,
  sideMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  if (ring.length < 3) return group;

  const dedupedRing: ScenePoint3D[] = [];
  for (const pt of ring) {
    const prev = dedupedRing[dedupedRing.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 1e-4) {
      dedupedRing.push(pt);
    }
  }
  if (dedupedRing.length > 2) {
    const first = dedupedRing[0];
    const last = dedupedRing[dedupedRing.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) <= 1e-4) {
      dedupedRing.pop();
    }
  }
  if (dedupedRing.length < 3) return group;

  const vec2Contour = dedupedRing.map((p) => new THREE.Vector2(p.x, p.z));
  if (THREE.ShapeUtils.isClockWise(vec2Contour)) {
    vec2Contour.reverse();
  }
  const orderedRing: Array<[number, number]> = vec2Contour.map((v) => [v.x, v.y]);
  const rawFaces = THREE.ShapeUtils.triangulateShape(vec2Contour, []);
  if (rawFaces.length === 0) return group;

  // Subdivide dynamically so large or simple 4-corner parcels still get rich interior relief
  const subdivisionLevel = orderedRing.length <= 12 ? 3 : orderedRing.length <= 30 ? 2 : 1;
  const { vertices2D, indices } = subdivideTriangles2D(orderedRing, rawFaces, subdivisionLevel);

  // 1. Displaced Top Surface Geometry + Hypsometric Vertex Colors
  const topPositions = new Float32Array(vertices2D.length * 3);
  const topUvs = new Float32Array(vertices2D.length * 2);
  const topColors = new Float32Array(vertices2D.length * 3);
  const spanW = Math.max(1, bboxWidth);
  const spanD = Math.max(1, bboxDepth);

  let minVy = Infinity;
  let maxVy = -Infinity;
  const vySamples = new Float32Array(vertices2D.length);
  for (let i = 0; i < vertices2D.length; i++) {
    const [vx, vz] = vertices2D[i];
    const vy = heightAt(vx, vz);
    vySamples[i] = vy;
    if (vy < minVy) minVy = vy;
    if (vy > maxVy) maxVy = vy;
  }
  const vySpan = Math.max(0.01, maxVy - minVy);
  const cLow = new THREE.Color('#0284C7');
  const cMid = new THREE.Color('#10B981');
  const cHigh = new THREE.Color('#F59E0B');
  const cPeak = new THREE.Color('#EF4444');
  const cTmp = new THREE.Color();

  for (let i = 0; i < vertices2D.length; i++) {
    const [vx, vz] = vertices2D[i];
    const vy = vySamples[i];
    topPositions[i * 3] = vx;
    topPositions[i * 3 + 1] = vy;
    topPositions[i * 3 + 2] = vz;
    topUvs[i * 2] = (vx + spanW * 0.5) / spanW;
    topUvs[i * 2 + 1] = (vz + spanD * 0.5) / spanD;

    const t = Math.max(0, Math.min(1, (vy - minVy) / vySpan));
    if (t < 0.38) {
      cTmp.copy(cLow).lerp(cMid, t / 0.38);
    } else if (t < 0.75) {
      cTmp.copy(cMid).lerp(cHigh, (t - 0.38) / 0.37);
    } else {
      cTmp.copy(cHigh).lerp(cPeak, (t - 0.75) / 0.25);
    }
    topColors[i * 3] = cTmp.r;
    topColors[i * 3 + 1] = cTmp.g;
    topColors[i * 3 + 2] = cTmp.b;
  }

  const topGeom = new THREE.BufferGeometry();
  topGeom.setAttribute('position', new THREE.BufferAttribute(topPositions, 3));
  topGeom.setAttribute('uv', new THREE.BufferAttribute(topUvs, 2));
  topGeom.setAttribute('color', new THREE.BufferAttribute(topColors, 3));
  topGeom.setIndex(indices);
  topGeom.computeVertexNormals();

  // Fix winding if downward normal occurred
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
  topMesh.userData = { role: 'topSurface', defaultMat: topMat };
  group.add(topMesh);

  // Subtle CAD topographic wireframe overlay (toggled in Plano CAD style)
  const cadWire = new THREE.LineSegments(
    new THREE.WireframeGeometry(topGeom),
    new THREE.LineBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.42,
    })
  );
  cadWire.position.y = 0.008;
  cadWire.visible = false;
  cadWire.userData = { role: 'cadWire' };
  group.add(cadWire);

  // 2. Geological Stratified Side Skirt Walls (subdivided edges so top edge hugs heightAt exactly)
  const baseFloorY = -0.45;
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
      const y0 = heightAt(x0, z0);
      const y1 = heightAt(x1, z1);

      sidePos.push(
        x0, y0, z0,
        x1, y1, z1,
        x1, baseFloorY, z1,
        x0, baseFloorY, z0
      );
      sideUv.push(
        t0, 1,
        t1, 1,
        t1, 0,
        t0, 0
      );
      sideIdx.push(
        vCursor, vCursor + 2, vCursor + 1,
        vCursor, vCursor + 3, vCursor + 2
      );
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

  // 3. Bottom Flat Cap (closing the geological slab cleanly from underneath)
  const botPositions = new Float32Array(vertices2D.length * 3);
  for (let i = 0; i < vertices2D.length; i++) {
    botPositions[i * 3] = vertices2D[i][0];
    botPositions[i * 3 + 1] = baseFloorY;
    botPositions[i * 3 + 2] = vertices2D[i][1];
  }
  const botGeom = new THREE.BufferGeometry();
  botGeom.setAttribute('position', new THREE.BufferAttribute(botPositions, 3));
  botGeom.setIndex([...indices].reverse());
  botGeom.computeVertexNormals();
  const botMesh = new THREE.Mesh(botGeom, sideMat);
  group.add(botMesh);

  return group;
}

/**
 * 5-part composite procedural surveying boundary monument (Mojón / Hito Catastral)
 */
function buildSurveyMonument(
  labelIndex: number,
  isSelected: boolean,
  hitTargets: THREE.Object3D[],
  monumentRefs: Map<number, { cap: THREE.Mesh; ring: THREE.Mesh; pole: THREE.Mesh }>
): THREE.Group {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 0.09, 8),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85, metalness: 0.05 })
  );
  plinth.position.y = 0.045;
  plinth.castShadow = true;
  group.add(plinth);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.075, 0.06, 12),
    new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.35, metalness: 0.65 })
  );
  collar.position.y = 0.12;
  group.add(collar);

  const poleMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xf59e0b : 0xf8fafc,
    roughness: 0.38,
    metalness: 0.3,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 10), poleMat);
  pole.position.y = 0.35;
  pole.castShadow = true;
  group.add(pole);

  const capMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xf59e0b : 0x0284c7,
    emissive: isSelected ? 0xd97706 : 0x0369a1,
    emissiveIntensity: isSelected ? 0.45 : 0.18,
    roughness: 0.25,
    metalness: 0.72,
  });
  const cap = new THREE.Mesh(new THREE.OctahedronGeometry(isSelected ? 0.105 : 0.08, 0), capMat);
  cap.position.y = 0.6;
  cap.castShadow = true;
  group.add(cap);

  const ringMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xfbbf24 : 0x38bdf8,
    emissive: isSelected ? 0xf59e0b : 0x0284c7,
    emissiveIntensity: isSelected ? 0.6 : 0.2,
    roughness: 0.3,
    metalness: 0.5,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.015, 8, 24), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.02;
  group.add(ring);

  // Invisible generous hit proxy for effortless clicking (Fitts's law)
  const hitProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 10, 10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitProxy.position.y = 0.32;
  hitProxy.userData = { vertexIndex: labelIndex };
  hitTargets.push(hitProxy);
  group.add(hitProxy);

  monumentRefs.set(labelIndex, { cap, ring, pole });
  return group;
}

/**
 * 7-part composite GNSS RTK Rover & Survey Tripod Beacon
 */
function buildGnssRoverBeacon(isLiveGps: boolean): THREE.Group {
  const group = new THREE.Group();

  const legMat = new THREE.MeshStandardMaterial({
    color: isLiveGps ? 0xd97706 : 0x334155,
    roughness: 0.4,
    metalness: 0.65,
  });

  // 3 Tripod legs splayed to ground
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.58, 8), legMat);
    leg.position.set(Math.cos(angle) * 0.14, 0.27, Math.sin(angle) * 0.14);
    leg.rotation.z = Math.cos(angle) * 0.38;
    leg.rotation.x = -Math.sin(angle) * 0.38;
    leg.castShadow = true;
    group.add(leg);
  }

  // Leveling tribrach plate
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.05, 14),
    new THREE.MeshStandardMaterial({ color: 0x0f2942, roughness: 0.35, metalness: 0.7 })
  );
  plate.position.y = 0.54;
  group.add(plate);

  // Carbon mast
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.5 })
  );
  mast.position.y = 0.76;
  group.add(mast);

  // GNSS receiver dome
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

  // White GNSS antenna top cap
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.15 })
  );
  cap.position.y = 1.03;
  group.add(cap);

  return group;
}

/**
 * Deterministic InstancedMesh forest/vegetation strictly inside parcel interior
 * keeping clear of perimeter linderos and boundary monuments.
 */
function buildInstancedParcelVegetation(
  model: Kml3dSceneModel
): THREE.Group | null {
  const { bbox, primaryVertices, isInsidePrimaryPolygon, heightAt } = model;
  const candidateCoords: Array<{ x: number; z: number; scale: number; tint: number }> = [];

  const stepX = Math.max(0.72, bbox.width / 8.5);
  const stepZ = Math.max(0.72, bbox.depth / 8.5);
  let seed = 1;

  for (let gx = bbox.minX + 0.45; gx <= bbox.maxX - 0.45; gx += stepX) {
    for (let gz = bbox.minZ + 0.45; gz <= bbox.maxZ - 0.45; gz += stepZ) {
      seed++;
      const jx = (Math.sin(seed * 17.3) * 0.5) * stepX * 0.45;
      const jz = (Math.cos(seed * 31.7) * 0.5) * stepZ * 0.45;
      const px = gx + jx;
      const pz = gz + jz;

      if (!isInsidePrimaryPolygon(px, pz)) continue;

      // Avoid proximity to boundary vertices and centroid beacon
      const distCenter = Math.hypot(px - bbox.centerX, pz - bbox.centerZ);
      if (distCenter < 0.72) continue;

      let nearBoundary = false;
      for (let i = 0; i < primaryVertices.length; i++) {
        const a = primaryVertices[i];
        const b = primaryVertices[(i + 1) % primaryVertices.length];
        if (Math.hypot(px - a.x, pz - a.z) < 0.58) {
          nearBoundary = true;
          break;
        }
        // Segment distance check
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lenSq = dx * dx + dz * dz;
        if (lenSq > 1e-5) {
          const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lenSq));
          const projX = a.x + t * dx;
          const projZ = a.z + t * dz;
          if (Math.hypot(px - projX, pz - projZ) < 0.44) {
            nearBoundary = true;
            break;
          }
        }
      }
      if (nearBoundary) continue;

      const s = 0.72 + ((Math.sin(seed * 53.1) * 0.5 + 0.5) * 0.48);
      const tint = (Math.cos(seed * 11.9) * 0.5 + 0.5);
      candidateCoords.push({ x: px, z: pz, scale: s, tint });
      if (candidateCoords.length >= 34) break;
    }
    if (candidateCoords.length >= 34) break;
  }

  if (candidateCoords.length === 0) return null;

  const vegGroup = new THREE.Group();
  const count = candidateCoords.length;

  const trunkGeom = new THREE.CylinderGeometry(0.032, 0.048, 0.28, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4e3b2c, roughness: 0.9, metalness: 0.05 });
  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, count);
  trunkInst.castShadow = true;

  const crownGeom = new THREE.DodecahedronGeometry(0.22, 1);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.02 });
  const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, count);
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const palette = [
    new THREE.Color(0x27592c),
    new THREE.Color(0x366e35),
    new THREE.Color(0x478542),
    new THREE.Color(0x2e6437),
  ];

  candidateCoords.forEach((item, idx) => {
    const gy = heightAt(item.x, item.z);

    dummy.position.set(item.x, gy + 0.12 * item.scale, item.z);
    dummy.scale.set(item.scale, item.scale, item.scale);
    dummy.rotation.y = item.tint * Math.PI * 2;
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(item.x, gy + 0.34 * item.scale, item.z);
    dummy.scale.set(item.scale, item.scale * 1.12, item.scale);
    dummy.rotation.y = item.tint * Math.PI * 2;
    dummy.updateMatrix();
    crownInst.setMatrixAt(idx, dummy.matrix);
    crownInst.setColorAt(idx, palette[idx % palette.length]);
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();

  vegGroup.add(trunkInst, crownInst);
  return vegGroup;
}

export const Kmz3dDioramaViewer: React.FC<Kmz3dDioramaViewerProps> = ({
  parcelCode,
  fileName,
  features,
  centroid,
  totalAreaM2,
  totalPerimeterM,
  areaUnit,
  selectedVertexIdx,
  onSelectVertex,
  liveGpsPoint,
  onCaptureLiveGps,
  isCapturingGps = false,
  onExportCsvVertices,
  compact = false,
  onDropFile,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const selectedVertexRef = useRef<number>(selectedVertexIdx);
  const onSelectVertexRef = useRef(onSelectVertex);
  onSelectVertexRef.current = onSelectVertex;

  const [showWireframeBox, setShowWireframeBox] = useState(true);
  const [showVegetation, setShowVegetation] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [visualStyle, setVisualStyle] = useState<DioramaVisualStyle>('realista');
  const [verticalGain, setVerticalGain] = useState<number>(1.0);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [hoveredVertexIdx, setHoveredVertexIdx] = useState<number | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // Screen-space projected label coordinates for selected vertex & GNSS beacon
  const activeTagRef = useRef<HTMLDivElement>(null);
  const gpsTagRef = useRef<HTMLDivElement>(null);

  const sceneModel = useMemo(
    () => buildKml3dSceneModel(features, centroid, liveGpsPoint),
    [features, centroid, liveGpsPoint]
  );

  // Keep refs to Three.js scene controllers without recreating WebGLRenderer
  const controllerRef = useRef<{
    requestRender: () => void;
    applyPreset: (preset: CameraPreset) => void;
    focusVertex: (vIdx: number) => void;
    setBoxVisible: (visible: boolean) => void;
    setVegVisible: (visible: boolean) => void;
    setVisualStyle: (style: DioramaVisualStyle) => void;
    setVerticalGain: (gain: number) => void;
    updateSelectedVisuals: (vIdx: number) => void;
  } | null>(null);

  useEffect(() => {
    selectedVertexRef.current = selectedVertexIdx;
    controllerRef.current?.updateSelectedVisuals(selectedVertexIdx);
    controllerRef.current?.requestRender();
  }, [selectedVertexIdx]);

  useEffect(() => {
    controllerRef.current?.setBoxVisible(showWireframeBox);
    controllerRef.current?.requestRender();
  }, [showWireframeBox]);

  useEffect(() => {
    controllerRef.current?.setVegVisible(showVegetation);
    controllerRef.current?.requestRender();
  }, [showVegetation]);

  useEffect(() => {
    controllerRef.current?.setVisualStyle(visualStyle);
    controllerRef.current?.requestRender();
  }, [visualStyle]);

  useEffect(() => {
    controllerRef.current?.setVerticalGain(verticalGain);
    controllerRef.current?.requestRender();
  }, [verticalGain]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const cap = probeWebGlCapability();
    if (!cap.supported) {
      setWebglUnavailable(true);
      return;
    }

    const { isSoftwareGl } = cap;
    const width = Math.max(280, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    setWebglUnavailable(false);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.outline = 'none';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = 0xeef4fa;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.036);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.68;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 140);
    const spanRadius = Math.max(sceneModel.bbox.width, sceneModel.bbox.depth, 4.5);
    const isoDist = spanRadius * 1.52;
    const targetVec = new THREE.Vector3(
      sceneModel.bbox.centerX,
      0.38,
      sceneModel.bbox.centerZ
    );
    camera.position.set(
      targetVec.x + isoDist * 0.72,
      isoDist * 0.68,
      targetVec.z + isoDist * 0.74
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(targetVec);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.2;
    controls.maxDistance = 26;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minPolarAngle = 0.08;
    controls.update();

    // Three-point Surveying Studio Lighting
    const hemi = new THREE.HemisphereLight(0xdceeff, 0x64748b, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.05);
    keyLight.position.set(10, 15, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    const shadowHalf = Math.max(6.5, spanRadius * 0.85);
    keyLight.shadow.camera.left = -shadowHalf;
    keyLight.shadow.camera.right = shadowHalf;
    keyLight.shadow.camera.top = shadowHalf;
    keyLight.shadow.camera.bottom = -shadowHalf;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.45);
    rimLight.position.set(-9, 6, -8);
    scene.add(rimLight);

    // Subtle Blueprint Ground Plane & Ghost Neighboring Cadastral Parcels
    const groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshStandardMaterial({
        color: 0xe6eef6,
        roughness: 0.96,
        metalness: 0.0,
      })
    );
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.y = -0.46;
    groundPlane.receiveShadow = true;
    scene.add(groundPlane);

    const gridHelper = new THREE.GridHelper(36, 36, 0xcbd5e1, 0xdbe6f1);
    gridHelper.position.y = -0.455;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.45;
    });
    scene.add(gridHelper);

    // Neighboring ghost parcels fading into horizon fog (mirrors reference surrounding fields in cool slate)
    const neighborGroup = new THREE.Group();
    const neighborEdgeMat = new THREE.LineBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.34,
    });
    const neighborFillMat = new THREE.MeshBasicMaterial({
      color: 0xdbe5f0,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    });

    sceneModel.neighborParcels.forEach((nbr) => {
      const planeGeom = new THREE.PlaneGeometry(nbr.w, nbr.d);
      const plane = new THREE.Mesh(planeGeom, neighborFillMat);
      plane.rotation.x = -Math.PI / 2;
      plane.rotation.z = nbr.rotY;
      plane.position.set(nbr.x, -0.445, nbr.z);
      neighborGroup.add(plane);

      const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(nbr.w, 0.01, nbr.d));
      const wire = new THREE.LineSegments(edges, neighborEdgeMat);
      wire.position.set(nbr.x, -0.44, nbr.z);
      wire.rotation.y = nbr.rotY;
      neighborGroup.add(wire);
    });
    scene.add(neighborGroup);

    // Procedural Terrain, Strata & Contact Shadow Textures
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    const terrainTex = createTerrainAlbedoTexture();
    terrainTex.anisotropy = maxAniso;
    const strataTex = createStrataSideTexture();
    strataTex.anisotropy = maxAniso;
    const contactShadowTex = createDioramaContactShadowTexture();

    const topMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      roughness: 0.84,
      metalness: 0.03,
    });
    const hypsoMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.08,
    });
    const cadSurfaceMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.85,
      metalness: 0.04,
      transparent: true,
      opacity: 0.52,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      map: strataTex,
      roughness: 0.9,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });

    // Build Main Terrain Island(s)
    const dioramaGroup = new THREE.Group();
    if (sceneModel.polygons.length > 0) {
      sceneModel.polygons.forEach((poly, pIdx) => {
        const slab = buildTopographicPolygonSlab(
          poly.uniqueVertices,
          sceneModel.heightAt,
          sceneModel.bbox.width,
          sceneModel.bbox.depth,
          pIdx === 0
            ? topMat
            : new THREE.MeshStandardMaterial({
                color: 0x3b7a57,
                roughness: 0.8,
                metalness: 0.04,
                transparent: true,
                opacity: 0.88,
              }),
          sideMat
        );
        dioramaGroup.add(slab);
      });
    } else {
      // Fallback sculpted corridor island when KML only has LineStrings or Points
      const { minX, maxX, minZ, maxZ } = sceneModel.bbox;
      const pad = 0.65;
      const rectRing: ScenePoint3D[] = [
        { x: minX - pad, z: minZ - pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 0, isClosingDuplicate: false },
        { x: maxX + pad, z: minZ - pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 1, isClosingDuplicate: false },
        { x: maxX + pad, z: maxZ + pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 2, isClosingDuplicate: false },
        { x: minX - pad, z: maxZ + pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 3, isClosingDuplicate: false },
      ];
      const slab = buildTopographicPolygonSlab(
        rectRing,
        sceneModel.heightAt,
        sceneModel.bbox.width + pad * 2,
        sceneModel.bbox.depth + pad * 2,
        topMat,
        sideMat
      );
      dioramaGroup.add(slab);
    }
    scene.add(dioramaGroup);

    // Draw Crisp Elevated KML Boundary Perimeter Lines & Polylines
    sceneModel.polygons.forEach((poly, pIdx) => {
      const pts: THREE.Vector3[] = [];
      poly.uniqueVertices.forEach((v, idx) => {
        const next = poly.uniqueVertices[(idx + 1) % poly.uniqueVertices.length];
        for (let s = 0; s < 6; s++) {
          const t = s / 6;
          const x = v.x + (next.x - v.x) * t;
          const z = v.z + (next.z - v.z) * t;
          pts.push(new THREE.Vector3(x, sceneModel.heightAt(x, z) + 0.035, z));
        }
      });
      if (pts.length > 0) pts.push(pts[0].clone());
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.05);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(24, pts.length * 2), pIdx === 0 ? 0.028 : 0.02, 6, true),
        new THREE.MeshStandardMaterial({
          color: pIdx === 0 ? 0x38bdf8 : 0x0284c7,
          emissive: 0x0284c7,
          emissiveIntensity: 0.35,
          roughness: 0.3,
          metalness: 0.3,
        })
      );
      scene.add(tube);
    });

    sceneModel.lines.forEach((line) => {
      if (line.vertices.length < 2) return;
      const pts = line.vertices.map((v) => new THREE.Vector3(v.x, v.y + 0.06, v.z));
      const curve = new THREE.CatmullRomCurve3(pts, false);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(16, pts.length * 4), 0.038, 8, false),
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xd97706,
          emissiveIntensity: 0.35,
          roughness: 0.25,
          metalness: 0.4,
        })
      );
      scene.add(tube);
    });

    // Crisp 3D Surveying Wireframe Bounding Cage (inspired by the bright hero wireframe box in the reference)
    const cageGroup = new THREE.Group();
    const { minX, maxX, minZ, maxZ, minY, maxY } = sceneModel.bbox;
    const cageW = maxX - minX + 0.24;
    const cageD = maxZ - minZ + 0.24;
    const cageH = Math.max(1.25, maxY - minY + 0.25);
    const cageCenterY = minY + cageH * 0.5;
    const boxGeom = new THREE.BoxGeometry(cageW, cageH, cageD);
    const boxEdges = new THREE.EdgesGeometry(boxGeom);
    const wireframeMesh = new THREE.LineSegments(
      boxEdges,
      new THREE.LineBasicMaterial({
        color: 0x0284c7,
        transparent: true,
        opacity: 0.85,
      })
    );
    wireframeMesh.position.set(sceneModel.bbox.centerX, cageCenterY, sceneModel.bbox.centerZ);
    cageGroup.add(wireframeMesh);

    // Accent amber top-rim perimeter on the bounding cage for technical contrast
    const topRectPts = [
      new THREE.Vector3(minX - 0.12, minY + cageH, minZ - 0.12),
      new THREE.Vector3(maxX + 0.12, minY + cageH, minZ - 0.12),
      new THREE.Vector3(maxX + 0.12, minY + cageH, maxZ + 0.12),
      new THREE.Vector3(minX - 0.12, minY + cageH, maxZ + 0.12),
      new THREE.Vector3(minX - 0.12, minY + cageH, minZ - 0.12),
    ];
    const topRim = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(topRectPts),
      new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.9 })
    );
    cageGroup.add(topRim);
    cageGroup.visible = showWireframeBox;
    scene.add(cageGroup);

    // Procedural Interior Vegetation
    const vegGroup =
      sceneModel.polygons.length > 0 ? buildInstancedParcelVegetation(sceneModel) : null;
    if (vegGroup) {
      vegGroup.visible = showVegetation;
      scene.add(vegGroup);
    }

    // Survey Monuments (V1..Vn) + Interactive Hit Targets
    const hitTargets: THREE.Object3D[] = [];
    const monumentRefs = new Map<
      number,
      { cap: THREE.Mesh; ring: THREE.Mesh; pole: THREE.Mesh }
    >();

    sceneModel.primaryVertices.forEach((v) => {
      const isSelected = v.vertexIndex === selectedVertexRef.current;
      const mon = buildSurveyMonument(v.vertexIndex, isSelected, hitTargets, monumentRefs);
      mon.position.set(v.x, v.y, v.z);
      scene.add(mon);
    });

    // Standalone Point markers (e.g., Punto Control GNSS PG-01)
    sceneModel.markers.forEach((m) => {
      const markerBeacon = buildGnssRoverBeacon(false);
      markerBeacon.scale.setScalar(0.82);
      markerBeacon.position.set(m.point.x, m.point.y, m.point.z);
      scene.add(markerBeacon);
    });

    // Centroid or Live GPS GNSS Rover Beacon
    const roverPos = sceneModel.liveGpsScenePoint ?? {
      x: sceneModel.bbox.centerX,
      z: sceneModel.bbox.centerZ,
      y: sceneModel.heightAt(sceneModel.bbox.centerX, sceneModel.bbox.centerZ),
    };
    const centralBeacon = buildGnssRoverBeacon(Boolean(sceneModel.liveGpsScenePoint));
    centralBeacon.position.set(roverPos.x, roverPos.y, roverPos.z);
    scene.add(centralBeacon);

    // Ground contact shadow beneath GNSS Rover Beacon
    const roverShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.65, 0.65),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    roverShadow.rotation.x = -Math.PI / 2;
    roverShadow.position.set(roverPos.x, roverPos.y + 0.015, roverPos.z);
    scene.add(roverShadow);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Damped Camera & Terrain Vertical Gain State
    let tweenActive = false;
    let targetVerticalGain = verticalGain;
    let currentVerticalGain = verticalGain;
    let activeStyle: DioramaVisualStyle = visualStyle;

    const applyVisualStyle = (style: DioramaVisualStyle) => {
      activeStyle = style;
      dioramaGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.userData?.role === 'topSurface') {
          if (style === 'hipsometrico') obj.material = hypsoMat;
          else if (style === 'cad') obj.material = cadSurfaceMat;
          else obj.material = (obj.userData.defaultMat as THREE.Material) || topMat;
        } else if (obj instanceof THREE.LineSegments && obj.userData?.role === 'cadWire') {
          obj.visible = style === 'cad';
        }
      });
      if (vegGroup) {
        vegGroup.visible = showVegetation && style !== 'cad';
      }
    };
    applyVisualStyle(activeStyle);

    const applyPreset = (preset: CameraPreset) => {
      const cx = sceneModel.bbox.centerX;
      const cz = sceneModel.bbox.centerZ;
      const r = Math.max(sceneModel.bbox.width, sceneModel.bbox.depth, 4.5);
      _tweenOrbitTarget.set(cx, 0.36, cz);

      if (preset === 'top') {
        _tweenCamTargetPos.set(cx, r * 1.95, cz + 0.35);
      } else if (preset === 'profile') {
        _tweenCamTargetPos.set(cx + r * 1.45, r * 0.38, cz + 0.45);
      } else {
        const d = r * 1.52;
        _tweenCamTargetPos.set(cx + d * 0.72, d * 0.68, cz + d * 0.74);
      }
      tweenActive = true;
      requestRender();
    };

    const focusVertex = (vIdx: number) => {
      const targetV = sceneModel.primaryVertices.find((v) => v.vertexIndex === vIdx);
      if (!targetV) return;
      _tweenOrbitTarget.set(targetV.x, targetV.y * currentVerticalGain + 0.25, targetV.z);
      _camOffsetVec.copy(camera.position).sub(controls.target).normalize().multiplyScalar(5.8);
      _tweenCamTargetPos.copy(_tweenOrbitTarget).add(_camOffsetVec);
      _tweenCamTargetPos.y = Math.max(2.2, _tweenCamTargetPos.y);
      tweenActive = true;
      requestRender();
    };

    const updateSelectedVisuals = (vIdx: number) => {
      monumentRefs.forEach((parts, idx) => {
        const sel = idx === vIdx;
        const capMat = parts.cap.material as THREE.MeshStandardMaterial;
        const ringMat = parts.ring.material as THREE.MeshStandardMaterial;
        const poleMat = parts.pole.material as THREE.MeshStandardMaterial;
        capMat.color.setHex(sel ? 0xf59e0b : 0x0284c7);
        capMat.emissive.setHex(sel ? 0xd97706 : 0x0369a1);
        capMat.emissiveIntensity = sel ? 0.55 : 0.18;
        parts.cap.scale.setScalar(sel ? 1.32 : 1.0);
        ringMat.color.setHex(sel ? 0xfbbf24 : 0x38bdf8);
        ringMat.emissiveIntensity = sel ? 0.65 : 0.2;
        poleMat.color.setHex(sel ? 0xf59e0b : 0xf8fafc);
      });
    };

    // Update projected HTML callouts cleanly inside render loop (Zero GC)
    const updateProjectedCallouts = () => {
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      if (w <= 0 || h <= 0) return;

      const activeV =
        sceneModel.primaryVertices.find((v) => v.vertexIndex === selectedVertexRef.current) ??
        sceneModel.primaryVertices[0];

      if (activeTagRef.current && activeV) {
        _projVec.set(activeV.x, activeV.y * currentVerticalGain + 0.82, activeV.z).project(camera);
        if (_projVec.z >= -1 && _projVec.z <= 1) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          activeTagRef.current.style.opacity = '1';
          activeTagRef.current.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
        } else {
          activeTagRef.current.style.opacity = '0';
        }
      }

      if (gpsTagRef.current) {
        _projVec.set(roverPos.x, roverPos.y * currentVerticalGain + 1.24, roverPos.z).project(camera);
        if (_projVec.z >= -1 && _projVec.z <= 1) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          gpsTagRef.current.style.opacity = '1';
          gpsTagRef.current.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
        } else {
          gpsTagRef.current.style.opacity = '0';
        }
      }
    };

    // On-Demand Coalesced Render Loop with Exponential Damping & Software-WebGL Pacing
    let rafId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTimeMs = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          rafId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          rafId = window.setTimeout(cb, 80);
        }
      };
      rafId = window.setTimeout(poll, 5);
    }

    const renderFrame = () => {
      if (disposed) return;
      renderDirty = false;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeMs) / 1000));
      lastTimeMs = now;
      const dampAlpha = isSoftwareGl ? 1 : 1 - Math.exp(-9.0 * dt);

      let keepAnimating = false;

      // Damped vertical terrain relief scaling
      if (Math.abs(targetVerticalGain - currentVerticalGain) > 0.004) {
        currentVerticalGain += (targetVerticalGain - currentVerticalGain) * dampAlpha;
        keepAnimating = true;
      } else {
        currentVerticalGain = targetVerticalGain;
      }
      dioramaGroup.scale.y = currentVerticalGain;

      if (tweenActive) {
        camera.position.lerp(_tweenCamTargetPos, dampAlpha);
        controls.target.lerp(_tweenOrbitTarget, dampAlpha);
        if (
          camera.position.distanceTo(_tweenCamTargetPos) < 0.02 &&
          controls.target.distanceTo(_tweenOrbitTarget) < 0.02
        ) {
          camera.position.copy(_tweenCamTargetPos);
          controls.target.copy(_tweenOrbitTarget);
          tweenActive = false;
        } else {
          keepAnimating = true;
        }
      }

      const controlsChanged = controls.update();
      if (controlsChanged && controls.enableDamping) {
        keepAnimating = true;
      }

      renderer.render(scene, camera);
      updateProjectedCallouts();

      const done = () => {
        renderBusy = false;
        if (disposed) return;
        if (keepAnimating || renderDirty) {
          requestRender();
        }
      };
      if (isSoftwareGl) afterDraw(done);
      else done();
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    controls.addEventListener('change', requestRender);

    // Raycast Hover & Click for Vertex Monuments
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const getHitVertex = (clientX: number, clientY: number): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0 && typeof hits[0].object.userData?.vertexIndex === 'number') {
        return hits[0].object.userData.vertexIndex as number;
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      tweenActive = false;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const vIdx = getHitVertex(e.clientX, e.clientY);
      renderer.domElement.style.cursor = vIdx !== null ? 'pointer' : 'grab';
      setHoveredVertexIdx((prev) => (prev === vIdx ? prev : vIdx));
    };

    const handlePointerUp = (e: PointerEvent) => {
      const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moveDist > 6) return;
      const vIdx = getHitVertex(e.clientX, e.clientY);
      if (vIdx !== null) {
        onSelectVertexRef.current(vIdx);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // Context loss recovery
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (rafId) {
        cancelAnimationFrame(rafId);
        clearTimeout(rafId);
      }
      renderBusy = false;
    };
    const handleContextRestored = () => {
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Responsive ResizeObserver
    let resizeRafId = 0;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const nextW = Math.max(240, Math.round(entry.contentRect.width));
      const nextH = Math.max(220, Math.round(entry.contentRect.height));
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        if (disposed) return;
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH, false);
        requestRender();
      });
    });
    resizeObserver.observe(container);

    controllerRef.current = {
      requestRender,
      applyPreset,
      focusVertex,
      setBoxVisible: (v) => {
        cageGroup.visible = v;
      },
      setVegVisible: (v) => {
        if (vegGroup) vegGroup.visible = v && activeStyle !== 'cad';
      },
      setVisualStyle: applyVisualStyle,
      setVerticalGain: (g) => {
        targetVerticalGain = g;
      },
      updateSelectedVisuals,
    };

    // Initial draw
    requestRender();

    return () => {
      disposed = true;
      controllerRef.current = null;
      if (rafId) {
        cancelAnimationFrame(rafId);
        clearTimeout(rafId);
      }
      if (resizeRafId) {
        cancelAnimationFrame(resizeRafId);
      }
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m) m.dispose();
          });
        }
      });
      hypsoMat.dispose();
      cadSurfaceMat.dispose();
      terrainTex.dispose();
      strataTex.dispose();
      contactShadowTex.dispose();
      envTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneModel, centroid]);

  const activeVertex =
    sceneModel.primaryVertices.find((v) => v.vertexIndex === selectedVertexIdx) ??
    sceneModel.primaryVertices[0];

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    controllerRef.current?.applyPreset(preset);
  }, []);

  const handleVertexRowClick = useCallback(
    (vIdx: number) => {
      onSelectVertex(vIdx);
      controllerRef.current?.focusVertex(vIdx);
    },
    [onSelectVertex]
  );

  // Radial SVG arc math for Topographic Index Gauge
  const gaugePct = sceneModel.stats.topographyIndexPct;
  const arcRadius = 56;
  const arcCircumference = Math.PI * arcRadius;
  const arcOffset = arcCircumference * (1 - gaugePct / 100);

  // SVG 2D Minimap projection coordinates
  const minimapPolys = useMemo(() => {
    const { minX, maxX, minZ, maxZ } = sceneModel.bbox;
    const spanX = Math.max(0.5, maxX - minX);
    const spanZ = Math.max(0.5, maxZ - minZ);
    const pad = 18;
    const w = 220;
    const h = 112;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offX = (w - spanX * scale) * 0.5;
    const offY = (h - spanZ * scale) * 0.5;
    const mapPt = (x: number, z: number) => ({
      sx: offX + (x - minX) * scale,
      sy: offY + (z - minZ) * scale,
    });
    return {
      w,
      h,
      polygons: sceneModel.polygons.map((poly) =>
        poly.uniqueVertices.map((v) => ({ ...mapPt(v.x, v.z), vIdx: v.vertexIndex }))
      ),
      lines: sceneModel.lines.map((line) =>
        line.vertices.map((v) => ({ ...mapPt(v.x, v.z), vIdx: v.vertexIndex }))
      ),
      neighbors: sceneModel.neighborParcels.map((n) => {
        const tl = mapPt(n.x - n.w * 0.5, n.z - n.d * 0.5);
        return {
          id: n.id,
          x: tl.sx,
          y: tl.sy,
          w: n.w * scale,
          h: n.d * scale,
          label: n.label,
        };
      }),
    };
  }, [sceneModel]);

  return (
    <div
      className="bg-[#EEF4FA]"
      onDragOver={(e) => {
        if (!onDropFile) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        if (!onDropFile) return;
        e.preventDefault();
        setIsDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onDropFile(f);
      }}
    >
      {/* Top Hero Composition: Interactive 3D Diorama Stage + Surveying Telemetry Rail (full mode) */}
      <div
        className={
          compact
            ? 'relative w-full'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-3.5 p-3.5'
        }
      >
        {/* Main 3D Topographic Stage */}
        <div
          className={`relative overflow-hidden ${
            compact
              ? 'h-[285px] sm:h-[325px]'
              : 'lg:col-span-8 h-[320px] sm:h-[430px] rounded-2xl border border-slate-200/80'
          } bg-[#EEF4FA]`}
        >
          {/* Isolated WebGL canvas mount — never shares children with React overlays */}
          <div ref={mountRef} className="absolute inset-0" />

          {/* Clean Fallback when WebGL is unavailable */}
          {webglUnavailable && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#EEF4FA]">
              <Mountain className="h-10 w-10 text-[#0284C7] mb-2" />
              <div className="text-sm font-bold text-[#0F2942]">
                Vista Topográfica 3D ({parcelCode})
              </div>
              <p className="mt-1 max-w-sm text-xs text-[#475569]">
                Este dispositivo no habilitó aceleración WebGL2. Puedes consultar el plano completo en las capas OSM, Topo o Vector.
              </p>
            </div>
          )}

          {/* Drag & drop file overlay (opaque card, zero backdrop-filter over WebGL) */}
          {isDragOver && onDropFile && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#0F2942]/80 border-2 border-dashed border-[#38BDF8] m-2 rounded-2xl">
              <div className="rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0F2942] shadow-lg">
                Suelta aquí tu archivo .KMZ, .KML o .GeoJSON para generar el modelo 3D
              </div>
            </div>
          )}

          {/* Top-left Real Parcel Telemetry Readout (clean typographic anchor, zero blur) */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-[260px] rounded-xl bg-white/95 border border-slate-200/90 px-3 py-2 shadow-sm">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0F2942]">
              <Compass className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
              <span className="truncate">{parcelCode}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#475569] tabular-nums">
              <span>
                Desnivel:{' '}
                <strong className="font-mono text-[#0F2942]">
                  {sceneModel.stats.desnivelM.toFixed(1)} m
                </strong>
              </span>
              <span>
                Vértices:{' '}
                <strong className="font-mono text-[#0F2942]">
                  {sceneModel.primaryVertices.length}
                </strong>
              </span>
              {!compact && (
                <span>
                  Escala: <strong className="font-mono text-[#0284C7]">{sceneModel.stats.spanMeters} m</strong>
                </span>
              )}
            </div>
          </div>

          {/* Top-right Visual Style Switcher (Realista / Hipsométrico / Plano CAD) */}
          <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white/95 p-0.5 shadow-sm">
            {(
              [
                { id: 'realista', label: 'Realista', icon: Trees },
                { id: 'hipsometrico', label: 'Hipsométrico', icon: Mountain },
                { id: 'cad', label: 'Plano CAD', icon: Grid3X3 },
              ] as const
            ).map((st) => {
              const Icon = st.icon;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setVisualStyle(st.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    visualStyle === st.id
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                  title={`Estilo 3D: ${st.label}`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline">{st.label}</span>
                </button>
              );
            })}
          </div>

          {/* Floating Projected 3D->2D Monument Label for Selected Vertex */}
          {activeVertex && !webglUnavailable && (
            <div
              ref={activeTagRef}
              className="pointer-events-none absolute top-0 left-0 z-10 opacity-0 transition-opacity duration-150"
            >
              <div className="flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-2 py-1 text-[10px] font-mono font-bold text-white shadow-md border border-[#F59E0B]">
                <span className="text-[#FBBF24]">V{activeVertex.vertexIndex + 1}</span>
                <span className="text-slate-300">·</span>
                <span className="tabular-nums">{activeVertex.elevM.toFixed(1)} m</span>
              </div>
            </div>
          )}

          {/* Floating Projected Label for Live GPS or Centroid GNSS Beacon */}
          {!webglUnavailable && (
            <div
              ref={gpsTagRef}
              className="pointer-events-none absolute top-0 left-0 z-10 opacity-0 transition-opacity duration-150"
            >
              <div
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold shadow-md border ${
                  sceneModel.liveGpsScenePoint
                    ? 'bg-[#15803D] text-white border-emerald-300'
                    : 'bg-white text-[#0F2942] border-slate-300'
                }`}
              >
                <MapPin className="h-2.5 w-2.5" />
                <span>{sceneModel.liveGpsScenePoint ? 'GPS CAMPO' : 'GNSS BASE'}</span>
              </div>
            </div>
          )}

          {/* Hover indicator when pointing over a vertex monument */}
          {hoveredVertexIdx !== null && (
            <div className="pointer-events-none absolute top-14 right-3 z-10 rounded-lg bg-[#0F2942] px-2.5 py-1 text-[11px] font-mono font-semibold text-white shadow">
              Clic para enfocar V{hoveredVertexIdx + 1}
            </div>
          )}

          {/* Unified Collapsible Bottom Control Dock (<= 15% footprint, zero backdrop-filter over WebGL) */}
          <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[96%]">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="pointer-events-auto mb-1 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-[#0F2942] shadow-sm hover:bg-slate-50 whitespace-nowrap"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="h-3 w-3 text-[#0284C7]" />
                  Mostrar controles 3D
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3 text-[#0284C7]" />
                  Ocultar controles
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-2 py-1.5 shadow-md">
                <div
                  className="inline-flex items-center gap-0.5"
                  role="group"
                  aria-label="Ángulo de cámara 3D"
                >
                  {(
                    [
                      { id: 'iso', label: 'Isométrica', icon: Box },
                      { id: 'top', label: 'Planta', icon: Maximize2 },
                      { id: 'profile', label: 'Alzado', icon: Eye },
                    ] as const
                  ).map((p) => {
                    const Icon = p.icon;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectPreset(p.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                          cameraPreset === p.id
                            ? 'bg-[#0F2942] text-white'
                            : 'text-[#475569] hover:text-[#0F2942]'
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <span className="h-4 w-px bg-slate-200" aria-hidden="true" />

                <button
                  type="button"
                  onClick={() => setVerticalGain((g) => (g >= 2.0 ? 1.0 : g >= 1.5 ? 2.1 : 1.55))}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    verticalGain > 1.05
                      ? 'bg-[#E0F2FE] text-[#0F2942]'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                  title="Escala de relieve vertical 3D"
                >
                  <Mountain className="h-3 w-3 text-[#0284C7]" />
                  {verticalGain.toFixed(1)}x
                </button>

                <button
                  type="button"
                  onClick={() => setShowWireframeBox((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    showWireframeBox
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                  title="Mostrar/ocultar caja delimitadora 3D"
                >
                  <Box className="h-3 w-3" />
                  <span className="hidden md:inline">Caja</span>
                </button>

                {sceneModel.polygons.length > 0 && visualStyle !== 'cad' && (
                  <button
                    type="button"
                    onClick={() => setShowVegetation((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                      showVegetation
                        ? 'bg-[#15803D] text-white'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                    title="Mostrar/ocultar vegetación"
                  >
                    <Trees className="h-3 w-3" />
                    <span className="hidden md:inline">Veg.</span>
                  </button>
                )}

                {onCaptureLiveGps && !compact && (
                  <button
                    type="button"
                    onClick={onCaptureLiveGps}
                    disabled={isCapturingGps}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0284C7] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#0369A1] disabled:opacity-60 whitespace-nowrap"
                  >
                    <LocateFixed className="h-3 w-3" />
                    {isCapturingGps ? 'Fijando...' : 'GPS'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleSelectPreset('iso')}
                  className="inline-flex items-center justify-center rounded-lg p-1 text-[#475569] hover:bg-slate-100 hover:text-[#0F2942]"
                  title="Restablecer vista isométrica 3D"
                  aria-label="Restablecer vista isométrica 3D"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Surveying Telemetry Rail (inspired by reference right gauge card, strictly real KML metrics) */}
        {!compact && (
          <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#0284C7]" />
                  <h4 className="text-xs font-bold text-[#0F2942]">Telemetría Topográfica</h4>
                </div>
                <span className="rounded-lg bg-[#EEF4FA] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0284C7] tabular-nums">
                  Pend. {sceneModel.stats.avgSlopePct}%
                </span>
              </div>

              {/* Radial SVG Gauge */}
              <div className="mt-3 flex flex-col items-center">
                <svg viewBox="0 0 140 82" className="w-[158px] h-[90px]" aria-label="Índice geodésico">
                  <defs>
                    <linearGradient id="siriusGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#38BDF8" />
                      <stop offset="60%" stopColor="#0284C7" />
                      <stop offset="100%" stopColor="#0F2942" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 14 70 A 56 56 0 0 1 126 70"
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 14 70 A 56 56 0 0 1 126 70"
                    fill="none"
                    stroke="url(#siriusGaugeGrad)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={arcCircumference}
                    strokeDashoffset={arcOffset}
                  />
                  <text
                    x="70"
                    y="57"
                    textAnchor="middle"
                    className="fill-[#0F2942] font-mono text-[20px] font-bold"
                  >
                    {gaugePct}%
                  </text>
                  <text
                    x="70"
                    y="73"
                    textAnchor="middle"
                    className="fill-[#64748B] text-[8.5px] font-semibold"
                  >
                    Integridad Geométrica
                  </text>
                </svg>
              </div>

              {/* 3 Structured Diagnostic Rows */}
              <div className="mt-2 space-y-2">
                <div className="flex items-start gap-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-3 py-2">
                  <Mountain className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[#0F2942]">Rango Altimétrico</div>
                    <div className="font-mono text-[11px] text-[#475569] tabular-nums">
                      {sceneModel.stats.minElevM.toFixed(1)} – {sceneModel.stats.maxElevM.toFixed(1)} msnm
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-3 py-2">
                  <Compass className="h-4 w-4 text-[#D97706] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[#0F2942]">Poligonal y Superficie</div>
                    <div className="font-mono text-[11px] text-[#475569] tabular-nums">
                      {formatArea(totalAreaM2, areaUnit)} · {formatPerimeter(totalPerimeterM)}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-3 py-2">
                  <MapPin className="h-4 w-4 text-[#15803D] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[#0F2942]">Control Geodésico</div>
                    <div className="text-[11px] text-[#475569] truncate">
                      {liveGpsPoint
                        ? `GPS Campo (${liveGpsPoint.lat.toFixed(4)}, ${liveGpsPoint.lon.toFixed(4)})`
                        : `${fileName || 'Archivo KML/KMZ'} · UTM 19Q`}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {onExportCsvVertices && (
              <button
                type="button"
                onClick={onExportCsvVertices}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors min-h-[40px]"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar vértices CSV (19N)
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom 3-Card Surveying Strip (full mode only — mirrors reference bottom row in cool brand identity) */}
      {!compact && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 px-3.5 pb-3.5">
          {/* Card 1: 2D Cadastral Minimap with Neighboring Context */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[#0F2942]">Plano Catastral 2D</span>
              <span className="font-mono text-[11px] font-bold text-[#0284C7] tabular-nums">
                {formatArea(totalAreaM2, areaUnit)}
              </span>
            </div>
            <div className="rounded-xl bg-[#F4F8FC] border border-slate-200/80 p-1.5">
              <svg
                viewBox={`0 0 ${minimapPolys.w} ${minimapPolys.h}`}
                className="w-full h-[106px]"
                aria-label="Minimap catastral 2D"
              >
                {minimapPolys.neighbors.map((n) => (
                  <rect
                    key={n.id}
                    x={n.x}
                    y={n.y}
                    width={n.w}
                    height={n.h}
                    rx={3}
                    fill="#E2E8F0"
                    fillOpacity={0.35}
                    stroke="#CBD5E1"
                    strokeDasharray="3 3"
                    strokeWidth={0.9}
                  />
                ))}
                {minimapPolys.polygons.map((ring, idx) => (
                  <polygon
                    key={`m-poly-${idx}`}
                    points={ring.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ')}
                    fill="#0284C7"
                    fillOpacity={0.18}
                    stroke="#0F2942"
                    strokeWidth={1.8}
                  />
                ))}
                {minimapPolys.lines.map((pts, idx) => (
                  <polyline
                    key={`m-line-${idx}`}
                    points={pts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ')}
                    fill="none"
                    stroke="#D97706"
                    strokeWidth={2}
                  />
                ))}
                {(minimapPolys.polygons[0] ?? minimapPolys.lines[0] ?? []).map((pt) => {
                  const isSel = pt.vIdx === selectedVertexIdx;
                  return (
                    <circle
                      key={`m-pt-${pt.vIdx}`}
                      cx={pt.sx}
                      cy={pt.sy}
                      r={isSel ? 4.5 : 2.8}
                      fill={isSel ? '#F59E0B' : '#FFFFFF'}
                      stroke={isSel ? '#0F2942' : '#0284C7'}
                      strokeWidth={1.5}
                      className="cursor-pointer"
                      onClick={() => handleVertexRowClick(pt.vIdx)}
                    />
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Card 2: Interactive Boundary Vertices List (click to focus 3D camera) */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-3.5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[#0F2942]">Vértices del Lindero</span>
              <span className="text-[11px] text-[#475569]">Clic para enfocar 3D</span>
            </div>
            <div className="max-h-[118px] overflow-y-auto divide-y divide-slate-100 pr-1">
              {sceneModel.primaryVertices.slice(0, 24).map((v) => {
                const isSel = v.vertexIndex === selectedVertexIdx;
                return (
                  <button
                    key={`vrow-${v.vertexIndex}`}
                    type="button"
                    onClick={() => handleVertexRowClick(v.vertexIndex)}
                    className={`w-full flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg text-left text-[11px] transition-colors ${
                      isSel
                        ? 'bg-[#0F2942] text-white'
                        : 'hover:bg-[#F1F5F9] text-[#0D1C2F]'
                    }`}
                  >
                    <span className="font-mono font-bold shrink-0">
                      V{v.vertexIndex + 1}
                    </span>
                    <span
                      className={`font-mono truncate tabular-nums ${
                        isSel ? 'text-sky-200' : 'text-[#475569]'
                      }`}
                    >
                      {v.point.easting.toFixed(1)}E · {v.point.northing.toFixed(1)}N
                    </span>
                    <span
                      className={`font-mono font-semibold shrink-0 tabular-nums ${
                        isSel ? 'text-[#FBBF24]' : 'text-[#0284C7]'
                      }`}
                    >
                      {v.elevM.toFixed(1)} m
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card 3: Elevation Profile SVG Curve across Vertices */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[#0F2942]">Perfil Altimétrico</span>
              {activeVertex && (
                <span className="font-mono text-[11px] font-bold text-[#0F2942] tabular-nums">
                  V{activeVertex.vertexIndex + 1}: {activeVertex.elevM.toFixed(1)} m
                </span>
              )}
            </div>
            <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-2">
              {(() => {
                const samples = sceneModel.elevationProfile;
                if (samples.length === 0) return null;
                const w = 240;
                const h = 90;
                const padX = 14;
                const padY = 12;
                const pts = samples.map((s, idx) => {
                  const x =
                    samples.length === 1
                      ? w * 0.5
                      : padX + (idx / (samples.length - 1)) * (w - padX * 2);
                  const y = h - padY - (s.pct / 100) * (h - padY * 2);
                  return { ...s, sx: x, sy: y };
                });
                const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.sx.toFixed(1)} ${p.sy.toFixed(1)}`).join(' ');
                const areaPath = `${linePath} L ${pts[pts.length - 1].sx.toFixed(1)} ${h - 6} L ${pts[0].sx.toFixed(1)} ${h - 6} Z`;
                const selSample = pts.find((p) => p.vertexIndex === selectedVertexIdx) ?? pts[0];

                return (
                  <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[94px]" aria-label="Perfil de elevación">
                    <defs>
                      <linearGradient id="elevAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#0284C7" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="#0284C7" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    <path d={areaPath} fill="url(#elevAreaGrad)" />
                    <path d={linePath} fill="none" stroke="#0284C7" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    {selSample && (
                      <>
                        <line
                          x1={selSample.sx}
                          y1={selSample.sy}
                          x2={selSample.sx}
                          y2={h - 6}
                          stroke="#D97706"
                          strokeWidth="1.4"
                          strokeDasharray="2.5 2.5"
                        />
                        <circle
                          cx={selSample.sx}
                          cy={selSample.sy}
                          r={4.2}
                          fill="#F59E0B"
                          stroke="#0F2942"
                          strokeWidth="1.6"
                        />
                      </>
                    )}
                    {pts.slice(0, 8).map((p) => (
                      <text
                        key={`ep-lbl-${p.vertexIndex}`}
                        x={p.sx}
                        y={h - 1}
                        textAnchor="middle"
                        className="fill-[#64748B] font-mono text-[7.5px]"
                      >
                        {p.label}
                      </text>
                    ))}
                  </svg>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
