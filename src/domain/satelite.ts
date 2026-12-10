import type { AnalisisSatelitalParcela, InterpretacionNdvi } from '../types/domain';
import { esFechaIsoValida } from './configuracion';
import { obtenerFechaHoyAST } from './tecnico';

export const MAX_HISTORIAL_SATELITAL = 36;

export const LIMITE_DIARIO_SATELITE_DEFAULT = 20;
export const LIMITE_DIARIO_SATELITE_MIN = 1;
export const LIMITE_DIARIO_SATELITE_MAX = 500;
export const MAX_DIAS_RANGO_NDVI = 180;

export const AVISO_USO_NO_COMERCIAL_GEE =
  'Esta cuenta de Google Earth Engine está registrada como uso no comercial. No la uses con datos de clientes ni para servicios cobrados. Antes de un uso comercial, cambia el proyecto a comercial.';

export const AVISO_USO_COMERCIAL_GEE =
  'Cuenta marcada como uso comercial. Verifica que el proyecto de Google Earth Engine cuente con licencia y facturación comercial habilitada antes de procesar parcelas de clientes.';

export type MotivoSateliteDeshabilitado =
  | 'interruptor_apagado'
  | 'credenciales_ausentes'
  | 'sin_conexion'
  | 'limite_diario';

export interface ResultadoValidacionRangoNdvi {
  valido: boolean;
  dias?: number;
  error?: string;
}

export interface ResultadoLimiteDiarioSatelite {
  permitido: boolean;
  restantes: number;
  limiteAplicado: number;
  mensaje?: string;
}

export interface EstadoDisponibilidadSatelite {
  disponible: boolean;
  motivoCodigo?: MotivoSateliteDeshabilitado;
  motivo?: string;
}

export interface SolicitudNdviServidor {
  parcelaId: string;
  geometria: {
    type: 'Polygon';
    coordinates: number[][][];
  };
  fechaInicio: string;
  fechaFin: string;
  incluirMiniatura?: boolean;
  habilitado?: boolean;
  limiteDiario?: number;
}

export interface RespuestaNdviServidor {
  ok: boolean;
  parcelaId: string;
  ndviPromedio: number;
  ndviMinimo: number;
  ndviMaximo: number;
  fechaImagen: string;
  porcentajeNubes: number;
  escenasEvaluadas?: number;
  miniaturaDataUrl?: string;
  consultasHoy?: number;
  limiteDiario?: number;
}

/**
 * Valida que el rango de fechas para consulta Sentinel-2 sea válido:
 * - Fechas con formato YYYY-MM-DD existente
 * - No invertido (fechaInicio <= fechaFin)
 * - Sin fechas futuras respecto a hoyIso (AST)
 * - Duración máxima de 180 días
 */
export function validarRangoFechasNdvi(params: {
  fechaInicio: string;
  fechaFin: string;
  hoyIso?: string;
}): ResultadoValidacionRangoNdvi {
  const fechaInicio = typeof params.fechaInicio === 'string' ? params.fechaInicio.trim() : '';
  const fechaFin = typeof params.fechaFin === 'string' ? params.fechaFin.trim() : '';
  const hoyIso =
    typeof params.hoyIso === 'string' && esFechaIsoValida(params.hoyIso)
      ? params.hoyIso
      : obtenerFechaHoyAST();

  if (!esFechaIsoValida(fechaInicio) || !esFechaIsoValida(fechaFin)) {
    return {
      valido: false,
      error: 'Las fechas de inicio y fin deben tener formato válido YYYY-MM-DD.',
    };
  }

  if (fechaInicio > hoyIso || fechaFin > hoyIso) {
    return {
      valido: false,
      error: 'No se permiten fechas futuras para el cálculo satelital NDVI.',
    };
  }

  if (fechaInicio > fechaFin) {
    return {
      valido: false,
      error: 'El rango de fechas está invertido: la fecha inicial debe ser anterior o igual a la final.',
    };
  }

  const msInicio = Date.parse(`${fechaInicio}T00:00:00Z`);
  const msFin = Date.parse(`${fechaFin}T00:00:00Z`);
  const dias = Math.round((msFin - msInicio) / 86_400_000);

  if (dias > MAX_DIAS_RANGO_NDVI) {
    return {
      valido: false,
      dias,
      error: `El rango máximo permitido para consulta NDVI es de ${MAX_DIAS_RANGO_NDVI} días (seleccionaste ${dias} días).`,
    };
  }

  return {
    valido: true,
    dias,
  };
}

