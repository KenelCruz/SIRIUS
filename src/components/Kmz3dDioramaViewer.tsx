import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  Building2,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Eye,
  Grid3X3,
  Layers,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Mountain,
  RotateCcw,
  Satellite,
  Trees,
} from 'lucide-react';
import type { DioramaBiome, DioramaEntornoMapa } from '../types/diorama';
import type { AreaUnit, GeoPoint, KmzFeature } from '../types/geodesy';
import {
  buildGeoreferencedMapTexture,
  consultarEntornoDioramaMapa,
} from '../services/dioramaEntornoService';
import {
  buildBiomeVegetationInstanced,
  createDioramaContactShadowTexture,
  buildDrapedPolygonMesh,
  buildExtendedSurroundingTerrain,
  buildExtrudedBuildingFootprint,
  buildGnssRoverBeacon,
  buildKmzLinderoFence,
  buildSurveyMonument,
  buildTerrainRibbonMesh,
  buildTopographicPolygonSlab,
  buildUtilityPoleMarker,
  createBiomeTerrainTexture,
  createStrataSideTexture,
} from '../utils/dioramaMeshes';
import { formatArea, formatPerimeter } from '../utils/geodesy';
import { buildKml3dSceneModel, type ScenePoint3D } from '../utils/kml3dGeometry';

type CameraPreset = 'iso' | 'top' | 'profile';
type DioramaVisualStyle = 'satelite' | 'osm' | 'realista' | 'hipsometrico' | 'cad';

