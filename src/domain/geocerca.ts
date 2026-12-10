import type {
  EstadoGeocerca,
  GeoPoint,
  KmzFeature,
  RegistroCheckInCampo,
  Ruta,
  RutaTecnico,
} from '../types/domain';
import { formatSantoDomingoAST, haversineMeters, latLonToUtm19N } from '../utils/geodesy';

export const RADIO_TOLERANCIA_PARCELA_DEFAULT_M = 150;
export const RADIO_CERCA_PARCELA_M = 1000;

export interface EvaluacionGeocercaParcela {
  estadoGeocerca: EstadoGeocerca;
  dentroPoligono: boolean;
  distanciaBordeM: number;
  distanciaCentroideM: number;
  utm: {
    easting: number;
    northing: number;
    zone: string;
  };
  etiqueta: string;
  detalle: string;
  registro: RegistroCheckInCampo;
}

/**
 * Ray-casting en WGS84 para determinar si (lat, lon) cae dentro de un anillo cerrado.
 */
export function estaPuntoEnPoligonoWgs84(
  lat: number,
  lon: number,
  ring: Array<Pick<GeoPoint, 'lat' | 'lon'>>
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || ring.length < 3) {
    return false;
  }

  let dentro = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i].lat;
    const xi = ring[i].lon;
    const yj = ring[j].lat;
    const xj = ring[j].lon;

    const intersecta =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersecta) dentro = !dentro;
  }
  return dentro;
}

/**
 * Distancia aproximada en metros desde un punto (pLat, pLon) hasta el segmento [A, B]
 * usando proyección equirectangular local alrededor de la latitud del punto.
 */
export function distanciaPuntoASegmentoMetros(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number
): number {
  if (aLat === bLat && aLon === bLon) {
    return haversineMeters(pLat, pLon, aLat, aLon);
  }

  const rad = Math.PI / 180;
  const latRefRad = pLat * rad;
  const metersPerDegLat = 111132.92;
  const metersPerDegLon = 111412.84 * Math.cos(latRefRad);

  const ax = (aLon - pLon) * metersPerDegLon;
  const ay = (aLat - pLat) * metersPerDegLat;
  const bx = (bLon - pLon) * metersPerDegLon;
  const by = (bLat - pLat) * metersPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0) {
    return Math.hypot(ax, ay);
  }

  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(projX, projY);
}

function distanciaMinimaARingMetros(
  lat: number,
  lon: number,
  points: Array<Pick<GeoPoint, 'lat' | 'lon'>>,
  closed: boolean
): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) return haversineMeters(lat, lon, points[0].lat, points[0].lon);

  let minDist = Infinity;
  for (let i = 0; i < points.length - 1; i += 1) {
    const d = distanciaPuntoASegmentoMetros(
      lat,
      lon,
      points[i].lat,
      points[i].lon,
      points[i + 1].lat,
      points[i + 1].lon
    );
    if (d < minDist) minDist = d;
  }

  if (closed && points.length >= 3) {
    const last = points[points.length - 1];
    const first = points[0];
    if (last.lat !== first.lat || last.lon !== first.lon) {
      const dClose = distanciaPuntoASegmentoMetros(
        lat,
        lon,
        last.lat,
        last.lon,
        first.lat,
        first.lon
      );
      if (dClose < minDist) minDist = dClose;
    }
  }

  return minDist;
}

export function formatearDistanciaGeocerca(metros: number): string {
  if (!Number.isFinite(metros)) return 'N/D';
  if (metros < 1000) return `${Math.round(metros)} m`;
  return `${(metros / 1000).toFixed(2)} km`;
}

/**
 * Evalúa si una coordenada GPS del técnico está dentro del polígono KMZ/GeoJSON de la ruta,
 * en zona de tolerancia cercana o fuera del rango de parcela.
 */
