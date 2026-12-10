import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Eye,
  Layers,
  Maximize2,
  RotateCcw,
} from 'lucide-react';

export interface ChartDatum3D {
  id: string;
  label: string;
  fullLabel: string;
  subtitle?: string;
  primaryValue: number;
  secondaryValue?: number;
  alert?: boolean;
  colorHex?: string;
}

type CameraPreset3D = 'iso' | 'front' | 'top';

interface ThreeDataChartSceneProps {
  data: ChartDatum3D[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  alertColor?: string;
  formatValue: (val: number) => string;
  selectedId?: string | null;
  onSelectItem?: (id: string) => void;
  heightClassName?: string;
  showPrimary?: boolean;
  showSecondary?: boolean;
}

interface WebGlCaps {
  supported: boolean;
  isSoftwareGl: boolean;
}

function probeWebGlCaps(): WebGlCaps {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    }) as WebGL2RenderingContext | null;
    if (!gl) return { supported: false, isSoftwareGl: false };
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

function createStudioGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#EBF2F8';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(15, 41, 66, 0.08)';
    ctx.lineWidth = 1;
    const minor = 32;
    for (let i = 0; i <= size; i += minor) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(2, 132, 199, 0.16)';
    ctx.lineWidth = 1.5;
    const major = 128;
    for (let i = 0; i <= size; i += major) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createRadialContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.08,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(15, 41, 66, 0.42)');
    grad.addColorStop(0.55, 'rgba(15, 41, 66, 0.14)');
    grad.addColorStop(1, 'rgba(15, 41, 66, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoundedColumnShape(w: number, d: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const rad = Math.min(r, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + rad, -hd);
  shape.lineTo(hw - rad, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + rad);
  shape.lineTo(hw, hd - rad);
  shape.quadraticCurveTo(hw, hd, hw - rad, hd);
  shape.lineTo(-hw + rad, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - rad);
  shape.lineTo(-hw, -hd + rad);
  shape.quadraticCurveTo(-hw, -hd, -hw + rad, -hd);
  return shape;
}

interface BarInstanceRefs {
  itemId: string;
  datumIndex: number;
  series: 'primary' | 'secondary';
  group: THREE.Group;
  columnMesh: THREE.Mesh;
  capMesh: THREE.Mesh;
  collarMesh: THREE.Mesh;
  targetScaleY: number;
  currentScaleY: number;
  targetLiftY: number;
  currentLiftY: number;
  baseColor: THREE.Color;
  emissiveColor: THREE.Color;
}

// Pre-allocated module-level scratch math helpers (Zero GC inside rAF)
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _camTargetPos = new THREE.Vector3();
const _orbitTargetPos = new THREE.Vector3();

