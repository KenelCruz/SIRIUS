import type {
  Asignacion,
  BitacoraEntrada,
  EstadoServicio,
  Proyecto,
  RegistroCheckInCampo,
  RolEmpresa,
  Ruta,
  Servicio,
  ServicioTecnico,
} from '../types/domain';

export const ESTADOS_SERVICIO: EstadoServicio[] = [
  'cotizado',
  'aprobado',
  'programado',
  'en_campo',
  'procesando',
  'entregado',
  'cobrado',
];

export const ESTADOS_SERVICIO_TODOS: EstadoServicio[] = [
  ...ESTADOS_SERVICIO,
  'cancelado',
];

export const ESTADOS_CANCELABLES_SERVICIO: EstadoServicio[] = [
  'cotizado',
  'aprobado',
  'programado',
];

export const ESTADOS_BLOQUEADOS_CANCELACION_SERVICIO: EstadoServicio[] = [
  'en_campo',
  'procesando',
  'entregado',
  'cobrado',
];

export const MENSAJE_SERVICIO_YA_INICIO =
  'Este servicio ya inició. Ciérralo con su estado correspondiente.';

export const ETIQUETA_ESTADO: Record<EstadoServicio, string> = {
  cotizado: 'Cotizado',
  aprobado: 'Aprobado',
  programado: 'Programado',
  en_campo: 'En campo',
  procesando: 'Procesando',
  entregado: 'Entregado',
  cobrado: 'Cobrado',
  cancelado: 'Cancelado',
};

export const TRANSICIONES_VALIDAS: Record<EstadoServicio, EstadoServicio[]> = {
  cotizado: ['aprobado'],
  aprobado: ['programado', 'cotizado'],
  programado: ['en_campo', 'aprobado'],
  en_campo: ['procesando', 'programado'],
  procesando: ['entregado', 'en_campo'],
  entregado: ['cobrado', 'procesando'],
  cobrado: [],
  cancelado: [],
};

export const TRANSICIONES_TECNICO: Partial<Record<EstadoServicio, EstadoServicio[]>> = {
  programado: ['en_campo'],
  en_campo: ['procesando'],
};

export interface PayloadTransicionServicio {
  fechaRealInicio?: string;
  fechaRealFin?: string;
  checkInCampo?: RegistroCheckInCampo;
  checkOutCampo?: RegistroCheckInCampo;
  montoCobradoRD?: number;
  fechaPago?: string;
}

export type ServicioTransicionable = Servicio | ServicioTecnico;

export interface ResultadoValidacionTransicion<T extends ServicioTransicionable = Servicio> {
  valido: boolean;
  error?: string;
  servicioActualizado?: T;
}

export function obtenerEstadosSiguientesPermitidos(params: {
  rol: RolEmpresa;
  servicio: ServicioTransicionable;
  rutasAsignadasIds: Set<string>;
}): EstadoServicio[] {
  const { rol, servicio, rutasAsignadasIds } = params;
  if (rol === 'tecnico') {
    if (!rutasAsignadasIds.has(servicio.rutaId)) return [];
    return TRANSICIONES_TECNICO[servicio.estado] ?? [];
  }
  return TRANSICIONES_VALIDAS[servicio.estado] ?? [];
}

/**
 * Valida y aplica una transición de estado sobre un Servicio.
 * Para el rol 'tecnico':
 *  - programado -> en_campo: exige que fechaRealInicio caiga dentro de [fechaInicio, fechaFin]
 *    de una Asignacion de su cuadrilla en esa ruta (sin excepción por coordinador).
 *  - en_campo -> procesando: exige fechaRealFin >= fechaRealInicio y al menos 1 entrada en bitacoras del servicio.
 */
