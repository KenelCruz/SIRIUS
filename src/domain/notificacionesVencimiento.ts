import type {
  Cliente,
  ConfiguracionEmpresa,
  Oportunidad,
  Renta,
} from '../types/domain';
import {
  asegurarConfiguracionEmpresa,
  obtenerReglasComercialesVigentes,
} from './configuracion';
import {
  calcularDiasEntreIso,
  ETAPAS_CERRADAS_OPORTUNIDAD,
  validarContratoFirmadoOportunidad,
} from './crm';
import {
  obtenerFechaHoyAST,
  sumarDiasIso,
} from './tecnico';

export type CategoriaNotificacionVencimiento =
  | 'licitacion'
  | 'contrato_formalizacion'
  | 'contrato_renta';

export type UrgenciaVencimiento = 'vencido' | 'critico' | 'proximo';

export type DestinoVencimiento =
  | 'comercial_licitaciones'
  | 'comercial_pipeline'
  | 'catalogos_rentas';

export interface NotificacionVencimientoItem {
  id: string;
  /** Clave estable que cambia si se reprograma la fecha límite */
  claveDedupe: string;
  categoria: CategoriaNotificacionVencimiento;
  urgencia: UrgenciaVencimiento;
  titulo: string;
  subtitulo: string;
  referenciaCodigo: string;
  entidadNombre: string;
  fechaLimiteIso: string;
  /** Negativo = días vencido; 0 = hoy; positivo = días restantes */
  diasRestantes: number;
  etiquetaPlazo: string;
  documentosPendientes?: number;
  documentosTotales?: number;
  valorRD?: number;
  oportunidadId?: string;
  rentaId?: string;
  destino: DestinoVencimiento;
  accionEtiqueta: string;
}

export interface PreferenciasVencimientos {
  toastAutomaticoActivo: boolean;
  notificacionBrowserActiva: boolean;
  ventanaDiasOverride: number | null;
}

export interface EstadoNotificacionesVencimiento {
  vistasClaves: string[];
  pospuestasHasta: Record<string, string>;
  preferencias: PreferenciasVencimientos;
  ultimaNotificacionBrowserFechaIso?: string;
}

export const PREFERENCIAS_VENCIMIENTO_DEFAULT: PreferenciasVencimientos = {
  toastAutomaticoActivo: true,
  notificacionBrowserActiva: false,
  ventanaDiasOverride: null,
};

const MAX_CLAVES_VISTAS = 250;
const LONGITUD_FECHA_ISO = 10;

function esFechaIsoValida(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const parsed = Date.parse(`${valor}T12:00:00Z`);
  return !Number.isNaN(parsed);
}

const PRIORIDAD_URGENCIA: Record<UrgenciaVencimiento, number> = {
  vencido: 0,
  critico: 1,
  proximo: 2,
};

export function claveEstadoNotificacionesVencimiento(
  empresaId: string,
  usuarioId: string
): string {
  return `sirius_notif_vencimientos_v1:${empresaId}:${usuarioId}`;
}

export function formatearEtiquetaPlazoVencimiento(diasRestantes: number): string {
  if (diasRestantes < 0) {
    const abs = Math.abs(diasRestantes);
    return abs === 1 ? 'Venció ayer' : `Venció hace ${abs}d`;
  }
  if (diasRestantes === 0) return 'Vence hoy';
  if (diasRestantes === 1) return 'Vence mañana';
  return `En ${diasRestantes}d`;
}

function clasificarUrgencia(
  diasRestantes: number,
  umbralCriticoDias: number
): UrgenciaVencimiento {
  if (diasRestantes < 0) return 'vencido';
  if (diasRestantes <= umbralCriticoDias) return 'critico';
  return 'proximo';
}