/**
 * Interpreta el índice NDVI según umbrales agronómicos/catastrales:
 * - Menor a 0.2: suelo desnudo
 * - De 0.2 a 0.5 (inclusive): vegetación escasa
 * - Mayor a 0.5: vegetación densa
 */
export function interpretarNdvi(valor: number): InterpretacionNdvi {
  if (!Number.isFinite(valor)) {
    return {
      clasificacion: 'suelo_desnudo',
      etiqueta: 'Suelo desnudo',
      descripcion: 'Valor NDVI no disponible o sin cobertura vegetal mensurable.',
    };
  }

  if (valor < 0.2) {
    return {
      clasificacion: 'suelo_desnudo',
      etiqueta: 'Suelo desnudo',
      descripcion: 'Predominio de suelo expuesto, roca, área construida o agua (< 0.20).',
    };
  }

  if (valor <= 0.5) {
    return {
      clasificacion: 'vegetacion_escasa',
      etiqueta: 'Vegetación escasa',
      descripcion: 'Cobertura vegetal baja o moderada, pastizal ralo o cultivo temprano (0.20 a 0.50).',
    };
  }

  return {
    clasificacion: 'vegetacion_densa',
    etiqueta: 'Vegetación densa',
    descripcion: 'Cobertura vegetal vigorosa y densa (> 0.50).',
  };
}

/**
 * Evalúa si la consulta diaria está permitida según el contador actual y el límite configurado.
 */
export function evaluarLimiteDiario(params: {
  consultasHoy: number;
  limiteDiario: number;
}): ResultadoLimiteDiarioSatelite {
  const consultasHoy = Number.isFinite(params.consultasHoy)
    ? Math.max(0, Math.floor(params.consultasHoy))
    : 0;
  const limiteBruto = Number.isFinite(params.limiteDiario)
    ? Math.floor(params.limiteDiario)
    : LIMITE_DIARIO_SATELITE_DEFAULT;
  const limiteAplicado = Math.max(0, Math.min(LIMITE_DIARIO_SATELITE_MAX, limiteBruto));

  if (limiteAplicado <= 0 || consultasHoy >= limiteAplicado) {
    return {
      permitido: false,
      restantes: 0,
      limiteAplicado,
      mensaje: `Se alcanzó el límite diario de consultas satelitales (${limiteAplicado}). Intenta nuevamente mañana.`,
    };
  }

  return {
    permitido: true,
    restantes: Math.max(0, limiteAplicado - consultasHoy),
    limiteAplicado,
  };
}

/**
 * Determina si el análisis satelital está disponible o devuelve el motivo exacto.
 */
export function resolverEstadoSatelite(params: {
  habilitado: boolean;
  credencialesDisponibles: boolean;
  enLinea: boolean;
  consultasHoy?: number;
  limiteDiario?: number;
}): EstadoDisponibilidadSatelite {
  if (!params.habilitado) {
    return {
      disponible: false,
      motivoCodigo: 'interruptor_apagado',
      motivo: 'Análisis satelital deshabilitado en la configuración de la empresa.',
    };
  }

  if (!params.enLinea) {
    return {
      disponible: false,
      motivoCodigo: 'sin_conexion',
      motivo: 'Requiere conexión',
    };
  }

  if (!params.credencialesDisponibles) {
    return {
      disponible: false,
      motivoCodigo: 'credenciales_ausentes',
      motivo: 'Análisis satelital deshabilitado: credenciales de Earth Engine ausentes en el servidor.',
    };
  }

  if (params.consultasHoy !== undefined && params.limiteDiario !== undefined) {
    const limite = evaluarLimiteDiario({
      consultasHoy: params.consultasHoy,
      limiteDiario: params.limiteDiario,
    });
    if (!limite.permitido) {
      return {
        disponible: false,
        motivoCodigo: 'limite_diario',
        motivo: limite.mensaje,
      };
    }
  }

  return {
    disponible: true,
  };
}

export interface ResumenTendenciaNdvi {
  lecturaActual: AnalisisSatelitalParcela | null;
  lecturaAnterior: AnalisisSatelitalParcela | null;
  deltaNdvi: number | null;
  tendencia: 'mejora' | 'estable' | 'descenso' | 'unica' | 'sin_datos';
  resumen: string;
  serie: AnalisisSatelitalParcela[];
}