export function validarTransicionServicio<T extends ServicioTransicionable>(params: {
  rol: RolEmpresa;
  servicio: T;
  nuevoEstado: EstadoServicio;
  rutasAsignadasIds: Set<string>;
  asignaciones?: Asignacion[];
  cuadrillasUsuarioIds?: Set<string>;
  bitacoras?: BitacoraEntrada[];
  payload?: PayloadTransicionServicio;
  ahoraIso?: string;
}): ResultadoValidacionTransicion<T> {
  const {
    rol,
    servicio,
    nuevoEstado,
    rutasAsignadasIds,
    asignaciones = [],
    cuadrillasUsuarioIds,
    bitacoras = [],
    payload = {},
    ahoraIso = new Date().toISOString(),
  } = params;

  if (servicio.estado === nuevoEstado) {
    return { valido: false, error: 'El servicio ya se encuentra en ese estado.' };
  }

  const permitidos = obtenerEstadosSiguientesPermitidos({ rol, servicio, rutasAsignadasIds });
  if (!permitidos.includes(nuevoEstado)) {
    return {
      valido: false,
      error:
        rol === 'tecnico'
          ? 'Tu perfil técnico solo puede iniciar campo o cerrar a procesando en rutas asignadas.'
          : `Transición no permitida de "${ETIQUETA_ESTADO[servicio.estado]}" a "${ETIQUETA_ESTADO[nuevoEstado]}".`,
    };
  }

  const next: T = {
    ...servicio,
    estado: nuevoEstado,
    version: servicio.version + 1,
    updatedAt: ahoraIso,
    syncStatus: 'pending',
  };

  if (nuevoEstado === 'en_campo') {
    const fechaInicio = payload.fechaRealInicio?.trim() || ahoraIso.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) {
      return { valido: false, error: 'La fecha real de inicio debe tener formato YYYY-MM-DD.' };
    }

    if (rol === 'tecnico') {
      const asignacionesRuta = asignaciones.filter((a) => {
        if (a.estado === 'cancelada') return false;
        if (a.rutaId !== servicio.rutaId) return false;
        if (cuadrillasUsuarioIds) {
          return cuadrillasUsuarioIds.has(a.cuadrillaId);
        }
        return true;
      });

      const dentroDeRango = asignacionesRuta.some(
        (a) => fechaInicio >= a.fechaInicio && fechaInicio <= a.fechaFin
      );

      if (!dentroDeRango) {
        const rangosDisponibles = asignacionesRuta
          .map((a) => `${a.fechaInicio} al ${a.fechaFin}`)
          .join(', ');
        return {
          valido: false,
          error:
            asignacionesRuta.length === 0
              ? 'No puedes iniciar campo: tu cuadrilla no tiene una asignación registrada en esta ruta.'
              : `No puedes iniciar campo el ${fechaInicio}: la fecha está fuera del rango asignado a tu cuadrilla (${rangosDisponibles}).`,
        };
      }
    }

    next.fechaRealInicio = fechaInicio;
    if (payload.checkInCampo) {
      next.checkInCampo = payload.checkInCampo;
    }
  }

  if (nuevoEstado === 'procesando') {
    const fechaFin = payload.fechaRealFin?.trim() || ahoraIso.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaFin)) {
      return { valido: false, error: 'La fecha real de cierre debe tener formato YYYY-MM-DD.' };
    }
    if (next.fechaRealInicio && fechaFin < next.fechaRealInicio) {
      return {
        valido: false,
        error: 'La fecha real de fin no puede ser anterior a la fecha real de inicio.',
      };
    }

    if (rol === 'tecnico') {
      const tieneBitacora = bitacoras.some((b) => b.servicioId === servicio.id);
      if (!tieneBitacora) {
        return {
          valido: false,
          error:
            'No puedes cerrar el servicio a Procesando sin registrar al menos una entrada en la bitácora de campo.',
        };
      }
    }

    next.fechaRealFin = fechaFin;
    if (payload.checkOutCampo) {
      next.checkOutCampo = payload.checkOutCampo;
    }
  }

  if (nuevoEstado === 'cobrado') {
    const monto = Number(payload.montoCobradoRD);
    const fechaPago = payload.fechaPago?.trim() || '';
    if (!Number.isFinite(monto) || monto <= 0) {
      return {
        valido: false,
        error: 'Para marcar como cobrado debes registrar montoCobradoRD mayor que 0.',
      };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) {
      return {
        valido: false,
        error: 'Para marcar como cobrado debes registrar una fechaPago válida (YYYY-MM-DD).',
      };
    }
    if ('cotizacionRD' in next || rol !== 'tecnico') {
      (next as Servicio).montoCobradoRD = Number(monto.toFixed(2));
      (next as Servicio).fechaPago = fechaPago;
    }
  }

  return { valido: true, servicioActualizado: next };
}

export interface ResultadoValidacionCancelacionServicio<
  T extends ServicioTransicionable = Servicio,
> {
  valido: boolean;
  error?: string;
  estadoAnterior?: EstadoServicio;
  servicioActualizado?: T;
}