export function calcularNotificacionesVencimiento(params: {
  empresaId: string;
  oportunidades: Oportunidad[];
  clientes: Cliente[];
  rentas?: Renta[];
  configuracion?: ConfiguracionEmpresa | null;
  hoyIso?: string;
  ventanaDiasOverride?: number | null;
}): {
  items: NotificacionVencimientoItem[];
  ventanaDiasUsada: number;
  umbralCriticoUsado: number;
} {
  const {
    empresaId,
    oportunidades,
    clientes,
    rentas = [],
    configuracion,
    hoyIso = obtenerFechaHoyAST(),
    ventanaDiasOverride = null,
  } = params;

  const configSegura = asegurarConfiguracionEmpresa(
    empresaId || 'emp-default',
    configuracion ?? undefined
  );
  const reglas = obtenerReglasComercialesVigentes(configSegura, hoyIso);

  const ventanaDiasUsada =
    typeof ventanaDiasOverride === 'number' &&
    Number.isFinite(ventanaDiasOverride) &&
    ventanaDiasOverride > 0
      ? Math.round(ventanaDiasOverride)
      : Math.max(1, reglas.diasAntelacionRecordatorio);

  const umbralCriticoUsado = Math.max(1, reglas.umbralCriticoDiasLicitacion);
  const clientePorId = new Map(clientes.map((c) => [c.id, c]));
  const items: NotificacionVencimientoItem[] = [];

  for (const op of oportunidades) {
    const cliente = clientePorId.get(op.clienteId);
    const clienteNombre = cliente?.nombre ?? 'Cliente';
    const tituloOp = op.titulo?.trim() || clienteNombre;
    const cerrada = ETAPAS_CERRADAS_OPORTUNIDAD.includes(op.etapa);

    // 1. Licitaciones públicas o procesos formales privados con fecha límite
    if (!cerrada && op.datosLicitacion?.fechaLimiteOfertas) {
      const limite = op.datosLicitacion.fechaLimiteOfertas.slice(0, LONGITUD_FECHA_ISO);
      if (esFechaIsoValida(limite)) {
        const diasRestantes = calcularDiasEntreIso(hoyIso, limite);
        if (diasRestantes <= ventanaDiasUsada) {
          const docs = op.datosLicitacion.documentosRequeridos ?? [];
          const docsPendientes = docs.filter((d) => !d.entregado).length;
          const urgencia = clasificarUrgencia(diasRestantes, umbralCriticoUsado);
          const numeroProceso = op.datosLicitacion.numeroProceso?.trim() || 'S/N';
          const entidad = op.datosLicitacion.entidadConvocante?.trim() || clienteNombre;
          const id = `venc-lic-${op.id}`;

          items.push({
            id,
            claveDedupe: `${id}:${limite}`,
            categoria: 'licitacion',
            urgencia,
            titulo: tituloOp,
            subtitulo:
              docsPendientes > 0
                ? `${docsPendientes} de ${docs.length} doc(s) pendiente(s) · Cierre ${limite}`
                : `Documentación completa · Cierre ${limite}`,
            referenciaCodigo: numeroProceso,
            entidadNombre: entidad,
            fechaLimiteIso: limite,
            diasRestantes,
            etiquetaPlazo: formatearEtiquetaPlazoVencimiento(diasRestantes),
            documentosPendientes: docsPendientes,
            documentosTotales: docs.length,
            valorRD: op.valorEstimadoRD,
            oportunidadId: op.id,
            destino: 'comercial_licitaciones',
            accionEtiqueta: 'Abrir licitación',
          });
        }
      }
    }

    // 2. Contratos firmados ganados por excepción pendientes de formalizar cotización
    if (
      op.etapa === 'ganada' &&
      !op.cotizacionAprobada &&
      !op.cotizacionFormalizadaEn &&
      validarContratoFirmadoOportunidad(op.contratoFirmado)
    ) {
      const contrato = op.contratoFirmado!;
      const plazoDias =
        contrato.plazoFormalizarCotizacionDias > 0
          ? contrato.plazoFormalizarCotizacionDias
          : reglas.plazoFormalizarCotizacionPorTipo[op.tipo];
      const fechaLimite = sumarDiasIso(contrato.fechaFirma, plazoDias);
      if (esFechaIsoValida(fechaLimite)) {
        const diasRestantes = calcularDiasEntreIso(hoyIso, fechaLimite);
        if (diasRestantes <= ventanaDiasUsada) {
          const urgencia = clasificarUrgencia(
            diasRestantes,
            Math.max(2, umbralCriticoUsado)
          );
          const id = `venc-ctr-form-${op.id}`;

          items.push({
            id,
            claveDedupe: `${id}:${fechaLimite}`,
            categoria: 'contrato_formalizacion',
            urgencia,
            titulo: `Formalizar contrato: ${tituloOp}`,
            subtitulo: `Firmado el ${contrato.fechaFirma} · Límite ${fechaLimite} (${plazoDias}d)`,
            referenciaCodigo: contrato.documentoAdjunto || 'Contrato firmado',
            entidadNombre: clienteNombre,
            fechaLimiteIso: fechaLimite,
            diasRestantes,
            etiquetaPlazo: formatearEtiquetaPlazoVencimiento(diasRestantes),
            valorRD: op.valorEstimadoRD,
            oportunidadId: op.id,
            destino: 'comercial_pipeline',
            accionEtiqueta: 'Formalizar',
          });
        }
      }
    }
  }

  // 3. Contratos de renta de equipos o vehículos activos/reservados
  for (const renta of rentas) {
    if (renta.estado !== 'activa' && renta.estado !== 'reservada') continue;
    if (renta.fechaDevolucion) continue;
    const limite = (renta.fechaFin || '').slice(0, LONGITUD_FECHA_ISO);
    if (!esFechaIsoValida(limite)) continue;
    const diasRestantes = calcularDiasEntreIso(hoyIso, limite);
    if (diasRestantes > ventanaDiasUsada) continue;

    const urgencia = clasificarUrgencia(
      diasRestantes,
      Math.max(2, umbralCriticoUsado)
    );
    const id = `venc-renta-${renta.id}`;
    const etiquetaRecurso = renta.recursoEtiqueta?.trim() || renta.recursoId;

    items.push({
      id,
      claveDedupe: `${id}:${limite}`,
      categoria: 'contrato_renta',
      urgencia,
      titulo: `Contrato de renta: ${etiquetaRecurso}`,
      subtitulo: `${renta.proveedor} · ${renta.recursoTipo === 'vehiculo' ? 'Vehículo' : 'Equipo GNSS'} · Fin ${limite}`,
      referenciaCodigo: renta.id.toUpperCase(),
      entidadNombre: renta.proveedor,
      fechaLimiteIso: limite,
      diasRestantes,
      etiquetaPlazo: formatearEtiquetaPlazoVencimiento(diasRestantes),
      valorRD: renta.costoTotalRD,
      rentaId: renta.id,
      destino: 'catalogos_rentas',
      accionEtiqueta: 'Revisar renta',
    });
  }

  items.sort((a, b) => {
    const pDiff = PRIORIDAD_URGENCIA[a.urgencia] - PRIORIDAD_URGENCIA[b.urgencia];
    if (pDiff !== 0) return pDiff;
    if (a.diasRestantes !== b.diasRestantes) return a.diasRestantes - b.diasRestantes;
    return a.titulo.localeCompare(b.titulo, 'es');
  });

  return { items, ventanaDiasUsada, umbralCriticoUsado };
}