export function evaluarGeocercaParcela(params: {
  lat: number;
  lon: number;
  precisionM?: number;
  ruta?: Pick<Ruta | RutaTecnico, 'centroid' | 'features'> | null;
  radioToleranciaM?: number;
  capturadoEnIso?: string;
}): EvaluacionGeocercaParcela {
  const {
    lat,
    lon,
    precisionM,
    ruta,
    radioToleranciaM = RADIO_TOLERANCIA_PARCELA_DEFAULT_M,
    capturadoEnIso = new Date().toISOString(),
  } = params;

  const utm = latLonToUtm19N(lat, lon, 0);
  const features: KmzFeature[] = ruta?.features ?? [];
  const poligonos = features.filter((f) => f.geometryType === 'Polygon' && f.points.length >= 3);

  let dentroPoligono = false;
  let distanciaBordeM = Infinity;

  if (poligonos.length > 0) {
    for (const poly of poligonos) {
      if (estaPuntoEnPoligonoWgs84(lat, lon, poly.points)) {
        dentroPoligono = true;
        distanciaBordeM = 0;
        break;
      }
      const d = distanciaMinimaARingMetros(lat, lon, poly.points, true);
      if (d < distanciaBordeM) distanciaBordeM = d;
    }
  } else if (features.length > 0) {
    for (const feat of features) {
      if (feat.points.length === 0) continue;
      const d = distanciaMinimaARingMetros(
        lat,
        lon,
        feat.points,
        feat.geometryType === 'Polygon'
      );
      if (d < distanciaBordeM) distanciaBordeM = d;
    }
  }

  const distanciaCentroideM = ruta?.centroid
    ? Math.round(haversineMeters(lat, lon, ruta.centroid.lat, ruta.centroid.lon))
    : 0;

  if (!Number.isFinite(distanciaBordeM)) {
    distanciaBordeM = ruta?.centroid ? distanciaCentroideM : 0;
  }

  const distanciaRedondeada = dentroPoligono ? 0 : Math.round(distanciaBordeM);

  let estadoGeocerca: EstadoGeocerca;
  let etiqueta: string;
  let detalle: string;

  if (dentroPoligono) {
    estadoGeocerca = 'en_parcela';
    etiqueta = 'Dentro de la parcela';
    detalle = 'Posición GPS verificada dentro del polígono de la parcela.';
  } else if (distanciaRedondeada <= radioToleranciaM) {
    estadoGeocerca = 'en_parcela';
    etiqueta = 'En lindero de parcela';
    detalle = `A ${formatearDistanciaGeocerca(distanciaRedondeada)} del lindero (dentro de tolerancia de ${radioToleranciaM} m).`;
  } else if (distanciaRedondeada <= RADIO_CERCA_PARCELA_M) {
    estadoGeocerca = 'cerca_parcela';
    etiqueta = 'Cerca de la parcela';
    detalle = `A ${formatearDistanciaGeocerca(distanciaRedondeada)} del lindero de la parcela.`;
  } else {
    estadoGeocerca = 'fuera_rango';
    etiqueta = 'Fuera de geocerca';
    detalle = `A ${formatearDistanciaGeocerca(distanciaRedondeada)} de la parcela asignada.`;
  }

  const capturadoEnAST = formatSantoDomingoAST(capturadoEnIso);

  const registro: RegistroCheckInCampo = {
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    easting: utm.easting,
    northing: utm.northing,
    zone: utm.zone || '19Q',
    ...(typeof precisionM === 'number' && Number.isFinite(precisionM)
      ? { precisionM: Math.round(precisionM) }
      : {}),
    distanciaBordeM: distanciaRedondeada,
    dentroPoligono,
    estadoGeocerca,
    capturadoEnIso,
    capturadoEnAST,
  };

  return {
    estadoGeocerca,
    dentroPoligono,
    distanciaBordeM: distanciaRedondeada,
    distanciaCentroideM,
    utm: {
      easting: utm.easting,
      northing: utm.northing,
      zone: utm.zone || '19Q',
    },
    etiqueta,
    detalle,
    registro,
  };
}