export function validarCancelacionServicio<T extends ServicioTransicionable>(params: {
  rol: RolEmpresa;
  servicio: T;
  motivo: string;
  usuarioId: string;
  usuarioNombre: string;
  ahoraIso?: string;
}): ResultadoValidacionCancelacionServicio<T> {
  const {
    rol,
    servicio,
    motivo,
    usuarioId,
    usuarioNombre,
    ahoraIso = new Date().toISOString(),
  } = params;

  if (rol !== 'admin' && rol !== 'coordinador') {
    return {
      valido: false,
      error: 'Solo Admin o Coordinador pueden cancelar servicios.',
    };
  }

  if (servicio.estado === 'cancelado') {
    return {
      valido: false,
      error: 'Este servicio ya se encuentra cancelado.',
    };
  }

  if (ESTADOS_BLOQUEADOS_CANCELACION_SERVICIO.includes(servicio.estado)) {
    return {
      valido: false,
      error: MENSAJE_SERVICIO_YA_INICIO,
    };
  }

  if (!ESTADOS_CANCELABLES_SERVICIO.includes(servicio.estado)) {
    return {
      valido: false,
      error: `No se puede cancelar un servicio en estado "${ETIQUETA_ESTADO[servicio.estado]}".`,
    };
  }

  const motivoLimpio = motivo.trim();
  if (motivoLimpio.length < 5) {
    return {
      valido: false,
      error: 'El motivo de cancelación es obligatorio (mínimo 5 caracteres).',
    };
  }

  const servicioActualizado: T = {
    ...servicio,
    estado: 'cancelado',
    motivoCancelacion: motivoLimpio,
    canceladoPorUsuarioId: usuarioId,
    canceladoPorNombre: usuarioNombre,
    canceladoEn: ahoraIso,
    version: servicio.version + 1,
    updatedAt: ahoraIso,
    syncStatus: 'pending',
  };

  return {
    valido: true,
    estadoAnterior: servicio.estado,
    servicioActualizado,
  };
}

export function validarCancelacionRuta(params: {
  rol: RolEmpresa;
  ruta: Pick<Ruta, 'id' | 'estado'>;
  serviciosRuta: Array<Pick<Servicio, 'id' | 'estado'>>;
  motivo: string;
}): { valido: boolean; error?: string } {
  const { rol, ruta, serviciosRuta, motivo } = params;
  if (rol !== 'admin' && rol !== 'coordinador') {
    return { valido: false, error: 'Solo Admin o Coordinador pueden cancelar rutas.' };
  }
  if (ruta.estado === 'cancelada') {
    return { valido: false, error: 'Esta ruta ya se encuentra cancelada.' };
  }
  const motivoLimpio = motivo.trim();
  if (motivoLimpio.length < 5) {
    return {
      valido: false,
      error: 'El motivo de cancelación es obligatorio (mínimo 5 caracteres).',
    };
  }
  const servicioIniciado = serviciosRuta.find((s) =>
    ESTADOS_BLOQUEADOS_CANCELACION_SERVICIO.includes(s.estado)
  );
  if (servicioIniciado) {
    return { valido: false, error: MENSAJE_SERVICIO_YA_INICIO };
  }
  return { valido: true };
}

export function validarCancelacionProyecto(params: {
  rol: RolEmpresa;
  proyecto: Pick<Proyecto, 'id' | 'estado'>;
  serviciosProyecto: Array<Pick<Servicio, 'id' | 'estado'>>;
  motivo: string;
}): { valido: boolean; error?: string } {
  const { rol, proyecto, serviciosProyecto, motivo } = params;
  if (rol !== 'admin' && rol !== 'coordinador') {
    return { valido: false, error: 'Solo Admin o Coordinador pueden cancelar proyectos.' };
  }
  if (proyecto.estado === 'cancelado') {
    return { valido: false, error: 'Este proyecto ya se encuentra cancelado.' };
  }
  const motivoLimpio = motivo.trim();
  if (motivoLimpio.length < 5) {
    return {
      valido: false,
      error: 'El motivo de cancelación es obligatorio (mínimo 5 caracteres).',
    };
  }
  const servicioIniciado = serviciosProyecto.find((s) =>
    ESTADOS_BLOQUEADOS_CANCELACION_SERVICIO.includes(s.estado)
  );
  if (servicioIniciado) {
    return { valido: false, error: MENSAJE_SERVICIO_YA_INICIO };
  }
  return { valido: true };
}