export function estaPospuestaNotificacion(
  item: Pick<NotificacionVencimientoItem, 'claveDedupe'>,
  pospuestasHasta: Record<string, string>,
  hoyIso: string = obtenerFechaHoyAST()
): boolean {
  const hasta = pospuestasHasta[item.claveDedupe];
  if (!hasta || !esFechaIsoValida(hasta)) return false;
  return hoyIso < hasta;
}

export function filtrarNotificacionesVencimientoActivas(
  items: NotificacionVencimientoItem[],
  estado: Pick<EstadoNotificacionesVencimiento, 'vistasClaves' | 'pospuestasHasta'>,
  hoyIso: string = obtenerFechaHoyAST()
): {
  activos: NotificacionVencimientoItem[];
  pospuestos: NotificacionVencimientoItem[];
  urgentesNoVistos: NotificacionVencimientoItem[];
} {
  const vistasSet = new Set(estado.vistasClaves);
  const activos: NotificacionVencimientoItem[] = [];
  const pospuestos: NotificacionVencimientoItem[] = [];

  for (const item of items) {
    if (estaPospuestaNotificacion(item, estado.pospuestasHasta, hoyIso)) {
      pospuestos.push(item);
    } else {
      activos.push(item);
    }
  }

  const urgentesNoVistos = activos.filter(
    (item) =>
      (item.urgencia === 'vencido' || item.urgencia === 'critico') &&
      !vistasSet.has(item.claveDedupe)
  );

  return { activos, pospuestos, urgentesNoVistos };
}