const BIOME_LABEL_ES: Record<DioramaBiome, string> = {
  costero: 'Costero',
  montana: 'Montaña',
  urbano: 'Urbano',
  rural: 'Rural',
};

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

  const [showWireframeBox, setShowWireframeBox] = useState(false);
  const [showVegetation, setShowVegetation] = useState(true);
  const [showSurrounding, setShowSurrounding] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [visualStyle, setVisualStyle] = useState<DioramaVisualStyle>('satelite');
  const [verticalGain, setVerticalGain] = useState<number>(1.0);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [showMapCalibrator, setShowMapCalibrator] = useState<boolean>(false);
  const [satOffsetMeters, setSatOffsetMeters] = useState<{ east: number; north: number }>({
    east: 0,
    north: 0,
  });
  const satOffsetRef = useRef(satOffsetMeters);
  satOffsetRef.current = satOffsetMeters;
  const [hoveredVertexIdx, setHoveredVertexIdx] = useState<number | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const [entornoMapa, setEntornoMapa] = useState<DioramaEntornoMapa | null>(null);
  const [isLoadingEntorno, setIsLoadingEntorno] = useState(false);

  // Screen-space projected label coordinates for selected vertex & GNSS beacon
  const activeTagRef = useRef<HTMLDivElement>(null);
  const gpsTagRef = useRef<HTMLDivElement>(null);

  // Preserve camera orientation across async entorno updates for the same parcel location
  const cameraCacheRef = useRef<{
    locKey: string;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);

  const baseModel = useMemo(
    () => buildKml3dSceneModel(features, centroid, liveGpsPoint, null),
    [features, centroid, liveGpsPoint]
  );

  // Fetch real OpenStreetMap context + DEM relief matching the exact 3D ground extent
  useEffect(() => {
    let cancelled = false;
    setEntornoMapa(null);
    setIsLoadingEntorno(true);
    const spanM = Math.max(180, Math.round(baseModel.stats.spanMeters * 1.55));
    const queryLat = (baseModel.groundExtent.minLat + baseModel.groundExtent.maxLat) / 2;
    const queryLon = (baseModel.groundExtent.minLon + baseModel.groundExtent.maxLon) / 2;
    consultarEntornoDioramaMapa({
      lat: queryLat,
      lon: queryLon,
      spanM,
    })
      .then((res) => {
        if (!cancelled && res) {
          setEntornoMapa(res);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingEntorno(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    baseModel.groundExtent.minLat,
    baseModel.groundExtent.maxLat,
    baseModel.groundExtent.minLon,
    baseModel.groundExtent.maxLon,
    baseModel.stats.spanMeters,
  ]);

  const sceneModel = useMemo(
    () => buildKml3dSceneModel(features, centroid, liveGpsPoint, entornoMapa),
    [features, centroid, liveGpsPoint, entornoMapa]
  );

  const controllerRef = useRef<{
    requestRender: () => void;
    applyPreset: (preset: CameraPreset) => void;
    focusVertex: (vIdx: number) => void;
    setBoxVisible: (visible: boolean) => void;
    setVegVisible: (visible: boolean) => void;
    setSurroundingVisible: (visible: boolean) => void;
    setVisualStyle: (style: DioramaVisualStyle) => void;
    setVerticalGain: (gain: number) => void;
    updateSelectedVisuals: (vIdx: number) => void;
    updateMapOffset: (eastM: number, northM: number) => void;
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
    controllerRef.current?.setSurroundingVisible(showSurrounding);
    controllerRef.current?.requestRender();
  }, [showSurrounding]);

  useEffect(() => {
    controllerRef.current?.setVisualStyle(visualStyle);
    controllerRef.current?.requestRender();
  }, [visualStyle]);

  useEffect(() => {
    controllerRef.current?.setVerticalGain(verticalGain);
    controllerRef.current?.requestRender();
  }, [verticalGain]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      controllerRef.current?.updateMapOffset(satOffsetMeters.east, satOffsetMeters.north);
    }, 140);
    return () => window.clearTimeout(timer);
  }, [satOffsetMeters]);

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
    renderer.toneMappingExposure = 1.04;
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
    const bgHex =
      sceneModel.biome === 'costero'
        ? 0xe8f3fa
        : sceneModel.biome === 'montana'
        ? 0xe9f0f7
        : 0xeef4fa;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.022);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 180);
    const spanRadius = Math.max(sceneModel.bbox.width, sceneModel.bbox.depth, 4.5);
    const isoDist = spanRadius * 1.92;
    const defaultTarget = new THREE.Vector3(
      sceneModel.bbox.centerX,
      0.24,
      sceneModel.bbox.centerZ
    );
    const defaultCamPos = new THREE.Vector3(
      defaultTarget.x + isoDist * 0.78,
      isoDist * 0.44,
      defaultTarget.z + isoDist * 0.78
    );

    const locKey = `${parcelCode}:${centroid.lat.toFixed(5)}:${centroid.lon.toFixed(5)}:${features.length}`;
    const savedCam = cameraCacheRef.current;
    if (savedCam && savedCam.locKey === locKey) {
      camera.position.copy(savedCam.pos);
    } else {
      camera.position.copy(defaultCamPos);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    if (savedCam && savedCam.locKey === locKey) {
      controls.target.copy(savedCam.target);
    } else {
      controls.target.copy(defaultTarget);
    }
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.8;
    controls.maxDistance = 36;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minPolarAngle = 0.08;
    controls.update();

    // Three-point Surveying Studio Lighting
    const hemi = new THREE.HemisphereLight(0xdceeff, 0x64748b, 0.76);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.0);
    keyLight.position.set(12, 18, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 55;
    const shadowHalf = Math.max(9, sceneModel.groundExtent.width * 0.58);
    keyLight.shadow.camera.left = -shadowHalf;
    keyLight.shadow.camera.right = shadowHalf;
    keyLight.shadow.camera.top = shadowHalf;
    keyLight.shadow.camera.bottom = -shadowHalf;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.45);
    rimLight.position.set(-10, 7, -9);
    scene.add(rimLight);

    // Subtle outer studio floor plane beneath the sculpted maquette block
    const studioFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({
        color: 0xe2ebf4,
        roughness: 0.96,
        metalness: 0.0,
      })
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -0.66;
    studioFloor.receiveShadow = true;
    scene.add(studioFloor);

    // Procedural Biome, Strata, Satellite & OSM Materials
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    const biomeTex = createBiomeTerrainTexture(sceneModel.biome);
    biomeTex.anisotropy = maxAniso;
    const strataTex = createStrataSideTexture();
    strataTex.anisotropy = maxAniso;
    const contactShadowTex = createDioramaContactShadowTexture();

    const biomeMat = new THREE.MeshStandardMaterial({
      map: biomeTex,
      roughness: 0.86,
      metalness: 0.02,
    });
    const sateliteSurroundMat = new THREE.MeshStandardMaterial({
      map: biomeTex,
      color: 0xdbe4ee,
      roughness: 0.9,
      metalness: 0.01,
    });
    const sateliteParcelMat = new THREE.MeshStandardMaterial({
      map: biomeTex,
      color: 0xffffff,
      roughness: 0.8,
      metalness: 0.03,
    });
    const osmSurroundMat = new THREE.MeshStandardMaterial({
      map: biomeTex,
      color: 0xf8fafc,
      roughness: 0.88,
      metalness: 0.01,
    });
    const osmParcelMat = new THREE.MeshStandardMaterial({
      map: biomeTex,
      color: 0xe0f2fe,
      roughness: 0.82,
      metalness: 0.02,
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
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    // Vertically scaled world container (terrain + KMZ polygons/roads/buildings + OSM context)
    const dioramaGroup = new THREE.Group();

    // 1. Extended Continuous Georeferenced Surrounding Terrain Mesh
    const extendedTerrain = buildExtendedSurroundingTerrain(
      sceneModel.groundExtent,
      sceneModel.heightAt,
      biomeMat,
      sideMat,
      50
    );
    dioramaGroup.add(extendedTerrain);

    // 2. Replicated KMZ Parts (Parcela, Edificaciones, Agua, Vegetación, Vías, Linderos)
    const kmzBldgWallMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.72,
      metalness: 0.06,
    });
    const kmzBldgRoofMat = new THREE.MeshStandardMaterial({
      color: 0x0f2942,
      roughness: 0.55,
      metalness: 0.18,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.14,
      roughness: 0.15,
      metalness: 0.28,
      transparent: true,
      opacity: 0.88,
    });
    const kmzVegMat = new THREE.MeshStandardMaterial({
      color: 0x2e6f40,
      roughness: 0.86,
      metalness: 0.02,
    });
    const kmzRoadMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.85,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    const parcelPolygons = sceneModel.polygons.filter((p) => p.partRole === 'parcela');
    const kmzBuildings = sceneModel.polygons.filter((p) => p.partRole === 'edificacion');
    const kmzWaters = sceneModel.polygons.filter((p) => p.partRole === 'agua');
    const kmzVegAreas = sceneModel.polygons.filter((p) => p.partRole === 'vegetacion');

    if (parcelPolygons.length > 0) {
      parcelPolygons.forEach((poly, idx) => {
        const slab = buildTopographicPolygonSlab(
          poly.uniqueVertices,
          sceneModel.heightAt,
          sceneModel.groundExtent,
          idx === 0 ? biomeMat : kmzVegMat,
          sideMat,
          0.012
        );
        dioramaGroup.add(slab);
      });
    } else if (sceneModel.polygons.length === 0) {
      // Corridor base slab when KMZ only contains roads/lines/points
      const { minX, maxX, minZ, maxZ } = sceneModel.bbox;
      const pad = 0.55;
      const rectRing: ScenePoint3D[] = [
        { x: minX - pad, z: minZ - pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 0, isClosingDuplicate: false },
        { x: maxX + pad, z: minZ - pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 1, isClosingDuplicate: false },
        { x: maxX + pad, z: maxZ + pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 2, isClosingDuplicate: false },
        { x: minX - pad, z: maxZ + pad, y: 0.34, elevM: centroid.elev, point: centroid, vertexIndex: 3, isClosingDuplicate: false },
      ];
      const slab = buildTopographicPolygonSlab(
        rectRing,
        sceneModel.heightAt,
        sceneModel.groundExtent,
        biomeMat,
        sideMat,
        0.012
      );
      dioramaGroup.add(slab);
    }

    kmzVegAreas.forEach((vp) => {
      const mesh = buildDrapedPolygonMesh(vp.uniqueVertices, sceneModel.heightAt, 0.018, kmzVegMat);
      if (mesh) dioramaGroup.add(mesh);
    });

    kmzWaters.forEach((wp) => {
      const mesh = buildDrapedPolygonMesh(wp.uniqueVertices, sceneModel.heightAt, 0.02, waterMat);
      if (mesh) dioramaGroup.add(mesh);
    });

    kmzBuildings.forEach((bp) => {
      const minBaseY = bp.uniqueVertices.reduce(
        (acc, v) => Math.min(acc, sceneModel.heightAt(v.x, v.z)),
        Infinity
      );
      const bGroup = buildExtrudedBuildingFootprint(
        bp.uniqueVertices,
        Number.isFinite(minBaseY) ? minBaseY + 0.014 : 0.35,
        bp.extrudeHeightUnits || 0.55,
        kmzBldgWallMat,
        kmzBldgRoofMat,
        true
      );
      dioramaGroup.add(bGroup);
    });

    // KMZ Boundary Tubes for primary parcels (draped flush to avoid perspective parallax)
    parcelPolygons.forEach((poly, pIdx) => {
      const pts: THREE.Vector3[] = [];
      poly.uniqueVertices.forEach((v, idx) => {
        const next = poly.uniqueVertices[(idx + 1) % poly.uniqueVertices.length];
        for (let s = 0; s < 6; s++) {
          const t = s / 6;
          const x = v.x + (next.x - v.x) * t;
          const z = v.z + (next.z - v.z) * t;
          pts.push(new THREE.Vector3(x, sceneModel.heightAt(x, z) + 0.028, z));
        }
      });
      if (pts.length > 0) pts.push(pts[0].clone());
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.05);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(24, pts.length * 2), pIdx === 0 ? 0.024 : 0.018, 6, true),
        new THREE.MeshStandardMaterial({
          color: pIdx === 0 ? 0x38bdf8 : 0x0284c7,
          emissive: 0x0284c7,
          emissiveIntensity: 0.42,
          roughness: 0.28,
          metalness: 0.35,
        })
      );
      dioramaGroup.add(tube);
    });

    // KMZ Lines (Vías, Ríos/Canales, Linderos)
    sceneModel.lines.forEach((line) => {
      if (line.vertices.length < 2) return;
      if (line.partRole === 'agua') {
        const river = buildTerrainRibbonMesh(
          line.vertices,
          0.26,
          sceneModel.heightAt,
          0.02,
          waterMat
        );
        if (river) dioramaGroup.add(river);
      } else if (line.partRole === 'lindero') {
        dioramaGroup.add(buildKmzLinderoFence(line.vertices, sceneModel.heightAt));
      } else {
        const road = buildTerrainRibbonMesh(
          line.vertices,
          0.3,
          sceneModel.heightAt,
          0.018,
          kmzRoadMat
        );
        if (road) dioramaGroup.add(road);
        // Amber survey trajectory centerline on KMZ road
        const pts = line.vertices.map(
          (v) => new THREE.Vector3(v.x, sceneModel.heightAt(v.x, v.z) + 0.034, v.z)
        );
        const curve = new THREE.CatmullRomCurve3(pts, false);
        const centerline = new THREE.Mesh(
          new THREE.TubeGeometry(curve, Math.max(12, pts.length * 3), 0.016, 6, false),
          new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            emissive: 0xd97706,
            emissiveIntensity: 0.35,
            roughness: 0.3,
          })
        );
        dioramaGroup.add(centerline);
      }
    });

    // 3. Real OpenStreetMap Surrounding Environment (Buildings, Streets, Waterways)
    const surroundingGroup = new THREE.Group();
    const osmRoadsGroup = new THREE.Group();
    const osmBldgWallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.76,
      metalness: 0.04,
    });
    const osmBldgRoofMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.68,
      metalness: 0.14,
    });
    const osmPrimaryRoadMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const osmSecondaryRoadMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    sceneModel.surroundingWaters.forEach((w) => {
      if (w.kind === 'polygon') {
        const polyWater = buildDrapedPolygonMesh(w.points, sceneModel.heightAt, 0.022, waterMat);
        if (polyWater) surroundingGroup.add(polyWater);
      } else {
        const lineWater = buildTerrainRibbonMesh(w.points, 0.18, sceneModel.heightAt, 0.022, waterMat);
        if (lineWater) surroundingGroup.add(lineWater);
      }
    });

    sceneModel.surroundingRoads.forEach((r) => {
      const isMajor = /motorway|trunk|primary|secondary/.test(r.highway);
      const ribbon = buildTerrainRibbonMesh(
        r.points,
        r.widthUnits,
        sceneModel.heightAt,
        isMajor ? 0.026 : 0.022,
        isMajor ? osmPrimaryRoadMat : osmSecondaryRoadMat
      );
      if (ribbon) osmRoadsGroup.add(ribbon);
    });
    surroundingGroup.add(osmRoadsGroup);

    sceneModel.surroundingBuildings.forEach((b) => {
      const cx = b.ring.reduce((acc, p) => acc + p.x, 0) / b.ring.length;
      const cz = b.ring.reduce((acc, p) => acc + p.z, 0) / b.ring.length;
      const parcelLift =
        parcelPolygons.length > 0 && sceneModel.isInsidePrimaryPolygon(cx, cz) ? 0.014 : 0;
      const bMesh = buildExtrudedBuildingFootprint(
        b.ring,
        b.baseY + parcelLift,
        b.heightUnits,
        osmBldgWallMat,
        osmBldgRoofMat,
        false
      );
      surroundingGroup.add(bMesh);
    });

    // Subtle cadastral neighbor outlines fallback only when no real OSM features exist
    if (
      sceneModel.surroundingBuildings.length === 0 &&
      sceneModel.surroundingRoads.length === 0
    ) {
      const neighborEdgeMat = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.3,
      });
      sceneModel.neighborParcels.forEach((nbr) => {
        const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(nbr.w, 0.01, nbr.d));
        const wire = new THREE.LineSegments(edges, neighborEdgeMat);
        const ny = sceneModel.heightAt(nbr.x, nbr.z) + 0.012;
        wire.position.set(nbr.x, ny, nbr.z);
        wire.rotation.y = nbr.rotY;
        surroundingGroup.add(wire);
      });
    }

    surroundingGroup.visible = showSurrounding;
    dioramaGroup.add(surroundingGroup);

    // Biome-Matched Instanced Vegetation (Parcel + OSM Green Zones + Biome Surroundings)
    const vegGroup = buildBiomeVegetationInstanced(sceneModel, showSurrounding);
    if (vegGroup) {
      vegGroup.visible = showVegetation;
      dioramaGroup.add(vegGroup);
    }

    scene.add(dioramaGroup);

    // 4. Crisp 3D Surveying Wireframe Bounding Cage
    const cageGroup = new THREE.Group();
    const { minX, maxX, minZ, maxZ, minY, maxY } = sceneModel.bbox;
    const cageW = maxX - minX + 0.24;
    const cageD = maxZ - minZ + 0.24;
    const cageH = Math.max(1.25, maxY - minY + 0.25);
    const cageCenterY = minY + cageH * 0.5;
    const wireframeMesh = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(cageW, cageH, cageD)),
      new THREE.LineBasicMaterial({
        color: 0x0284c7,
        transparent: true,
        opacity: 0.82,
      })
    );
    wireframeMesh.position.set(sceneModel.bbox.centerX, cageCenterY, sceneModel.bbox.centerZ);
    cageGroup.add(wireframeMesh);

    const topRectPts = [
      new THREE.Vector3(minX - 0.12, minY + cageH, minZ - 0.12),
      new THREE.Vector3(maxX + 0.12, minY + cageH, minZ - 0.12),
      new THREE.Vector3(maxX + 0.12, minY + cageH, maxZ + 0.12),
      new THREE.Vector3(minX - 0.12, minY + cageH, maxZ + 0.12),
      new THREE.Vector3(minX - 0.12, minY + cageH, minZ - 0.12),
    ];
    cageGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(topRectPts),
        new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.9 })
      )
    );
    cageGroup.visible = showWireframeBox;
    scene.add(cageGroup);

    // 5. Unstretched Vertical Anchors (Boundary Monuments, Utility Poles, GNSS Rover)
    const hitTargets: THREE.Object3D[] = [];
    const monumentRefs = new Map<
      number,
      { cap: THREE.Mesh; ring: THREE.Mesh; pole: THREE.Mesh }
    >();
    const verticalAnchors: Array<{ obj: THREE.Object3D; baseY: number; extraLift: number }> = [];

    let minVertSpacing = Infinity;
    for (let i = 0; i < sceneModel.primaryVertices.length; i++) {
      const a = sceneModel.primaryVertices[i];
      const b = sceneModel.primaryVertices[(i + 1) % sceneModel.primaryVertices.length];
      if (sceneModel.primaryVertices.length > 1) {
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (d > 1e-4 && d < minVertSpacing) minVertSpacing = d;
      }
    }
    const denseVertices = sceneModel.primaryVertices.length > 10 || minVertSpacing < 0.85;
    const monScale = denseVertices
      ? Math.max(0.45, Math.min(0.82, minVertSpacing * 0.72))
      : 1.0;

    sceneModel.primaryVertices.forEach((v) => {
      const isSelected = v.vertexIndex === selectedVertexRef.current;
      const mon = buildSurveyMonument(
        v.vertexIndex,
        isSelected,
        hitTargets,
        monumentRefs,
        monScale,
        !denseVertices
      );
      mon.position.set(v.x, v.y + 0.016, v.z);
      scene.add(mon);
      verticalAnchors.push({ obj: mon, baseY: v.y, extraLift: 0.016 });
    });

    sceneModel.markers.forEach((m) => {
      if (m.partRole === 'vegetacion') return;
      if (m.partRole === 'lindero') {
        const pole = buildUtilityPoleMarker();
        pole.position.set(m.point.x, m.point.y + 0.015, m.point.z);
        scene.add(pole);
        verticalAnchors.push({ obj: pole, baseY: m.point.y, extraLift: 0.015 });
      } else {
        const beacon = buildGnssRoverBeacon(false);
        beacon.scale.setScalar(0.82);
        beacon.position.set(m.point.x, m.point.y + 0.016, m.point.z);
        scene.add(beacon);
        verticalAnchors.push({ obj: beacon, baseY: m.point.y, extraLift: 0.016 });
      }
    });

    const roverPos = sceneModel.liveGpsScenePoint ?? {
      x: sceneModel.bbox.centerX,
      z: sceneModel.bbox.centerZ,
      y: sceneModel.heightAt(sceneModel.bbox.centerX, sceneModel.bbox.centerZ),
    };
    const centralBeacon = buildGnssRoverBeacon(Boolean(sceneModel.liveGpsScenePoint));
    centralBeacon.position.set(roverPos.x, roverPos.y + 0.016, roverPos.z);
    scene.add(centralBeacon);
    verticalAnchors.push({ obj: centralBeacon, baseY: roverPos.y, extraLift: 0.016 });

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
    roverShadow.position.set(roverPos.x, roverPos.y + 0.022, roverPos.z);
    scene.add(roverShadow);
    verticalAnchors.push({ obj: roverShadow, baseY: roverPos.y, extraLift: 0.022 });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Damped Camera & Terrain Vertical Gain State
    let tweenActive = false;
    let targetVerticalGain = verticalGain;
    let currentVerticalGain = verticalGain;
    let activeStyle: DioramaVisualStyle = visualStyle;
    let sateliteTex: THREE.CanvasTexture | null = null;
    let osmTex: THREE.CanvasTexture | null = null;

    const applyVisualStyle = (style: DioramaVisualStyle) => {
      activeStyle = style;
      dioramaGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.userData?.role === 'topSurface') {
          const isParcel = Boolean(obj.userData.isParcel);
          if (style === 'hipsometrico') {
            obj.material = hypsoMat;
          } else if (style === 'cad') {
            obj.material = cadSurfaceMat;
          } else if (style === 'satelite') {
            obj.material = isParcel ? sateliteParcelMat : sateliteSurroundMat;
          } else if (style === 'osm') {
            obj.material = isParcel ? osmParcelMat : osmSurroundMat;
          } else {
            obj.material = (obj.userData.defaultMat as THREE.Material) || biomeMat;
          }
        } else if (obj instanceof THREE.LineSegments && obj.userData?.role === 'cadWire') {
          obj.visible = style === 'cad';
        }
      });
      if (vegGroup) {
        vegGroup.visible = showVegetation && style !== 'cad';
      }
      // Satellite & OSM tile textures already display paved street networks sharply;
      // render procedural 3D road ribbons in Bioma, Relieve & CAD architectural modes.
      osmRoadsGroup.visible = style !== 'satelite' && style !== 'osm';
      osmBldgWallMat.opacity = style === 'cad' ? 0.35 : style === 'osm' ? 0.88 : 1;
      osmBldgWallMat.transparent = style === 'cad' || style === 'osm';
    };
    applyVisualStyle(activeStyle);

    // Stream georeferenced Satellite & OSM stitched map textures asynchronously (supports fine calibration offset)
    let texturesDisposed = false;
    let mapOffsetGen = 0;

    const loadGeoreferencedTextures = (eastM: number, northM: number) => {
      const gen = ++mapOffsetGen;
      const centerLat = (sceneModel.groundExtent.minLat + sceneModel.groundExtent.maxLat) / 2;
      const dLat = northM / 111132;
      const dLon = eastM / (111320 * Math.max(0.2, Math.cos((centerLat * Math.PI) / 180)));
      const boundsGeo = {
        minLat: sceneModel.groundExtent.minLat - dLat,
        maxLat: sceneModel.groundExtent.maxLat - dLat,
        minLon: sceneModel.groundExtent.minLon - dLon,
        maxLon: sceneModel.groundExtent.maxLon - dLon,
      };

      buildGeoreferencedMapTexture({
        layer: 'satelite',
        boundsGeo,
        outputSize: 1024,
        maxAnisotropy: maxAniso,
      }).then((tex) => {
        if (!tex) return;
        if (texturesDisposed || gen !== mapOffsetGen) {
          tex.dispose();
          return;
        }
        const prev = sateliteTex;
        sateliteTex = tex;
        sateliteSurroundMat.map = tex;
        sateliteSurroundMat.needsUpdate = true;
        sateliteParcelMat.map = tex;
        sateliteParcelMat.needsUpdate = true;
        if (prev && prev !== tex) prev.dispose();
        requestRender();
      });

      buildGeoreferencedMapTexture({
        layer: 'osm',
        boundsGeo,
        outputSize: 1024,
        maxAnisotropy: maxAniso,
      }).then((tex) => {
        if (!tex) return;
        if (texturesDisposed || gen !== mapOffsetGen) {
          tex.dispose();
          return;
        }
        const prev = osmTex;
        osmTex = tex;
        osmSurroundMat.map = tex;
        osmSurroundMat.needsUpdate = true;
        osmParcelMat.map = tex;
        osmParcelMat.needsUpdate = true;
        if (prev && prev !== tex) prev.dispose();
        requestRender();
      });
    };

    loadGeoreferencedTextures(satOffsetRef.current.east, satOffsetRef.current.north);

    const applyPreset = (preset: CameraPreset) => {
      const cx = sceneModel.bbox.centerX;
      const cz = sceneModel.bbox.centerZ;
      const r = Math.max(sceneModel.bbox.width, sceneModel.bbox.depth, 4.5);
      _tweenOrbitTarget.set(cx, 0.24, cz);

      if (preset === 'top') {
        _tweenCamTargetPos.set(cx, r * 2.15, cz + 0.35);
      } else if (preset === 'profile') {
        _tweenCamTargetPos.set(cx + r * 1.65, r * 0.38, cz + 0.45);
      } else {
        const d = r * 1.92;
        _tweenCamTargetPos.set(cx + d * 0.78, d * 0.44, cz + d * 0.78);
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

    const updateProjectedCallouts = () => {
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      if (w <= 0 || h <= 0) return;

      const activeV =
        sceneModel.primaryVertices.find((v) => v.vertexIndex === selectedVertexRef.current) ??
        sceneModel.primaryVertices[0];

      if (activeTagRef.current && activeV) {
        _projVec.set(activeV.x, activeV.y * currentVerticalGain + 0.84, activeV.z).project(camera);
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
        _projVec.set(roverPos.x, roverPos.y * currentVerticalGain + 1.26, roverPos.z).project(camera);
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

      if (Math.abs(targetVerticalGain - currentVerticalGain) > 0.004) {
        currentVerticalGain += (targetVerticalGain - currentVerticalGain) * dampAlpha;
        keepAnimating = true;
      } else {
        currentVerticalGain = targetVerticalGain;
      }
      dioramaGroup.scale.y = currentVerticalGain;
      for (let i = 0; i < verticalAnchors.length; i++) {
        const anchor = verticalAnchors[i];
        anchor.obj.position.y = anchor.baseY * currentVerticalGain + anchor.extraLift;
      }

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

      cameraCacheRef.current = {
        locKey,
        pos: camera.position.clone(),
        target: controls.target.clone(),
      };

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
      setSurroundingVisible: (v) => {
        surroundingGroup.visible = v;
      },
      setVisualStyle: applyVisualStyle,
      setVerticalGain: (g) => {
        targetVerticalGain = g;
      },
      updateSelectedVisuals,
      updateMapOffset: (eastM, northM) => {
        loadGeoreferencedTextures(eastM, northM);
      },
    };

    requestRender();

    return () => {
      disposed = true;
      texturesDisposed = true;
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
      sateliteSurroundMat.dispose();
      sateliteParcelMat.dispose();
      osmSurroundMat.dispose();
      osmParcelMat.dispose();
      biomeMat.dispose();
      sideMat.dispose();
      biomeTex.dispose();
      strataTex.dispose();
      contactShadowTex.dispose();
      if (sateliteTex) sateliteTex.dispose();
      if (osmTex) osmTex.dispose();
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

  // SVG 2D Minimap projection coordinates (includes real surrounding OSM roads & buildings)
  const minimapPolys = useMemo(() => {
    const hasOsmContext =
      sceneModel.surroundingBuildings.length > 0 || sceneModel.surroundingRoads.length > 0;
    const { minX, maxX, minZ, maxZ } = hasOsmContext
      ? {
          minX: sceneModel.bbox.minX - sceneModel.bbox.width * 0.45,
          maxX: sceneModel.bbox.maxX + sceneModel.bbox.width * 0.45,
          minZ: sceneModel.bbox.minZ - sceneModel.bbox.depth * 0.45,
          maxZ: sceneModel.bbox.maxZ + sceneModel.bbox.depth * 0.45,
        }
      : sceneModel.bbox;

    const spanX = Math.max(0.5, maxX - minX);
    const spanZ = Math.max(0.5, maxZ - minZ);
    const pad = 16;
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
      hasOsmContext,
      polygons: sceneModel.polygons.map((poly) => ({
        role: poly.partRole,
        pts: poly.uniqueVertices.map((v) => ({ ...mapPt(v.x, v.z), vIdx: v.vertexIndex })),
      })),
      lines: sceneModel.lines.map((line) => ({
        role: line.partRole,
        pts: line.vertices.map((v) => ({ ...mapPt(v.x, v.z), vIdx: v.vertexIndex })),
      })),
      osmBuildings: sceneModel.surroundingBuildings.slice(0, 45).map((b) => ({
        id: b.id,
        pts: b.ring.map((p) => mapPt(p.x, p.z)),
      })),
      osmRoads: sceneModel.surroundingRoads.slice(0, 35).map((r) => ({
        id: r.id,
        pts: r.points.map((p) => mapPt(p.x, p.z)),
      })),
      neighbors: hasOsmContext
        ? []
        : sceneModel.neighborParcels.map((n) => {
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

  const kmzPartsCount =
    sceneModel.polygons.length + sceneModel.lines.length + sceneModel.markers.length;
  const osmPartsCount =
    sceneModel.surroundingBuildings.length +
    sceneModel.surroundingRoads.length +
    sceneModel.surroundingWaters.length;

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

          {/* Top-left Real Parcel + Location Environment Readout */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-[285px] rounded-xl bg-white/95 border border-slate-200/90 px-3 py-2 shadow-sm">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0F2942]">
              <Compass className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
              <span className="truncate">{parcelCode}</span>
              <span className="text-[#94A3B8]">·</span>
              <span className="truncate text-[#0284C7] font-semibold">
                {sceneModel.provinceName}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] text-[#475569] tabular-nums">
              <span>
                Bioma:{' '}
                <strong className="text-[#0F2942]">{BIOME_LABEL_ES[sceneModel.biome]}</strong>
              </span>
              <span>
                Desnivel:{' '}
                <strong className="font-mono text-[#0F2942]">
                  {sceneModel.stats.desnivelM.toFixed(1)} m
                </strong>
              </span>
              {!compact && (
                <span>
                  Partes:{' '}
                  <strong className="font-mono text-[#0284C7]">
                    {kmzPartsCount} KMZ
                    {osmPartsCount > 0 ? ` + ${osmPartsCount} mapa` : isLoadingEntorno ? ' · ...' : ''}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Top-right Visual Style Switcher (Satélite / Mapa OSM / Bioma / Hipsométrico / CAD) */}
          <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white/95 p-0.5 shadow-sm">
            {(
              [
                { id: 'satelite', label: 'Satélite', icon: Satellite },
                { id: 'osm', label: 'Mapa', icon: MapIcon },
                { id: 'realista', label: 'Bioma', icon: Trees },
                { id: 'hipsometrico', label: 'Relieve', icon: Mountain },
                { id: 'cad', label: 'CAD', icon: Grid3X3 },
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

          {/* Unified Collapsible Bottom Control Dock (zero backdrop-filter over WebGL) */}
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
                  onClick={() => setShowSurrounding((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                    showSurrounding
                      ? 'bg-[#0284C7] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                  title="Mostrar/ocultar edificaciones, vías y entorno del mapa"
                >
                  <Building2 className="h-3 w-3" />
                  <span className="hidden md:inline">Entorno</span>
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

                {visualStyle !== 'cad' && (
                  <button
                    type="button"
                    onClick={() => setShowVegetation((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                      showVegetation
                        ? 'bg-[#15803D] text-white'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                    title="Mostrar/ocultar vegetación del bioma"
                  >
                    <Trees className="h-3 w-3" />
                    <span className="hidden md:inline">Veg.</span>
                  </button>
                )}

                {!compact && (visualStyle === 'satelite' || visualStyle === 'osm') && (
                  <button
                    type="button"
                    onClick={() => setShowMapCalibrator((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                      showMapCalibrator ||
                      satOffsetMeters.east !== 0 ||
                      satOffsetMeters.north !== 0
                        ? 'bg-[#0284C7] text-white'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                    title="Calibrar alineación del mapa satélite / OSM frente al lindero KMZ"
                  >
                    <Compass className="h-3 w-3" />
                    <span className="hidden md:inline">
                      Alinear{satOffsetMeters.east !== 0 || satOffsetMeters.north !== 0 ? ' *' : ''}
                    </span>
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

            {!dockCollapsed &&
              showMapCalibrator &&
              !compact &&
              (visualStyle === 'satelite' || visualStyle === 'osm') && (
                <div className="pointer-events-auto mt-1.5 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[10px] shadow-md">
                  <span className="font-bold text-[#0F2942]">Ajuste Satélite/OSM:</span>
                  <div className="inline-flex items-center gap-1 font-mono">
                    <span className="text-[#475569]">E/O:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSatOffsetMeters((p) => ({ ...p, east: Number((p.east - 1).toFixed(1)) }))
                      }
                      className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-100"
                    >
                      -1m
                    </button>
                    <span className="min-w-[40px] text-center font-bold text-[#0F2942]">
                      {satOffsetMeters.east >= 0 ? `+${satOffsetMeters.east}` : satOffsetMeters.east}m
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSatOffsetMeters((p) => ({ ...p, east: Number((p.east + 1).toFixed(1)) }))
                      }
                      className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-100"
                    >
                      +1m
                    </button>
                  </div>
                  <div className="inline-flex items-center gap-1 font-mono">
                    <span className="text-[#475569]">N/S:</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSatOffsetMeters((p) => ({
                          ...p,
                          north: Number((p.north - 1).toFixed(1)),
                        }))
                      }
                      className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-100"
                    >
                      -1m
                    </button>
                    <span className="min-w-[40px] text-center font-bold text-[#0F2942]">
                      {satOffsetMeters.north >= 0
                        ? `+${satOffsetMeters.north}`
                        : satOffsetMeters.north}
                      m
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSatOffsetMeters((p) => ({
                          ...p,
                          north: Number((p.north + 1).toFixed(1)),
                        }))
                      }
                      className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-100"
                    >
                      +1m
                    </button>
                  </div>
                  {(satOffsetMeters.east !== 0 || satOffsetMeters.north !== 0) && (
                    <button
                      type="button"
                      onClick={() => setSatOffsetMeters({ east: 0, north: 0 })}
                      className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-[#0284C7] hover:bg-sky-50"
                    >
                      0m
                    </button>
                  )}
                </div>
              )}
          </div>
        </div>

        {/* Right Surveying Telemetry Rail */}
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
                  <Building2 className="h-4 w-4 text-[#15803D] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[#0F2942]">Contexto Geográfico</div>
                    <div className="text-[11px] text-[#475569] truncate">
                      {liveGpsPoint
                        ? `GPS Campo (${liveGpsPoint.lat.toFixed(4)}, ${liveGpsPoint.lon.toFixed(4)})`
                        : `${sceneModel.provinceName} · ${
                            entornoMapa?.sources.hasOsm
                              ? `${sceneModel.surroundingBuildings.length} edif. / ${sceneModel.surroundingRoads.length} vías`
                              : fileName || 'UTM 19Q'
                          }`}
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

      {/* Bottom 3-Card Surveying Strip */}
      {!compact && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 px-3.5 pb-3.5">
          {/* Card 1: 2D Cadastral Minimap with Real Surrounding Map Context */}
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
                {minimapPolys.osmRoads.map((r) => (
                  <polyline
                    key={r.id}
                    points={r.pts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ')}
                    fill="none"
                    stroke="#94A3B8"
                    strokeWidth={1.6}
                    strokeOpacity={0.55}
                  />
                ))}
                {minimapPolys.osmBuildings.map((b) => (
                  <polygon
                    key={b.id}
                    points={b.pts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ')}
                    fill="#CBD5E1"
                    fillOpacity={0.6}
                    stroke="#64748B"
                    strokeWidth={0.6}
                  />
                ))}
                {minimapPolys.polygons.map((poly, idx) => (
                  <polygon
                    key={`m-poly-${idx}`}
                    points={poly.pts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ')}
                    fill={
                      poly.role === 'edificacion'
                        ? '#0F2942'
                        : poly.role === 'agua'
                        ? '#0EA5E9'
                        : '#0284C7'
                    }
                    fillOpacity={poly.role === 'edificacion' ? 0.48 : 0.22}
                    stroke="#0F2942"
                    strokeWidth={poly.role === 'parcela' ? 1.8 : 1.1}
                  />
                ))}
                {minimapPolys.lines.map((line, idx) => (
                  <polyline
                    key={`m-line-${idx}`}
                    points={line.pts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ')}
                    fill="none"
                    stroke={line.role === 'agua' ? '#0EA5E9' : '#D97706'}
                    strokeWidth={2}
                  />
                ))}
                {(minimapPolys.polygons[0]?.pts ?? minimapPolys.lines[0]?.pts ?? []).map((pt) => {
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