export function calcularEstadoProyecto(
  serviciosProyecto: Array<Pick<Servicio, 'estado'>>,
  estadoFallback: EstadoServicio = 'cotizado'
): EstadoServicio {
  if (estadoFallback === 'cancelado') return 'cancelado';
  const activos = serviciosProyecto.filter((s) => s.estado !== 'cancelado');
  if (activos.length === 0) return estadoFallback;
  const orden: Record<EstadoServicio, number> = {
    cancelado: -1,
    cotizado: 0,
    aprobado: 1,
    programado: 2,
    en_campo: 3,
    procesando: 4,
    entregado: 5,
    cobrado: 6,
  };
  if (activos.every((s) => s.estado === 'cobrado')) {
    return 'cobrado';
  }
  let maxEstado: EstadoServicio = activos[0].estado;
  for (const srv of activos) {
    if (orden[srv.estado] > orden[maxEstado]) {
      maxEstado = srv.estado;
    }
  }
  return maxEstado;
}

export const PROGRESO_POR_ESTADO: Record<EstadoServicio, number> = {
  cotizado: 10,
  aprobado: 25,
  programado: 40,
  en_campo: 60,
  procesando: 75,
  entregado: 90,
  cobrado: 100,
  cancelado: 0,
};

export function calcularProgresoProyecto(
  serviciosProyecto: Array<Pick<Servicio, 'estado'>>,
  proyectoFallback?: Pick<Proyecto, 'estado' | 'progresoPct'>
): number {
  if (proyectoFallback?.estado === 'cancelado') return 0;
  const activos = serviciosProyecto.filter((s) => s.estado !== 'cancelado');
  if (activos.length > 0) {
    const suma = activos.reduce(
      (acc, s) => acc + (PROGRESO_POR_ESTADO[s.estado] ?? 10),
      0
    );
    return Math.max(0, Math.min(100, Math.round(suma / activos.length)));
  }
  if (
    typeof proyectoFallback?.progresoPct === 'number' &&
    Number.isFinite(proyectoFallback.progresoPct)
  ) {
    return Math.max(0, Math.min(100, Math.round(proyectoFallback.progresoPct)));
  }
  return PROGRESO_POR_ESTADO[proyectoFallback?.estado ?? 'cotizado'] ?? 10;
}

export interface ValidacionRangoFechasOperacion {
  valido: boolean;
  error?: string;
}

export function validarRangoFechasOperacion(
  fechaDesde?: string,
  fechaHasta?: string
): ValidacionRangoFechasOperacion {
  const desde = (fechaDesde ?? '').trim();
  const hasta = (fechaHasta ?? '').trim();
  if (desde && !/^\d{4}-\d{2}-\d{2}$/.test(desde)) {
    return { valido: false, error: 'La fecha inicial debe tener formato válido (AAAA-MM-DD).' };
  }
  if (hasta && !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return { valido: false, error: 'La fecha final debe tener formato válido (AAAA-MM-DD).' };
  }
  if (desde && hasta && desde > hasta) {
    return {
      valido: false,
      error: 'La fecha inicial no puede ser posterior a la fecha final.',
    };
  }
  return { valido: true };
}

export function filtrarProyectoPorRangoFechas(
  proyecto: Pick<Proyecto, 'fechaCreacion'>,
  rutas: Array<Pick<Ruta, 'fechaPrevista' | 'estado'>>,
  fechaDesde?: string,
  fechaHasta?: string
): boolean {
  const desde = (fechaDesde ?? '').trim();
  const hasta = (fechaHasta ?? '').trim();
  if (!desde && !hasta) return true;
  if (desde && hasta && desde > hasta) return false;

  const fechasCandidatas: string[] = [];
  if (typeof proyecto.fechaCreacion === 'string' && proyecto.fechaCreacion.trim()) {
    fechasCandidatas.push(proyecto.fechaCreacion.trim().slice(0, 10));
  }
  const rutasActivas = rutas.filter((r) => r.estado !== 'cancelada');
  const rutasAInspeccionar = rutasActivas.length > 0 ? rutasActivas : rutas;
  for (const ruta of rutasAInspeccionar) {
    if (typeof ruta.fechaPrevista === 'string' && ruta.fechaPrevista.trim()) {
      fechasCandidatas.push(ruta.fechaPrevista.trim().slice(0, 10));
    }
  }

  if (fechasCandidatas.length === 0) return false;

  return fechasCandidatas.some((fecha) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
    if (desde && fecha < desde) return false;
    if (hasta && fecha > hasta) return false;
    return true;
  });
}

export function filtrarProyectosPorEstados(
  estadoActual: EstadoServicio,
  estadosSeleccionados: EstadoServicio[]
): boolean {
  if (!estadosSeleccionados || estadosSeleccionados.length === 0) return true;
  return estadosSeleccionados.includes(estadoActual);
}
