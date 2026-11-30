import {
  CALIDAD_MODERADA_FOTO_CAMPO,
  MAX_DIM_FOTO_CAMPO_PX,
  OBJETIVO_MAX_BYTES_FOTO_CAMPO,
  calcularDimensionesObjetivo,
} from '../domain';
import type { GeoPoint, GpsFotoMeta } from '../types/domain';
import { latLonToUtm19N } from './geodesy';

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
}

export interface CompressedFieldPhotoResult {
  dataUrl: string;
  previewDataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

async function decodeImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fallback below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('El archivo seleccionado no es una imagen válida.'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function renderCanvasDataUrl(
  source: { draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void },
  width: number,
  height: number,
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el compresor de imagen.');
  }
  source.draw(ctx, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressFieldPhoto(
  file: File,
  options: {
    maxDim?: number;
    quality?: number;
    targetMaxBytes?: number;
    previewMaxDim?: number;
  } = {}
): Promise<CompressedFieldPhotoResult> {
  const maxDim = options.maxDim ?? MAX_DIM_FOTO_CAMPO_PX;
  const baseQuality = options.quality ?? CALIDAD_MODERADA_FOTO_CAMPO;
  const targetMaxBytes = options.targetMaxBytes ?? OBJETIVO_MAX_BYTES_FOTO_CAMPO;
  const previewMaxDim = options.previewMaxDim ?? 320;

  const source = await decodeImageSource(file);
  try {
    const { ancho: width, alto: height } = calcularDimensionesObjetivo(
      source.width,
      source.height,
      maxDim
    );

    const qualities = [baseQuality, Math.max(0.58, baseQuality - 0.12), 0.5];
    let dataUrl = renderCanvasDataUrl(source, width, height, qualities[0]);
    let compressedBytes = estimateDataUrlBytes(dataUrl);

    for (let i = 1; i < qualities.length && compressedBytes > targetMaxBytes; i += 1) {
      dataUrl = renderCanvasDataUrl(source, width, height, qualities[i]);
      compressedBytes = estimateDataUrlBytes(dataUrl);
    }

    const previewDims = calcularDimensionesObjetivo(width, height, previewMaxDim);
    const previewDataUrl = renderCanvasDataUrl(
      source,
      previewDims.ancho,
      previewDims.alto,
      0.65
    );

    return {
      dataUrl,
      previewDataUrl,
      mimeType: 'image/jpeg',
      width,
      height,
      originalBytes: file.size || compressedBytes,
      compressedBytes,
    };
  } finally {
    source.cleanup();
  }
}

export async function compressImageFast(
  file: File,
  options: { maxDim?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  const maxDim = options.maxDim ?? 1080;
  const quality = options.quality ?? 0.78;

  if (file.type === 'application/pdf') {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el archivo PDF.'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
    return { dataUrl, mimeType: 'application/pdf' };
  }

  const source = await decodeImageSource(file);
  try {
    const { ancho, alto } = calcularDimensionesObjetivo(source.width, source.height, maxDim);
    const dataUrl = renderCanvasDataUrl(source, ancho, alto, quality);
    return {
      dataUrl,
      mimeType: 'image/jpeg',
    };
  } finally {
    source.cleanup();
  }
}

export async function compressPhotoDataUrl(
  file: File,
  maxDim = MAX_DIM_FOTO_CAMPO_PX,
  quality = CALIDAD_MODERADA_FOTO_CAMPO
): Promise<string> {
  const { dataUrl } = await compressImageFast(file, { maxDim, quality });
  return dataUrl;
}

export async function capturarGpsParaFoto(options: {
  liveGpsPoint?: GeoPoint | null;
  fallbackCentroid?: GeoPoint | null;
  timeoutMs?: number;
} = {}): Promise<GpsFotoMeta> {
  const { liveGpsPoint, fallbackCentroid, timeoutMs = 3500 } = options;

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: timeoutMs,
          maximumAge: 15_000,
        });
      });
      const utm = latLonToUtm19N(
        pos.coords.latitude,
        pos.coords.longitude,
        pos.coords.altitude ?? 15
      );
      return {
        lat: utm.lat,
        lon: utm.lon,
        easting: utm.easting,
        northing: utm.northing,
        zone: utm.zone,
        precisionM: Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : undefined,
        fuente: 'gps_dispositivo',
      };
    } catch {
      // Fallback below
    }
  }

  if (liveGpsPoint && Number.isFinite(liveGpsPoint.lat) && Number.isFinite(liveGpsPoint.lon)) {
    return {
      lat: liveGpsPoint.lat,
      lon: liveGpsPoint.lon,
      easting: liveGpsPoint.easting,
      northing: liveGpsPoint.northing,
      zone: liveGpsPoint.zone,
      fuente: 'gps_vivo',
    };
  }

  if (fallbackCentroid && Number.isFinite(fallbackCentroid.lat) && Number.isFinite(fallbackCentroid.lon)) {
    return {
      lat: fallbackCentroid.lat,
      lon: fallbackCentroid.lon,
      easting: fallbackCentroid.easting,
      northing: fallbackCentroid.northing,
      zone: fallbackCentroid.zone,
      fuente: 'centroide_predio',
    };
  }

  return {
    lat: 0,
    lon: 0,
    fuente: 'sin_gps',
  };
}
