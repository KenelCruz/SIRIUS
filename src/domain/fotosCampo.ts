import type {
  FotoCampoColaRegistro,
  FotoCampoMetadata,
  GpsFotoMeta,
  ResumenAlmacenamientoFotos,
} from '../types/domain';

export const MAX_DIM_FOTO_CAMPO_PX = 1600;
export const CALIDAD_MODERADA_FOTO_CAMPO = 0.74;
export const OBJETIVO_MAX_BYTES_FOTO_CAMPO = 850 * 1024;
export const LIMITE_ALMACENAMIENTO_FOTOS_BYTES = 50 * 1024 * 1024; // 50 MB por dispositivo
export const UMBRAL_ADVERTENCIA_CUOTA_PCT = 80;
export const MAX_REINTENTOS_SUBIDA_FOTO = 5;
export const MAX_FOTOS_POR_ENTRADA_BITACORA = 6;

export interface EvaluacionCuotaFotos {
  bytesUsados: number;
  bytesNuevos: number;
  totalProyectado: number;
  limiteBytes: number;
  bytesDisponibles: number;
  porcentajeUso: number;
  enAdvertencia: boolean;
  superaLimite: boolean;
  mensajeAdvertencia?: string;
  mensajeError?: string;
}

export function formatearBytesLegibles(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function calcularDimensionesObjetivo(
  anchoOriginal: number,
  altoOriginal: number,
  maxDim: number = MAX_DIM_FOTO_CAMPO_PX
): { ancho: number; alto: number } {
  const w = Math.max(1, Math.round(anchoOriginal));
  const h = Math.max(1, Math.round(altoOriginal));
  if (w <= maxDim && h <= maxDim) {
    return { ancho: w, alto: h };
  }
  const ratio = Math.min(maxDim / w, maxDim / h);
  return {
    ancho: Math.max(1, Math.round(w * ratio)),
    alto: Math.max(1, Math.round(h * ratio)),
  };
}

export function evaluarCuotaAlmacenamientoFotos(
  bytesUsados: number,
  bytesNuevos: number = 0,
  limiteBytes: number = LIMITE_ALMACENAMIENTO_FOTOS_BYTES
): EvaluacionCuotaFotos {
  const limite = Math.max(1, limiteBytes);
  const usados = Math.max(0, bytesUsados);
  const nuevos = Math.max(0, bytesNuevos);
  const totalProyectado = usados + nuevos;
  const bytesDisponibles = Math.max(0, limite - usados);
  const porcentajeUso = Math.min(100, Math.round((totalProyectado / limite) * 100));
  const superaLimite = totalProyectado > limite;
  const enAdvertencia = !superaLimite && porcentajeUso >= UMBRAL_ADVERTENCIA_CUOTA_PCT;

  return {
    bytesUsados: usados,
    bytesNuevos: nuevos,
    totalProyectado,
    limiteBytes: limite,
    bytesDisponibles,
    porcentajeUso,
    enAdvertencia,
    superaLimite,
    mensajeAdvertencia: enAdvertencia
      ? `Almacenamiento local de fotos al ${porcentajeUso}% (${formatearBytesLegibles(totalProyectado)} de ${formatearBytesLegibles(limite)}). Sincroniza o libera fotos ya subidas pronto.`
      : undefined,
    mensajeError: superaLimite
      ? `Límite local de almacenamiento por dispositivo alcanzado (${formatearBytesLegibles(limite)}). Sincroniza las fotos pendientes o libera las fotos ya subidas antes de capturar nuevas.`
      : undefined,
  };
}

export function seleccionarFotosPurgables(
  registros: FotoCampoColaRegistro[],
  bytesNecesarios: number
): { idsAPurgar: string[]; bytesLiberados: number } {
  if (bytesNecesarios <= 0) {
    return { idsAPurgar: [], bytesLiberados: 0 };
  }
  const subidasAntiguas = registros
    .filter((r) => r.estadoSubida === 'subida')
    .slice()
    .sort((a, b) => a.creadoEnIso.localeCompare(b.creadoEnIso));

  const idsAPurgar: string[] = [];
  let bytesLiberados = 0;
  for (const reg of subidasAntiguas) {
    idsAPurgar.push(reg.id);
    bytesLiberados += Math.max(0, reg.bytesAlmacenados);
    if (bytesLiberados >= bytesNecesarios) break;
  }
  return { idsAPurgar, bytesLiberados };
}

export function calcularBackoffReintentoMs(intentoNumero: number): number {
  const exp = Math.max(0, intentoNumero - 1);
  return Math.min(120_000, 2_000 * Math.pow(2, exp));
}

export function calcularProximoReintentoIso(
  intentoNumero: number,
  ahoraMs: number = Date.now()
): string {
  return new Date(ahoraMs + calcularBackoffReintentoMs(intentoNumero)).toISOString();
}

export function puedeReintentarSubidaFoto(
  registro: Pick<FotoCampoColaRegistro, 'estadoSubida' | 'intentos' | 'proximoReintentoEnIso'>,
  ahoraIso: string = new Date().toISOString()
): boolean {
  if (registro.estadoSubida === 'pendiente') return true;
  if (registro.estadoSubida !== 'error') return false;
  if (registro.intentos >= MAX_REINTENTOS_SUBIDA_FOTO) return false;
  if (!registro.proximoReintentoEnIso) return true;
  return registro.proximoReintentoEnIso <= ahoraIso;
}

export function seleccionarColaSubidaFotos(
  registros: FotoCampoColaRegistro[],
  ahoraIso: string = new Date().toISOString()
): FotoCampoColaRegistro[] {
  return registros
    .filter((r) => puedeReintentarSubidaFoto(r, ahoraIso))
    .slice()
    .sort((a, b) => a.meta.capturadaEnIso.localeCompare(b.meta.capturadaEnIso));
}

export function construirResumenAlmacenamientoFotos(
  registros: FotoCampoColaRegistro[],
  limiteBytes: number = LIMITE_ALMACENAMIENTO_FOTOS_BYTES
): ResumenAlmacenamientoFotos {
  let pendientes = 0;
  let subiendo = 0;
  let subidas = 0;
  let conError = 0;
  let bytesUsados = 0;

  for (const r of registros) {
    bytesUsados += Math.max(0, r.bytesAlmacenados || 0);
    if (r.estadoSubida === 'pendiente') pendientes += 1;
    else if (r.estadoSubida === 'subiendo') subiendo += 1;
    else if (r.estadoSubida === 'subida') subidas += 1;
    else if (r.estadoSubida === 'error') conError += 1;
  }

  const evalCuota = evaluarCuotaAlmacenamientoFotos(bytesUsados, 0, limiteBytes);
  return {
    totalFotos: registros.length,
    pendientes,
    subiendo,
    subidas,
    conError,
    bytesUsados,
    limiteBytes: evalCuota.limiteBytes,
    porcentajeUso: evalCuota.porcentajeUso,
    enAdvertencia: evalCuota.enAdvertencia,
    superaLimite: evalCuota.superaLimite,
  };
}

export function formatearCoordenadasFoto(gps: GpsFotoMeta): string {
  if (gps.fuente === 'sin_gps' || (!Number.isFinite(gps.lat) && !Number.isFinite(gps.lon))) {
    return 'Sin coordenadas GPS';
  }
  const latLon = `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}`;
  if (Number.isFinite(gps.easting) && Number.isFinite(gps.northing)) {
    return `${latLon} (UTM ${gps.zone || '19N'} ${Math.round(gps.easting!)}E · ${Math.round(gps.northing!)}N)`;
  }
  return latLon;
}

export function etiquetaFuenteGpsFoto(fuente: GpsFotoMeta['fuente']): string {
  switch (fuente) {
    case 'gps_dispositivo':
      return 'GPS dispositivo';
    case 'gps_vivo':
      return 'GPS en vivo';
    case 'centroide_predio':
      return 'Ref. predio';
    case 'sin_gps':
    default:
      return 'Sin GPS';
  }
}

export function construirDetalleAuditoriaFoto(meta: FotoCampoMetadata): string {
  const gpsTxt = formatearCoordenadasFoto(meta.gps);
  const compTxt = `${formatearBytesLegibles(meta.tamanoOriginalBytes)} → ${formatearBytesLegibles(meta.tamanoComprimidoBytes)} (${meta.anchoPx}×${meta.altoPx}px)`;
  return `Foto de campo registrada por ${meta.usuarioNombre} en ${meta.proyectoNombre} (${meta.codigoContrato}) · Predio: ${meta.predioNombre} (${meta.codigoParcela}) · ${meta.fechaAST} · GPS: ${gpsTxt} [${etiquetaFuenteGpsFoto(meta.gps.fuente)}] · ${compTxt}`;
}