/**
 * Incorpora un cálculo NDVI al historial multitemporal del proyecto evitando duplicados exactos
 * para la misma parcela, rango de fechas e imagen, y manteniendo orden cronológico ascendente.
 */
export function agregarAnalisisAHistorialSatelital(
  historialActual: AnalisisSatelitalParcela[] | undefined,
  nuevo: AnalisisSatelitalParcela,
  analisisAnteriorUnico?: AnalisisSatelitalParcela
): AnalisisSatelitalParcela[] {
  const base: AnalisisSatelitalParcela[] = [];

  if (Array.isArray(historialActual) && historialActual.length > 0) {
    base.push(...historialActual);
  } else if (analisisAnteriorUnico) {
    base.push(analisisAnteriorUnico);
  }

  const clave = (a: AnalisisSatelitalParcela) =>
    `${a.parcelaId}::${a.fechaImagen}::${a.fechaInicio}::${a.fechaFin}`;

  const mapa = new Map<string, AnalisisSatelitalParcela>();
  for (const item of base) {
    mapa.set(clave(item), item);
  }
  mapa.set(clave(nuevo), nuevo);

  const ordenados = Array.from(mapa.values()).sort((a, b) => {
    const imgCmp = a.fechaImagen.localeCompare(b.fechaImagen);
    if (imgCmp !== 0) return imgCmp;
    return a.fechaCalculoIso.localeCompare(b.fechaCalculoIso);
  });

  if (ordenados.length > MAX_HISTORIAL_SATELITAL) {
    return ordenados.slice(ordenados.length - MAX_HISTORIAL_SATELITAL);
  }
  return ordenados;
}

/**
 * Calcula la tendencia multitemporal NDVI (mejora, estable o descenso) comparando
 * la lectura más reciente contra la inmediatamente anterior para la parcela o proyecto.
 */
export function calcularTendenciaNdvi(
  historial: AnalisisSatelitalParcela[] | undefined,
  parcelaId?: string
): ResumenTendenciaNdvi {
  const filtrados = (historial ?? [])
    .filter((item) => (!parcelaId ? true : item.parcelaId === parcelaId))
    .slice()
    .sort((a, b) => {
      const imgCmp = a.fechaImagen.localeCompare(b.fechaImagen);
      if (imgCmp !== 0) return imgCmp;
      return a.fechaCalculoIso.localeCompare(b.fechaCalculoIso);
    });

  if (filtrados.length === 0) {
    return {
      lecturaActual: null,
      lecturaAnterior: null,
      deltaNdvi: null,
      tendencia: 'sin_datos',
      resumen: 'Sin lecturas satelitales registradas.',
      serie: [],
    };
  }

  if (filtrados.length === 1) {
    const unica = filtrados[0];
    return {
      lecturaActual: unica,
      lecturaAnterior: null,
      deltaNdvi: null,
      tendencia: 'unica',
      resumen: `Primera lectura registrada (${unica.fechaImagen}: ${unica.ndviPromedio.toFixed(2)}).`,
      serie: filtrados,
    };
  }

  const lecturaActual = filtrados[filtrados.length - 1];
  const lecturaAnterior = filtrados[filtrados.length - 2];
  const deltaNdvi = Number(
    (lecturaActual.ndviPromedio - lecturaAnterior.ndviPromedio).toFixed(3)
  );

  let tendencia: ResumenTendenciaNdvi['tendencia'] = 'estable';
  if (deltaNdvi >= 0.03) {
    tendencia = 'mejora';
  } else if (deltaNdvi <= -0.03) {
    tendencia = 'descenso';
  }

  const signo = deltaNdvi > 0 ? '+' : '';
  const resumen =
    tendencia === 'mejora'
      ? `Incremento de vigor vegetal (${signo}${deltaNdvi.toFixed(2)} frente a ${lecturaAnterior.fechaImagen}).`
      : tendencia === 'descenso'
      ? `Descenso de índice NDVI (${deltaNdvi.toFixed(2)} frente a ${lecturaAnterior.fechaImagen}).`
      : `Vigor estable (${signo}${deltaNdvi.toFixed(2)} respecto a ${lecturaAnterior.fechaImagen}).`;

  return {
    lecturaActual,
    lecturaAnterior,
    deltaNdvi,
    tendencia,
    resumen,
    serie: filtrados,
  };
}