export const ThreeDataChartScene: React.FC<ThreeDataChartSceneProps> = ({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#0F2942',
  secondaryColor = '#0284C7',
  alertColor = '#DC2626',
  formatValue,
  selectedId = null,
  onSelectItem,
  heightClassName = 'h-[280px]',
  showPrimary = true,
  showSecondary = true,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelectItem);
  onSelectRef.current = onSelectItem;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const userToggledDockRef = useRef(false);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset3D>('iso');
  const [reliefGain, setReliefGain] = useState<number>(1.0);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [isCompactStage, setIsCompactStage] = useState<boolean>(false);
  const [webglUnavailable, setWebglUnavailable] = useState<boolean>(false);

  const visibleData = useMemo(() => data.slice(0, 14), [data]);

  const controllerRef = useRef<{
    applyPreset: (p: CameraPreset3D) => void;
    setReliefGain: (g: number) => void;
    syncHighlight: (hovered: number | null, selected: string | null) => void;
    requestRender: () => void;
  } | null>(null);

  useEffect(() => {
    controllerRef.current?.syncHighlight(hoveredIdx, selectedId ?? null);
    controllerRef.current?.requestRender();
  }, [hoveredIdx, selectedId]);

  useEffect(() => {
    controllerRef.current?.setReliefGain(reliefGain);
    controllerRef.current?.requestRender();
  }, [reliefGain]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || visibleData.length === 0) return;

    const caps = probeWebGlCaps();
    if (!caps.supported) {
      setWebglUnavailable(true);
      return;
    }

    const { isSoftwareGl } = caps;
    const width = Math.max(240, container.clientWidth);
    const height = Math.max(180, container.clientHeight);
    const initialCompact = width < 440 || height < 245;
    setIsCompactStage(initialCompact);
    if (!userToggledDockRef.current) {
      setDockCollapsed(initialCompact);
    }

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
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.outline = 'none';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgColor = 0xeef4fa;
    scene.background = new THREE.Color(bgColor);
    scene.fog = new THREE.FogExp2(bgColor, 0.02);

    // Mandatory RoomEnvironment PBR reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;

    const count = visibleData.length;
    const spacing = count > 8 ? 1.04 : 1.24;
    const totalSpan = Math.max(4.4, (count - 1) * spacing + 2.4);
    const hasTwoSeries =
      Boolean(secondaryLabel) &&
      showPrimary &&
      showSecondary &&
      visibleData.some((d) => typeof d.secondaryValue === 'number');
    const platformDepth = hasTwoSeries ? 3.8 : 2.9;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 140);
    const computeCamSpan = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      const aspectBoost = aspect < 1.25 ? 1.28 : aspect < 1.65 ? 1.15 : 1.06;
      return Math.max(totalSpan * 1.05, 6.8) * aspectBoost;
    };
    let currentCamSpan = computeCamSpan(width, height);

    const setPresetTargets = (preset: CameraPreset3D) => {
      _orbitTargetPos.set(0, 0.92, 0);
      if (preset === 'front') {
        _camTargetPos.set(0, currentCamSpan * 0.34, currentCamSpan * 1.24);
      } else if (preset === 'top') {
        _camTargetPos.set(0, currentCamSpan * 1.32, 1.8);
      } else {
        _camTargetPos.set(
          currentCamSpan * 0.64,
          currentCamSpan * 0.56,
          currentCamSpan * 0.98
        );
      }
    };
    setPresetTargets('iso');
    camera.position.copy(_camTargetPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(_orbitTargetPos);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 3.5;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minPolarAngle = 0.12;
    controls.update();

    // Studio PBR 3-Point Lighting (Warm Key + Cool Hemisphere + Rim)
    const hemi = new THREE.HemisphereLight(0xdceeff, 0x64748b, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.0);
    keyLight.position.set(7.5, 12.5, 8.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    const shadowExtent = Math.max(6, totalSpan * 0.72);
    keyLight.shadow.camera.left = -shadowExtent;
    keyLight.shadow.camera.right = shadowExtent;
    keyLight.shadow.camera.top = shadowExtent;
    keyLight.shadow.camera.bottom = -shadowExtent;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    rimLight.position.set(-8, 6, -7);
    scene.add(rimLight);

    // Ground & Soft Radial Contact Shadow
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    const gridTex = createStudioGridTexture();
    gridTex.anisotropy = maxAniso;
    const contactShadowTex = createRadialContactShadowTexture();

    const groundBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({
        color: 0xe7eff7,
        roughness: 0.96,
        metalness: 0.0,
      })
    );
    groundBackdrop.rotation.x = -Math.PI / 2;
    groundBackdrop.position.y = -0.22;
    groundBackdrop.receiveShadow = true;
    scene.add(groundBackdrop);

    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(totalSpan + 2.8, platformDepth + 2.4),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = -0.21;
    scene.add(contactShadow);

    // Beveled Studio Plinth Platform
    const plinthShape = createRoundedColumnShape(totalSpan + 0.5, platformDepth, 0.22);
    const plinthGeom = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    plinthGeom.rotateX(-Math.PI / 2);
    const plinthMesh = new THREE.Mesh(
      plinthGeom,
      new THREE.MeshStandardMaterial({
        color: 0xdbe6f1,
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    plinthMesh.position.y = -0.21;
    plinthMesh.receiveShadow = true;
    scene.add(plinthMesh);

    const gridOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(totalSpan + 0.2, platformDepth - 0.28),
      new THREE.MeshStandardMaterial({
        map: gridTex,
        roughness: 0.85,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    gridOverlay.rotation.x = -Math.PI / 2;
    gridOverlay.position.y = 0.005;
    gridOverlay.receiveShadow = true;
    scene.add(gridOverlay);

    // Compute value scale with headroom so tall bars never clip
    let maxAbsVal = 1;
    visibleData.forEach((d) => {
      if (showPrimary) maxAbsVal = Math.max(maxAbsVal, Math.abs(d.primaryValue));
      if (showSecondary && typeof d.secondaryValue === 'number') {
        maxAbsVal = Math.max(maxAbsVal, Math.abs(d.secondaryValue));
      }
    });
    const maxColumnHeight = 2.35;

    // Shared geometries for composite 4-part columns
    const colWidth = hasTwoSeries ? 0.36 : 0.5;
    const colDepth = hasTwoSeries ? 0.36 : 0.48;
    const colShape = createRoundedColumnShape(colWidth, colDepth, 0.055);
    const unitColumnGeom = new THREE.ExtrudeGeometry(colShape, {
      depth: 1,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    unitColumnGeom.rotateX(-Math.PI / 2);
    unitColumnGeom.translate(0, 0.018, 0);

    const pedestalGeom = new THREE.CylinderGeometry(colWidth * 0.62, colWidth * 0.72, 0.07, 12);
    const collarGeom = new THREE.CylinderGeometry(colWidth * 0.58, colWidth * 0.58, 0.04, 16);
    const capGeom = new THREE.BoxGeometry(colWidth * 0.92, 0.045, colDepth * 0.92);
    const hitProxyGeom = new THREE.BoxGeometry(
      hasTwoSeries ? colWidth * 2.5 : colWidth * 1.45,
      maxColumnHeight * 1.35 + 0.5,
      hasTwoSeries ? 1.5 : 0.95
    );

    const barRefs: BarInstanceRefs[] = [];
    const hitTargets: THREE.Object3D[] = [];
    const startX = -((count - 1) * spacing) * 0.5;
    const hitProxyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    const addCompositeBar = (
      datum: ChartDatum3D,
      datumIndex: number,
      series: 'primary' | 'secondary',
      rawVal: number,
      xPos: number,
      zPos: number,
      hex: string
    ) => {
      const normalized = Math.max(0.06, Math.abs(rawVal) / maxAbsVal);
      const targetH = Math.max(0.14, normalized * maxColumnHeight);
      const barGroup = new THREE.Group();
      barGroup.position.set(xPos, 0.005, zPos);

      // 1. Dark-slate machined base pedestal (roughness 0.78, metalness 0.14)
      const pedestalMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.78,
        metalness: 0.14,
      });
      const pedestal = new THREE.Mesh(pedestalGeom, pedestalMat);
      pedestal.position.y = 0.035;
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      barGroup.add(pedestal);

      // 2. Brushed metal collar ring (roughness 0.22, metalness 0.85)
      const collarMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.85,
      });
      const collar = new THREE.Mesh(collarGeom, collarMat);
      collar.position.y = 0.09;
      barGroup.add(collar);

      // 3. Beveled extruded prism column (roughness 0.36, metalness 0.24)
      const baseColor = new THREE.Color(hex);
      const emissiveColor = baseColor.clone().multiplyScalar(0.35);
      const colMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.12,
        roughness: 0.36,
        metalness: 0.24,
      });
      const columnMesh = new THREE.Mesh(unitColumnGeom, colMat);
      columnMesh.position.y = 0.11;
      columnMesh.scale.set(1, 0.05, 1);
      columnMesh.castShadow = true;
      columnMesh.receiveShadow = true;
      barGroup.add(columnMesh);

      // 4. Anodized crown cap bevel (roughness 0.18, metalness 0.78)
      const capMat = new THREE.MeshStandardMaterial({
        color: rawVal < 0 || (series === 'secondary' && datum.alert) ? 0xfca5a5 : 0xe0f2fe,
        emissive: baseColor,
        emissiveIntensity: 0.22,
        roughness: 0.18,
        metalness: 0.78,
      });
      const capMesh = new THREE.Mesh(capGeom, capMat);
      capMesh.position.y = 0.18;
      capMesh.castShadow = true;
      barGroup.add(capMesh);

      scene.add(barGroup);

      barRefs.push({
        itemId: datum.id,
        datumIndex,
        series,
        group: barGroup,
        columnMesh,
        capMesh,
        collarMesh: collar,
        targetScaleY: targetH,
        currentScaleY: 0.05,
        targetLiftY: 0.005,
        currentLiftY: 0.005,
        baseColor,
        emissiveColor,
      });
    };

    visibleData.forEach((d, idx) => {
      const x = startX + idx * spacing;
      if (showPrimary) {
        const primaryHex = d.colorHex || (d.alert && !hasTwoSeries ? alertColor : primaryColor);
        const z = hasTwoSeries ? -0.34 : 0;
        addCompositeBar(d, idx, 'primary', d.primaryValue, x, z, primaryHex);
      }
      if (showSecondary && typeof d.secondaryValue === 'number') {
        const secHex = d.alert ? alertColor : secondaryColor;
        const z = hasTwoSeries ? 0.34 : 0;
        addCompositeBar(d, idx, 'secondary', d.secondaryValue, x, z, secHex);
      }

      // Generous invisible raycast proxy per datum (Fitts's law)
      const hitProxy = new THREE.Mesh(hitProxyGeom, hitProxyMat);
      hitProxy.position.set(x, (maxColumnHeight * 1.35) * 0.5, 0);
      hitProxy.userData = { datumIndex: idx, itemId: d.id };
      scene.add(hitProxy);
      hitTargets.push(hitProxy);
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let currentGain = reliefGain;
    let activePreset: CameraPreset3D = 'iso';
    let tweenActive = false;
    let disposed = false;
    let rafId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTimeMs = performance.now();

    const syncHighlight = (hovered: number | null, selected: string | null) => {
      barRefs.forEach((b) => {
        const isHov = hovered !== null && b.datumIndex === hovered;
        const isSel = selected !== null && b.itemId === selected;
        const colMat = b.columnMesh.material as THREE.MeshStandardMaterial;
        const capMat = b.capMesh.material as THREE.MeshStandardMaterial;
        const collarMat = b.collarMesh.material as THREE.MeshStandardMaterial;

        b.targetLiftY = isSel ? 0.14 : isHov ? 0.08 : 0.005;
        colMat.emissiveIntensity = isSel ? 0.55 : isHov ? 0.38 : 0.12;
        capMat.emissiveIntensity = isSel ? 0.78 : isHov ? 0.55 : 0.22;
        collarMat.color.setHex(isSel ? 0xf59e0b : isHov ? 0x38bdf8 : 0x94a3b8);
      });
    };
    syncHighlight(null, selectedIdRef.current ?? null);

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

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      rafId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeMs) / 1000));
        lastTimeMs = now;
        const dampAlpha = isSoftwareGl ? 1 : 1 - Math.exp(-9.5 * dt);

        let needsMoreFrames = false;

        // Smooth exponential damping for columns & hover/select elevation
        for (let i = 0; i < barRefs.length; i++) {
          const b = barRefs[i];
          const goalScale = b.targetScaleY * currentGain;
          const ds = goalScale - b.currentScaleY;
          if (Math.abs(ds) > 0.003) {
            b.currentScaleY += ds * dampAlpha;
            needsMoreFrames = true;
          } else {
            b.currentScaleY = goalScale;
          }
          b.columnMesh.scale.set(1, b.currentScaleY, 1);
          b.capMesh.position.y = 0.11 + b.currentScaleY + 0.045;

          const dl = b.targetLiftY - b.currentLiftY;
          if (Math.abs(dl) > 0.002) {
            b.currentLiftY += dl * dampAlpha;
            needsMoreFrames = true;
          } else {
            b.currentLiftY = b.targetLiftY;
          }
          b.group.position.y = b.currentLiftY;
        }

        if (tweenActive) {
          camera.position.lerp(_camTargetPos, dampAlpha);
          controls.target.lerp(_orbitTargetPos, dampAlpha);
          if (
            camera.position.distanceTo(_camTargetPos) < 0.02 &&
            controls.target.distanceTo(_orbitTargetPos) < 0.02
          ) {
            camera.position.copy(_camTargetPos);
            controls.target.copy(_orbitTargetPos);
            tweenActive = false;
          } else {
            needsMoreFrames = true;
          }
        }

        if (controls.update() && controls.enableDamping) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (needsMoreFrames || renderDirty) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const handleControlsChange = () => requestRender();
    controls.addEventListener('change', handleControlsChange);

    // Raycast hover + click with pointermove throttling
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverCheck = 0;

    const hitIndexAt = (clientX: number, clientY: number): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0 && typeof hits[0].object.userData?.datumIndex === 'number') {
        return hits[0].object.userData.datumIndex as number;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      tweenActive = false;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 35) return;
      lastHoverCheck = now;
      const idx = hitIndexAt(e.clientX, e.clientY);
      renderer.domElement.style.cursor = idx !== null ? 'pointer' : 'grab';
      setHoveredIdx((prev) => (prev === idx ? prev : idx));
    };

    const onPointerLeave = () => {
      setHoveredIdx(null);
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 6) return;
      const idx = hitIndexAt(e.clientX, e.clientY);
      if (idx !== null && visibleData[idx] && onSelectRef.current) {
        onSelectRef.current(visibleData[idx].id);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let resizeRafId = 0;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const nextW = Math.max(240, Math.round(entry.contentRect.width));
      const nextH = Math.max(180, Math.round(entry.contentRect.height));
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        if (disposed) return;
        const compactNow = nextW < 440 || nextH < 245;
        setIsCompactStage(compactNow);
        if (!userToggledDockRef.current) {
          setDockCollapsed(compactNow);
        }

        currentCamSpan = computeCamSpan(nextW, nextH);
        setPresetTargets(activePreset);
        if (!tweenActive) {
          camera.position.copy(_camTargetPos);
          controls.target.copy(_orbitTargetPos);
        }
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH, false);
        requestRender();
      });
    });
    resizeObserver.observe(container);

    controllerRef.current = {
      applyPreset: (p) => {
        activePreset = p;
        setPresetTargets(p);
        tweenActive = true;
        requestRender();
      },
      setReliefGain: (g) => {
        currentGain = g;
        requestRender();
      },
      syncHighlight,
      requestRender,
    };

    requestRender();

    return () => {
      disposed = true;
      controllerRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(rafId);
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      gridTex.dispose();
      contactShadowTex.dispose();
      envTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [
    visibleData,
    primaryColor,
    secondaryColor,
    alertColor,
    secondaryLabel,
    showPrimary,
    showSecondary,
    reliefGain,
  ]);

  const activeDatum =
    (hoveredIdx !== null ? visibleData[hoveredIdx] : null) ??
    (selectedId ? visibleData.find((d) => d.id === selectedId) ?? null : null);

  if (visibleData.length === 0) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-slate-200/70 bg-[#F8FAFC] text-xs text-[#475569] ${heightClassName}`}
      >
        Sin datos disponibles para la vista 3D.
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-slate-200/80 bg-[#EEF4FA] ${heightClassName}`}
    >
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0" />

      {webglUnavailable && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-[#EEF4FA]">
          <Box className="h-8 w-8 text-[#0284C7] mb-1.5" />
          <div className="text-xs font-bold text-[#0F2942]">Vista 3D no disponible</div>
          <p className="mt-1 text-[11px] text-[#475569] max-w-xs">
            WebGL2 no está habilitado en este navegador. Selecciona Barras, Horizontal, Área o Dona arriba.
          </p>
        </div>
      )}

      {/* Top-Left Interactive Datum Telemetry Readout (solid rgba, zero backdrop-blur) */}
      <div
        className={`pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-xl border border-slate-200/90 bg-white/95 shadow-sm ${
          activeDatum ? 'max-w-[240px] px-3 py-2' : 'max-w-[calc(100%-20px)] px-2.5 py-1'
        }`}
      >
        {activeDatum ? (
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold text-[#0284C7] truncate">
                {activeDatum.label}
              </span>
              {activeDatum.alert && (
                <span className="font-mono text-[10px] font-bold text-[#DC2626] uppercase">
                  Excedido
                </span>
              )}
            </div>
            <div className="text-xs font-bold text-[#0F2942] truncate">
              {activeDatum.fullLabel}
            </div>
            <div className="mt-1 space-y-0.5 text-[11px] tabular-nums">
              {showPrimary && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#475569]">{primaryLabel}:</span>
                  <span className="font-mono font-bold text-[#0F2942]">
                    {formatValue(activeDatum.primaryValue)}
                  </span>
                </div>
              )}
              {showSecondary &&
                secondaryLabel &&
                typeof activeDatum.secondaryValue === 'number' && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[#475569]">{secondaryLabel}:</span>
                    <span
                      className={`font-mono font-bold ${
                        activeDatum.alert ? 'text-[#DC2626]' : 'text-[#0284C7]'
                      }`}
                    >
                      {formatValue(activeDatum.secondaryValue)}
                    </span>
                  </div>
                )}
            </div>
          </div>
        ) : (
          <div className="text-[10.5px] text-[#475569] whitespace-nowrap truncate">
            <span className="font-bold text-[#0F2942]">Escena 3D</span> · Arrastra o toca una columna
          </div>
        )}
      </div>

      {/* Slim Single-Row Collapsible Bottom Dock (<= 15% footprint, zero backdrop-filter) */}
      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[96%]">
        <button
          type="button"
          onClick={() => {
            userToggledDockRef.current = true;
            setDockCollapsed((v) => !v);
          }}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-[#0F2942] shadow-sm hover:bg-slate-50 whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3 w-3 text-[#0284C7]" />
              Controles 3D
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3 text-[#0284C7]" />
              Ocultar controles
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex flex-nowrap items-center gap-1 overflow-x-auto max-w-full rounded-xl border border-slate-200/90 bg-white/95 px-1.5 py-1 shadow-md">
            {(
              [
                { id: 'iso', label: isCompactStage ? 'Iso' : 'Isométrica', icon: Box },
                { id: 'front', label: isCompactStage ? 'Frente' : 'Frontal', icon: Eye },
                { id: 'top', label: 'Planta', icon: Maximize2 },
              ] as const
            ).map((p) => {
              const Icon = p.icon;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setCameraPreset(p.id);
                    controllerRef.current?.applyPreset(p.id);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    cameraPreset === p.id
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F2942]'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  {p.label}
                </button>
              );
            })}

            <span className="h-3.5 w-px bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setReliefGain((g) => (g > 1.05 ? 1.0 : 1.32))}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                reliefGain > 1.05
                  ? 'bg-[#E0F2FE] text-[#0F2942]'
                  : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F2942]'
              }`}
              title="Realzar altura de columnas 3D"
            >
              <Layers className="h-3 w-3 text-[#0284C7] shrink-0" />
              {reliefGain > 1.05 ? '+32%' : '1:1'}
            </button>

            <button
              type="button"
              onClick={() => {
                setCameraPreset('iso');
                controllerRef.current?.applyPreset('iso');
              }}
              className="inline-flex items-center justify-center rounded-lg p-1 text-[#475569] hover:bg-slate-100 hover:text-[#0F2942] shrink-0"
              title="Restablecer cámara 3D"
              aria-label="Restablecer cámara 3D"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