export function cargarEstadoNotificacionesVencimiento(
  empresaId: string,
  usuarioId: string
): EstadoNotificacionesVencimiento {
  const base: EstadoNotificacionesVencimiento = {
    vistasClaves: [],
    pospuestasHasta: {},
    preferencias: { ...PREFERENCIAS_VENCIMIENTO_DEFAULT },
  };
  if (!empresaId || !usuarioId) return base;
  try {
    if (typeof localStorage === 'undefined') return base;
    const raw = localStorage.getItem(
      claveEstadoNotificacionesVencimiento(empresaId, usuarioId)
    );
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<EstadoNotificacionesVencimiento>;
    const vistasClaves = Array.isArray(parsed.vistasClaves)
      ? parsed.vistasClaves.filter((x): x is string => typeof x === 'string').slice(-MAX_CLAVES_VISTAS)
      : [];
    const pospuestasHasta: Record<string, string> = {};
    if (parsed.pospuestasHasta && typeof parsed.pospuestasHasta === 'object') {
      for (const [k, v] of Object.entries(parsed.pospuestasHasta)) {
        if (typeof v === 'string' && esFechaIsoValida(v)) {
          pospuestasHasta[k] = v;
        }
      }
    }
    const prefs = parsed.preferencias ?? PREFERENCIAS_VENCIMIENTO_DEFAULT;
    return {
      vistasClaves,
      pospuestasHasta,
      preferencias: {
        toastAutomaticoActivo:
          typeof prefs.toastAutomaticoActivo === 'boolean'
            ? prefs.toastAutomaticoActivo
            : true,
        notificacionBrowserActiva:
          typeof prefs.notificacionBrowserActiva === 'boolean'
            ? prefs.notificacionBrowserActiva
            : false,
        ventanaDiasOverride:
          typeof prefs.ventanaDiasOverride === 'number' && prefs.ventanaDiasOverride > 0
            ? Math.round(prefs.ventanaDiasOverride)
            : null,
      },
      ultimaNotificacionBrowserFechaIso:
        typeof parsed.ultimaNotificacionBrowserFechaIso === 'string'
          ? parsed.ultimaNotificacionBrowserFechaIso
          : undefined,
    };
  } catch {
    return base;
  }
}

export function guardarEstadoNotificacionesVencimiento(
  empresaId: string,
  usuarioId: string,
  estado: EstadoNotificacionesVencimiento
): void {
  if (!empresaId || !usuarioId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const limpio: EstadoNotificacionesVencimiento = {
      ...estado,
      vistasClaves: estado.vistasClaves.slice(-MAX_CLAVES_VISTAS),
    };
    localStorage.setItem(
      claveEstadoNotificacionesVencimiento(empresaId, usuarioId),
      JSON.stringify(limpio)
    );
  } catch {
    // Ignorar errores de almacenamiento (cuota / modo privado)
  }
}

export function posponerNotificacionVencimiento(
  estado: EstadoNotificacionesVencimiento,
  claveDedupe: string,
  dias: number,
  hoyIso: string = obtenerFechaHoyAST()
): EstadoNotificacionesVencimiento {
  const diasSeguros = Math.max(1, Math.round(dias));
  const hasta = sumarDiasIso(hoyIso, diasSeguros);
  return {
    ...estado,
    pospuestasHasta: {
      ...estado.pospuestasHasta,
      [claveDedupe]: hasta,
    },
  };
}

export function reactivarNotificacionVencimiento(
  estado: EstadoNotificacionesVencimiento,
  claveDedupe: string
): EstadoNotificacionesVencimiento {
  const next = { ...estado.pospuestasHasta };
  delete next[claveDedupe];
  return {
    ...estado,
    pospuestasHasta: next,
  };
}

export function marcarNotificacionVencimientoVista(
  estado: EstadoNotificacionesVencimiento,
  claveDedupe: string
): EstadoNotificacionesVencimiento {
  if (estado.vistasClaves.includes(claveDedupe)) return estado;
  return {
    ...estado,
    vistasClaves: [...estado.vistasClaves, claveDedupe].slice(-MAX_CLAVES_VISTAS),
  };
}

export function dispararNotificacionNavegadorVencimiento(
  items: NotificacionVencimientoItem[],
  nombreEmpresa: string
): boolean {
  if (items.length === 0) return false;
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const principal = items[0];
  const extras = items.length - 1;
  const titulo =
    extras > 0
      ? `${nombreEmpresa}: ${principal.etiquetaPlazo} (+${extras} más)`
      : `${nombreEmpresa}: ${principal.etiquetaPlazo}`;
  const cuerpo = `${principal.titulo} (${principal.referenciaCodigo}) — ${principal.subtitulo}`;

  try {
    new Notification(titulo, {
      body: cuerpo,
      tag: 'sirius-vencimientos-proactivos',
    });
    return true;
  } catch {
    return false;
  }
}

export function resumenConteoVencimientos(items: NotificacionVencimientoItem[]): {
  vencidos: number;
  criticos: number;
  proximos: number;
  licitaciones: number;
  contratos: number;
  total: number;
} {
  let vencidos = 0;
  let criticos = 0;
  let proximos = 0;
  let licitaciones = 0;
  let contratos = 0;

  for (const item of items) {
    if (item.urgencia === 'vencido') vencidos++;
    else if (item.urgencia === 'critico') criticos++;
    else proximos++;

    if (item.categoria === 'licitacion') licitaciones++;
    else contratos++;
  }

  return {
    vencidos,
    criticos,
    proximos,
    licitaciones,
    contratos,
    total: items.length,
  };
}
