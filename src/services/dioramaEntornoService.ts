import * as THREE from 'three';
import type { DioramaEntornoMapa, DioramaTileLayer } from '../types/diorama';

const entornoMemoryCache = new Map<string, Promise<DioramaEntornoMapa | null>>();
const tileCanvasCache = new Map<string, Promise<HTMLCanvasElement | null>>();

export async function consultarEntornoDioramaMapa(params: {
  lat: number;
  lon: number;
  spanM: number;
}): Promise<DioramaEntornoMapa | null> {
  if (!Number.isFinite(params.lat) || !Number.isFinite(params.lon)) {
    return null;
  }
  const roundedSpan = Math.max(80, Math.min(2800, Math.round(params.spanM / 50) * 50));
  const key = `${params.lat.toFixed(4)}:${params.lon.toFixed(4)}:${roundedSpan}`;
  const existing = entornoMemoryCache.get(key);
  if (existing) return existing;

  const promise = (async (): Promise<DioramaEntornoMapa | null> => {
    try {
      const qs = new URLSearchParams({
        lat: params.lat.toFixed(6),
        lon: params.lon.toFixed(6),
        spanM: String(roundedSpan),
      });
      const res = await fetch(`/api/diorama/entorno?${qs.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { ok?: boolean; entorno?: DioramaEntornoMapa };
      if (!json?.ok || !json.entorno) return null;
      return json.entorno;
    } catch {
      return null;
    }
  })();

  entornoMemoryCache.set(key, promise);
  return promise;
}

/**
 * Web Mercator fractional tile coordinate helpers (EPSG:3857)
 */
export function latLonToTileFraction(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.051128, Math.min(85.051128, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * n;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

export function elegirZoomParaSpan(spanLatDeg: number, spanLonDeg: number): number {
  const maxSpan = Math.max(spanLatDeg, spanLonDeg, 0.0005);
  // Target ~3.5-4.0 tiles across ground extent (~900-1024px native resolution)
  const rawZoom = Math.round(Math.log2((360 / maxSpan) * 3.8));
  return Math.max(14, Math.min(18, Number.isFinite(rawZoom) ? rawZoom : 17));
}

function loadTileImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      resolve(null);
    }, 6500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export interface GroundBoundsGeo {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

/**
 * Fetches and stitches slippy-map tiles covering exact `boundsGeo` via `/api/diorama/tile`
 * into an accurately georeferenced `THREE.CanvasTexture` (SRGBColorSpace) aligned to XZ bounds.
 */
export async function buildGeoreferencedMapTexture(params: {
  layer: DioramaTileLayer;
  boundsGeo: GroundBoundsGeo;
  outputSize?: number;
  maxAnisotropy?: number;
}): Promise<THREE.CanvasTexture | null> {
  const { layer, boundsGeo, outputSize = 1024, maxAnisotropy = 4 } = params;
  const spanLat = Math.max(0.0004, boundsGeo.maxLat - boundsGeo.minLat);
  const spanLon = Math.max(0.0004, boundsGeo.maxLon - boundsGeo.minLon);

  let zoom = elegirZoomParaSpan(spanLat, spanLon);
  // Step zoom down cleanly if needed so tile grid stays <= 25 tiles (5x5 max)
  while (zoom > 13) {
    const nwCheck = latLonToTileFraction(boundsGeo.maxLat, boundsGeo.minLon, zoom);
    const seCheck = latLonToTileFraction(boundsGeo.minLat, boundsGeo.maxLon, zoom);
    const maxTile = (1 << zoom) - 1;
    const cols = Math.min(maxTile, Math.floor(seCheck.x)) - Math.max(0, Math.floor(nwCheck.x)) + 1;
    const rows = Math.min(maxTile, Math.floor(seCheck.y)) - Math.max(0, Math.floor(nwCheck.y)) + 1;
    if (cols * rows <= 25) break;
    zoom--;
  }

  const cacheKey = `${layer}:${zoom}:${boundsGeo.minLat.toFixed(6)}:${boundsGeo.maxLat.toFixed(
    6
  )}:${boundsGeo.minLon.toFixed(6)}:${boundsGeo.maxLon.toFixed(6)}:${outputSize}`;

  let canvasPromise = tileCanvasCache.get(cacheKey);
  if (!canvasPromise) {
    canvasPromise = (async (): Promise<HTMLCanvasElement | null> => {
      const nw = latLonToTileFraction(boundsGeo.maxLat, boundsGeo.minLon, zoom);
      const se = latLonToTileFraction(boundsGeo.minLat, boundsGeo.maxLon, zoom);

      const maxTile = (1 << zoom) - 1;
      const minTx = Math.max(0, Math.floor(nw.x));
      const maxTx = Math.min(maxTile, Math.floor(se.x));
      const minTy = Math.max(0, Math.floor(nw.y));
      const maxTy = Math.min(maxTile, Math.floor(se.y));

      const tiles: Array<{ tx: number; ty: number; img: HTMLImageElement | null }> = [];
      const fetches: Promise<void>[] = [];

      for (let tx = minTx; tx <= maxTx; tx++) {
        for (let ty = minTy; ty <= maxTy; ty++) {
          const url = `/api/diorama/tile?layer=${layer}&z=${zoom}&x=${tx}&y=${ty}`;
          fetches.push(
            loadTileImage(url).then((img) => {
              tiles.push({ tx, ty, img });
            })
          );
        }
      }

      await Promise.all(fetches);
      const loadedCount = tiles.filter((t) => Boolean(t.img)).length;
      if (loadedCount === 0) return null;

      const stitchW = (maxTx - minTx + 1) * 256;
      const stitchH = (maxTy - minTy + 1) * 256;
      const stitchCanvas = document.createElement('canvas');
      stitchCanvas.width = stitchW;
      stitchCanvas.height = stitchH;
      const sCtx = stitchCanvas.getContext('2d');
      if (!sCtx) return null;

      sCtx.fillStyle = layer === 'satelite' ? '#27422c' : '#e2e8f0';
      sCtx.fillRect(0, 0, stitchW, stitchH);

      for (const tile of tiles) {
        if (!tile.img) continue;
        sCtx.drawImage(tile.img, (tile.tx - minTx) * 256, (tile.ty - minTy) * 256, 256, 256);
      }

      // Crop exact fractional Mercator window onto target square canvas (UV 0..1 matches minLon..maxLon, minLat..maxLat)
      const sx = (nw.x - minTx) * 256;
      const sy = (nw.y - minTy) * 256;
      const sw = Math.max(8, (se.x - nw.x) * 256);
      const sh = Math.max(8, (se.y - nw.y) * 256);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = outputSize;
      outCanvas.height = outputSize;
      const oCtx = outCanvas.getContext('2d');
      if (!oCtx) return null;

      oCtx.imageSmoothingEnabled = true;
      oCtx.imageSmoothingQuality = 'high';
      oCtx.drawImage(stitchCanvas, sx, sy, sw, sh, 0, 0, outputSize, outputSize);
      return outCanvas;
    })();
    tileCanvasCache.set(cacheKey, canvasPromise);
  }

  const canvas = await canvasPromise;
  if (!canvas) {
    tileCanvasCache.delete(cacheKey);
    return null;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}
