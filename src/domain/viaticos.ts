import type {
  CargoConfig,
  CategoriaViatico,
  ConfiguracionEmpresa,
  DecisionExcedenteViatico,
  EstadoAprobacionViatico,
  FirmaDigitalViatico,
  MembresiaEmpresa,
  Mision,
  Personal,
  Proyecto,
  Renta,
  RepartoProyecto,
  RolEmpresa,
  RolFirmanteViatico,
  TopeViaticoUsuarioResumen,
  Usuario,
  Viatico,
} from '../types/domain';
import {
  CATEGORIAS_VIATICO,
  obtenerTopeViaticoParaCargoCategoria,
  resolverEtiquetaCargo,
} from './configuracion';

export const ERROR_TECNICO_SIN_PERSONAL =
  'Tu usuario no está vinculado a un registro de personal. Contacta al administrador.';

// SUPUESTO PENDIENTE: "El reparto de viáticos es por monto exacto, no por porcentaje"
export function validarRepartoViatico(
  montoTotalRD: number,
  repartos: RepartoProyecto[]
): { valido: boolean; error?: string; sumaRD: number } {
  if (!Number.isFinite(montoTotalRD) || montoTotalRD < 0) {
    return { valido: false, error: 'El monto total del viático debe ser mayor o igual a 0.', sumaRD: 0 };
  }
  if (!Array.isArray(repartos) || repartos.length === 0) {
    return {
      valido: false,
      error: 'Debes asignar al menos un proyecto o enviar el monto a "sin_asignar".',
      sumaRD: 0,
    };
  }

  const vistos = new Set<string>();
  let sumaCents = 0;

  for (const r of repartos) {
    if (!r.proyectoId) {
      return { valido: false, error: 'Cada línea de reparto debe tener un proyectoId válido.', sumaRD: 0 };
    }
    if (vistos.has(r.proyectoId)) {
      return {
        valido: false,
        error: `Proyecto duplicado en el reparto (${r.proyectoId}).`,
        sumaRD: 0,
      };
    }
    vistos.add(r.proyectoId);

    if (!Number.isFinite(r.montoRD) || r.montoRD < 0) {
      return {
        valido: false,
        error: 'Los montos de reparto no pueden ser negativos.',
        sumaRD: 0,
      };
    }
    sumaCents += Math.round(r.montoRD * 100);
  }

  const totalCents = Math.round(montoTotalRD * 100);
  const sumaRD = Number((sumaCents / 100).toFixed(2));

  if (sumaCents !== totalCents) {
    const diffRD = ((totalCents - sumaCents) / 100).toFixed(2);
    return {
      valido: false,
      error: `La suma del reparto (${sumaRD.toFixed(2)} RD$) debe igualar exactamente el monto del gasto (${montoTotalRD.toFixed(2)} RD$). Diferencia: ${diffRD} RD$.`,
      sumaRD,
    };
  }

  return { valido: true, sumaRD };
}

export function completarRepartoConSinAsignar(
  montoTotalRD: number,
  repartosProyectos: RepartoProyecto[]
): RepartoProyecto[] {
  const filtrados = repartosProyectos.filter(
    (r) => r.proyectoId !== 'sin_asignar' && r.montoRD > 0
  );
  const sumaAsignadaCents = filtrados.reduce((acc, r) => acc + Math.round(r.montoRD * 100), 0);
  const totalCents = Math.round(montoTotalRD * 100);
  const restanteCents = totalCents - sumaAsignadaCents;

  if (restanteCents > 0) {
    return [
      ...filtrados,
      { proyectoId: 'sin_asignar', montoRD: Number((restanteCents / 100).toFixed(2)) },
    ];
  }
  return filtrados;
}

export function escalarRepartosAMontoEmpresa(
  montoEmpresaRD: number,
  repartosOriginales: RepartoProyecto[]
): RepartoProyecto[] {
  const targetCents = Math.max(0, Math.round(montoEmpresaRD * 100));
  if (repartosOriginales.length === 0) {
    return [{ proyectoId: 'sin_asignar', montoRD: Number((targetCents / 100).toFixed(2)) }];
  }
  if (targetCents === 0) {
    return [{ proyectoId: repartosOriginales[0].proyectoId, montoRD: 0 }];
  }

  const baseCents = repartosOriginales.map((r) => Math.max(0, Math.round(r.montoRD * 100)));
  const totalBaseCents = baseCents.reduce((a, b) => a + b, 0);

  if (totalBaseCents <= 0) {
    return [
      {
        proyectoId: repartosOriginales[0].proyectoId,
        montoRD: Number((targetCents / 100).toFixed(2)),
      },
    ];
  }

  const exactos = baseCents.map((c) => (c * targetCents) / totalBaseCents);
  const pisos = exactos.map((e) => Math.floor(e));
  let restante = targetCents - pisos.reduce((a, b) => a + b, 0);

  const indicesOrdenados = exactos
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((a, b) => b.frac - a.frac);

  let idx = 0;
  while (restante > 0 && indicesOrdenados.length > 0) {
    const targetIdx = indicesOrdenados[idx % indicesOrdenados.length].i;
    pisos[targetIdx] += 1;
    restante -= 1;
    idx += 1;
  }

  return repartosOriginales
    .map((r, i) => ({
      proyectoId: r.proyectoId,
      montoRD: Number((pisos[i] / 100).toFixed(2)),
    }))
    .filter((r, i) => r.montoRD > 0 || i === 0);
}

export function resolverPersonalYCargoUsuario(params: {
  usuarioId: string;
  rol: RolEmpresa;
  personalIdMembresia?: string;
  personal: Personal[];
}): {
  valido: boolean;
  error?: string;
  personalId?: string;
  cargoCodigo: string;
} {
  const { usuarioId, rol, personalIdMembresia, personal } = params;
  const personByMembresia = personalIdMembresia
    ? personal.find((p) => p.id === personalIdMembresia)
    : undefined;
  const personByUsuario = personal.find((p) => p.usuarioId === usuarioId);
  const persona = personByMembresia ?? personByUsuario;
  const personalId = persona?.id ?? personalIdMembresia;

  if (rol === 'tecnico' && !personalId) {
    return {
      valido: false,
      error: ERROR_TECNICO_SIN_PERSONAL,
      cargoCodigo: 'tecnico',
    };
  }

  if (!personalId) {
    return {
      valido: true,
      personalId: undefined,
      cargoCodigo: 'administrativo',
    };
  }

  return {
    valido: true,
    personalId,
    cargoCodigo: persona?.cargo || (rol === 'tecnico' ? 'tecnico' : 'administrativo'),
  };
}

export interface EvaluacionTopeViatico {
  aplicaTope: boolean;
  cargoCodigo: string;
  acumuladoPrevioRD: number;
  totalConNuevoRD: number;
  topeAplicadoRD?: number;
  excedenteRD: number;
  superaTope: boolean;
  categoriaNoPermitida: boolean;
  motivoExcedenteRequerido: boolean;
  mensajeAviso?: string;
}

export function evaluarTopeViaticoEnMision(params: {
  misionId?: string;
  categoria: CategoriaViatico;
  montoRD: number;
  cargoCodigo: string;
  usuarioId: string;
  personalId?: string;
  viaticosExistentes: Viatico[];
  excluirViaticoId?: string;
  config?: ConfiguracionEmpresa;
  topeDirecto?: TopeViaticoUsuarioResumen;
  fechaCalculoIso?: string;
}): EvaluacionTopeViatico {
  const {
    misionId,
    categoria,
    montoRD,
    cargoCodigo,
    usuarioId,
    personalId,
    viaticosExistentes,
    excluirViaticoId,
    config,
    topeDirecto,
    fechaCalculoIso,
  } = params;

  if (!misionId) {
    return {
      aplicaTope: false,
      cargoCodigo,
      acumuladoPrevioRD: 0,
      totalConNuevoRD: Number(montoRD.toFixed(2)),
      topeAplicadoRD: undefined,
      excedenteRD: 0,
      superaTope: false,
      categoriaNoPermitida: false,
      motivoExcedenteRequerido: false,
    };
  }

  const topeVigente =
    topeDirecto?.montoMaximoPorMisionRD ??
    (config
      ? obtenerTopeViaticoParaCargoCategoria({
          config,
          cargoCodigo,
          categoria,
          fechaCalculoIso,
        })?.montoMaximoPorMisionRD
      : undefined);

  const acumuladoPrevioRD = Number(
    viaticosExistentes
      .filter((v) => {
        if (v.id === excluirViaticoId) return false;
        if (v.estadoAprobacion === 'rechazado') return false;
        if (v.misionId !== misionId) return false;
        if (v.categoria !== categoria) return false;
        if (personalId) {
          return v.personalId
            ? v.personalId === personalId
            : v.creadoPorUsuarioId === usuarioId;
        }
        return v.creadoPorUsuarioId === usuarioId && !v.personalId;
      })
      .reduce((sum, v) => sum + v.montoRD, 0)
      .toFixed(2)
  );

  const totalConNuevoRD = Number((acumuladoPrevioRD + Math.max(0, montoRD)).toFixed(2));

  if (topeVigente === undefined) {
    return {
      aplicaTope: false,
      cargoCodigo,
      acumuladoPrevioRD,
      totalConNuevoRD,
      topeAplicadoRD: undefined,
      excedenteRD: 0,
      superaTope: false,
      categoriaNoPermitida: false,
      motivoExcedenteRequerido: false,
    };
  }

  const categoriaNoPermitida = topeVigente === 0;
  const excedenteBruto = totalConNuevoRD > topeVigente ? totalConNuevoRD - topeVigente : 0;
  const excedenteRD = Number(Math.min(Math.max(0, montoRD), excedenteBruto).toFixed(2));
  const superaTope = excedenteRD > 0 || (categoriaNoPermitida && montoRD > 0);
  const motivoExcedenteRequerido = excedenteRD > 0;

  let mensajeAviso: string | undefined;
  if (categoriaNoPermitida) {
    mensajeAviso = `La categoría "${categoria}" tiene tope RD$ 0 (no permitida) para el cargo ${cargoCodigo}. Debes indicar un motivo para registrarla.`;
  } else if (excedenteRD > 0) {
    mensajeAviso = `Acumulado en misión (${totalConNuevoRD.toLocaleString('es-DO')} RD$) supera el tope de ${topeVigente.toLocaleString('es-DO')} RD$ por ${excedenteRD.toLocaleString('es-DO')} RD$. Indica motivo obligatorio.`;
  }

  return {
    aplicaTope: true,
    cargoCodigo,
    acumuladoPrevioRD,
    totalConNuevoRD,
    topeAplicadoRD: topeVigente,
    excedenteRD,
    superaTope,
    categoriaNoPermitida,
    motivoExcedenteRequerido,
    mensajeAviso,
  };
}

export function validarEdicionViatico(params: {
  viatico: Viatico;
  rol: RolEmpresa;
  usuarioId: string;
}): { valido: boolean; error?: string } {
  const { viatico, rol, usuarioId } = params;
  const uId = typeof usuarioId === 'string' ? usuarioId.trim() : '';
  const cId = typeof viatico.creadoPorUsuarioId === 'string' ? viatico.creadoPorUsuarioId.trim() : '';
  if (!uId || !cId) {
    return {
      valido: false,
      error: MENSAJE_IDENTIDAD_VIATICO_REQUERIDA,
    };
  }
  if (viatico.estadoAprobacion === 'aprobado') {
    return {
      valido: false,
      error: 'Los viáticos aprobados son inmutables y no pueden editarse por ningún rol.',
    };
  }
  if (viatico.estadoAprobacion === 'rechazado') {
    return {
      valido: false,
      error: 'Este viático fue rechazado y es de solo lectura.',
    };
  }
  if (rol === 'tecnico' && cId !== uId) {
    return {
      valido: false,
      error: 'Solo puedes modificar tus propios viáticos pendientes.',
    };
  }
  return { valido: true };
}

export const MENSAJE_VIATICO_PROPIO =
  'No puedes decidir sobre un viático que tú registraste.';

export const MENSAJE_IDENTIDAD_VIATICO_REQUERIDA =
  'Se requiere identificar al creador, al decisor y la empresa para validar la separación de funciones.';

export const MENSAJE_MEMBRESIA_CREADOR_REQUERIDA =
  'No se encontró la membresía del creador en esta empresa; no se puede validar la delegación.';

export interface ResultadoAutorizacionDecisorViatico {
  valido: boolean;
  error?: string;
  motivoCorto?: string;
}

export function validarAutorizacionDecisorViatico(params: {
  rol: RolEmpresa;
  usuarioId: string;
  creadoPorUsuarioId: string;
  empresaId: string;
  membresias: MembresiaEmpresa[];
}): ResultadoAutorizacionDecisorViatico {
  const { rol, usuarioId, creadoPorUsuarioId, empresaId, membresias } = params;
  const decisorId = typeof usuarioId === 'string' ? usuarioId.trim() : '';
  const creadorId = typeof creadoPorUsuarioId === 'string' ? creadoPorUsuarioId.trim() : '';
  const empId = typeof empresaId === 'string' ? empresaId.trim() : '';

  if (!decisorId || !creadorId || !empId || !Array.isArray(membresias)) {
    return {
      valido: false,
      error: MENSAJE_IDENTIDAD_VIATICO_REQUERIDA,
      motivoCorto: 'Identidad incompleta',
    };
  }
  if (decisorId === creadorId) {
    return {
      valido: false,
      error: MENSAJE_VIATICO_PROPIO,
      motivoCorto: 'Registro propio',
    };
  }
  if (rol !== 'admin' && rol !== 'coordinador') {
    return {
      valido: false,
      error: 'Solo Admin o Coordinador pueden decidir o redistribuir viáticos.',
      motivoCorto: 'Sin permisos',
    };
  }

  const membresiaDecisor = membresias.find(
    (m) =>
      typeof m.empresaId === 'string' &&
      m.empresaId.trim() === empId &&
      typeof m.usuarioId === 'string' &&
      m.usuarioId.trim() === decisorId &&
      m.activo === true
  );
  if (
    !membresiaDecisor ||
    (membresiaDecisor.rol !== 'admin' && membresiaDecisor.rol !== 'coordinador')
  ) {
    return {
      valido: false,
      error: 'No tienes una membresía activa de Admin o Coordinador en esta empresa.',
      motivoCorto: 'Membresía inactiva',
    };
  }

  const membresiaCreador = membresias.find(
    (m) =>
      typeof m.empresaId === 'string' &&
      m.empresaId.trim() === empId &&
      typeof m.usuarioId === 'string' &&
      m.usuarioId.trim() === creadorId
  );
  if (!membresiaCreador) {
    return {
      valido: false,
      error: MENSAJE_MEMBRESIA_CREADOR_REQUERIDA,
      motivoCorto: 'Creador sin membresía',
    };
  }
  if (membresiaCreador.rol === 'admin') {
    const delegacion = tieneCoordinadorODelegadoParaAdmin({
      empresaId: empId,
      adminUsuarioId: creadorId,
      membresias,
    });
    if (!delegacion.tieneCoordinadorActivo) {
      return {
        valido: false,
        error:
          'Este viático fue registrado por un administrador y no hay un coordinador activo en la empresa para aprobarlo.',
        motivoCorto: 'Sin coordinador activo',
      };
    }
    if (!delegacion.delegadoValidoId) {
      return {
        valido: false,
        error:
          'El administrador que registró este viático debe designar un coordinador delegado activo antes de poder aprobarlo.',
        motivoCorto: 'Requiere delegado del admin',
      };
    }
    if (membresiaDecisor.rol !== 'coordinador' || decisorId !== delegacion.delegadoValidoId) {
      return {
        valido: false,
        error:
          'Solo el coordinador delegado por el administrador creador puede decidir o redistribuir este viático.',
        motivoCorto: 'Solo coordinador delegado',
      };
    }
  }

  return { valido: true };
}

export function validarRedistribucionViatico(params: {
  viatico: Pick<Viatico, 'estadoAprobacion' | 'creadoPorUsuarioId' | 'empresaId'>;
  rol: RolEmpresa;
  usuarioId: string;
  empresaId: string;
  membresias: MembresiaEmpresa[];
}): { valido: boolean; error?: string } {
  const { viatico, rol, usuarioId, empresaId, membresias } = params;
  const auth = validarAutorizacionDecisorViatico({
    rol,
    usuarioId,
    creadoPorUsuarioId: viatico.creadoPorUsuarioId,
    empresaId,
    membresias,
  });
  if (!auth.valido) {
    return { valido: false, error: auth.error };
  }
  const viaticoEmpId = typeof viatico.empresaId === 'string' ? viatico.empresaId.trim() : '';
  const empId = typeof empresaId === 'string' ? empresaId.trim() : '';
  if (!viaticoEmpId || !empId) {
    return {
      valido: false,
      error: MENSAJE_IDENTIDAD_VIATICO_REQUERIDA,
    };
  }
  if (viaticoEmpId !== empId) {
    return {
      valido: false,
      error: 'El viático no pertenece a la empresa activa.',
    };
  }
  if (viatico.estadoAprobacion !== 'pendiente') {
    return {
      valido: false,
      error: 'Este viático ya fue revisado y su reparto no puede modificarse.',
    };
  }
  return { valido: true };
}

export function validarEliminacionViatico(
  viatico: Pick<Viatico, 'estadoAprobacion'>
): { valido: boolean; error?: string } {
  if (viatico.estadoAprobacion !== 'pendiente') {
    return {
      valido: false,
      error: 'Un viático aprobado o rechazado no puede eliminarse. Si fue un error, regístralo como ajuste.',
    };
  }
  return { valido: true };
}

export function validarDecisionViatico(params: {
  estadoActual: EstadoAprobacionViatico;
  rol: RolEmpresa;
  nuevoEstado: EstadoAprobacionViatico;
  usuarioId: string;
  creadoPorUsuarioId: string;
  empresaId: string;
  membresias: MembresiaEmpresa[];
  motivoRechazo?: string;
  motivoDecision?: string;
  excedenteRD?: number;
  decisionExcedente?: DecisionExcedenteViatico;
}): { valido: boolean; error?: string } {
  const {
    estadoActual,
    rol,
    nuevoEstado,
    usuarioId,
    creadoPorUsuarioId,
    empresaId,
    membresias,
    motivoRechazo,
    motivoDecision,
    excedenteRD = 0,
    decisionExcedente,
  } = params;
  if (estadoActual !== 'pendiente') {
    return {
      valido: false,
      error: 'Este viático ya fue revisado y no puede decidirse de nuevo.',
    };
  }
  if (nuevoEstado === 'pendiente') {
    return {
      valido: false,
      error: 'Un viático no puede devolverse a pendiente. Si hubo un error, regístralo como ajuste.',
    };
  }
  if (rol !== 'admin' && rol !== 'coordinador') {
    return { valido: false, error: 'Solo Admin o Coordinador pueden aprobar o rechazar viáticos.' };
  }
  const auth = validarAutorizacionDecisorViatico({
    rol,
    usuarioId,
    creadoPorUsuarioId,
    empresaId,
    membresias,
  });
  if (!auth.valido) {
    return { valido: false, error: auth.error };
  }
  const motivoEfectivo = (motivoRechazo ?? motivoDecision ?? '').trim();
  if (nuevoEstado === 'rechazado' && motivoEfectivo.length < 4) {
    return {
      valido: false,
      error: 'Para rechazar un viático debes indicar el motivo del rechazo.',
    };
  }
  if (nuevoEstado === 'aprobado' && excedenteRD > 0) {
    if (!decisionExcedente) {
      return {
        valido: false,
        error:
          'Este viático excede el tope de misión. Selecciona si la empresa cubre el excedente o si se carga al colaborador.',
      };
    }
    if (motivoEfectivo.length < 4) {
      return {
        valido: false,
        error:
          'Debes registrar el motivo de la decisión sobre el excedente (mínimo 4 caracteres).',
      };
    }
  }
  return { valido: true };
}

export function validarDelegacionAprobadorAdmin(params: {
  rolEjecutor: RolEmpresa;
  membresiaAdmin: MembresiaEmpresa;
  delegadoUsuarioId?: string | null;
  membresiasEmpresa: MembresiaEmpresa[];
}): { valido: boolean; error?: string; delegadoUsuarioId?: string } {
  const { rolEjecutor, membresiaAdmin, delegadoUsuarioId, membresiasEmpresa } = params;
  if (rolEjecutor !== 'admin') {
    return {
      valido: false,
      error: 'Solo un administrador puede delegar la aprobación de sus viáticos.',
    };
  }
  if (!membresiaAdmin.activo || membresiaAdmin.rol !== 'admin') {
    return {
      valido: false,
      error: 'Solo una membresía de administrador activa puede delegar.',
    };
  }
  const destino = (delegadoUsuarioId ?? '').trim();
  if (!destino) {
    return { valido: true, delegadoUsuarioId: undefined };
  }
  if (destino === membresiaAdmin.usuarioId) {
    return {
      valido: false,
      error: 'No puedes delegar la aprobación en ti mismo.',
    };
  }
  const membresiaDestino = membresiasEmpresa.find(
    (m) =>
      m.empresaId === membresiaAdmin.empresaId &&
      m.usuarioId === destino &&
      m.activo
  );
  if (!membresiaDestino || membresiaDestino.rol !== 'coordinador') {
    return {
      valido: false,
      error: 'Solo puedes delegar la aprobación en un coordinador activo de la misma empresa.',
    };
  }
  return { valido: true, delegadoUsuarioId: destino };
}

export function obtenerCoordinadoresActivosParaDelegacion(params: {
  empresaId: string;
  membresias: MembresiaEmpresa[];
  usuarios: Usuario[];
}): Array<{ usuarioId: string; nombre: string; email: string }> {
  const { empresaId, membresias, usuarios } = params;
  return membresias
    .filter((m) => m.empresaId === empresaId && m.activo && m.rol === 'coordinador')
    .map((m) => {
      const usr = usuarios.find((u) => u.id === m.usuarioId && u.activo);
      return usr ? { usuarioId: usr.id, nombre: usr.nombre, email: usr.email } : null;
    })
    .filter((x): x is { usuarioId: string; nombre: string; email: string } => Boolean(x));
}

export function tieneCoordinadorODelegadoParaAdmin(params: {
  empresaId: string;
  adminUsuarioId: string;
  membresias: MembresiaEmpresa[];
}): { tieneCoordinadorActivo: boolean; delegadoValidoId?: string } {
  const { empresaId, adminUsuarioId, membresias } = params;
  const empId = typeof empresaId === 'string' ? empresaId.trim() : '';
  const adminId = typeof adminUsuarioId === 'string' ? adminUsuarioId.trim() : '';
  if (!empId || !adminId || !Array.isArray(membresias)) {
    return { tieneCoordinadorActivo: false, delegadoValidoId: undefined };
  }
  const coordinadoresActivos = membresias.filter(
    (m) =>
      typeof m.empresaId === 'string' &&
      m.empresaId.trim() === empId &&
      m.activo === true &&
      m.rol === 'coordinador'
  );
  const adminMembresia = membresias.find(
    (m) =>
      typeof m.empresaId === 'string' &&
      m.empresaId.trim() === empId &&
      typeof m.usuarioId === 'string' &&
      m.usuarioId.trim() === adminId &&
      m.activo === true &&
      m.rol === 'admin'
  );
  const delegadoId =
    typeof adminMembresia?.aprobadorDelegadoId === 'string'
      ? adminMembresia.aprobadorDelegadoId.trim()
      : '';
  const delegadoValido =
    delegadoId !== '' &&
    coordinadoresActivos.some(
      (c) => typeof c.usuarioId === 'string' && c.usuarioId.trim() === delegadoId
    )
      ? delegadoId
      : undefined;

  return {
    tieneCoordinadorActivo: coordinadoresActivos.length > 0,
    delegadoValidoId: delegadoValido,
  };
}

export interface ResumenGastoProyecto {
  aprobadoRD: number;
  pendienteRD: number;
  totalEjecutadoRD: number;
}

export function calcularGastoPorProyecto(
  viaticos: Viatico[]
): Record<string, ResumenGastoProyecto> {
  const mapa: Record<string, ResumenGastoProyecto> = {};

  for (const v of viaticos) {
    if (v.estadoAprobacion === 'rechazado') continue;

    for (const r of v.repartos) {
      if (!mapa[r.proyectoId]) {
        mapa[r.proyectoId] = { aprobadoRD: 0, pendienteRD: 0, totalEjecutadoRD: 0 };
      }
      if (v.estadoAprobacion === 'aprobado') {
        mapa[r.proyectoId].aprobadoRD += r.montoRD;
      } else {
        mapa[r.proyectoId].pendienteRD += r.montoRD;
      }
      mapa[r.proyectoId].totalEjecutadoRD += r.montoRD;
    }
  }

  return mapa;
}

export interface FilaReporteProyectoViaticos {
  proyectoId: string;
  codigoContrato: string;
  nombre: string;
  presupuestoRD: number;
  aprobadoRD: number;
  pendienteRD: number;
  ejecutadoRD: number;
  saldoRD: number;
  excedido: boolean;
}

export function calcularReporteViaticosPorProyecto(
  proyectos: Array<Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre' | 'presupuestoViaticosRD'>>,
  viaticos: Viatico[]
): {
  filas: FilaReporteProyectoViaticos[];
  sinAsignar: { aprobadoRD: number; pendienteRD: number; ejecutadoRD: number };
  totales: {
    presupuestoRD: number;
    aprobadoRD: number;
    pendienteRD: number;
    ejecutadoRD: number;
    saldoRD: number;
  };
} {
  const gastos = calcularGastoPorProyecto(viaticos);

  const filas: FilaReporteProyectoViaticos[] = proyectos.map((p) => {
    const g = gastos[p.id] ?? { aprobadoRD: 0, pendienteRD: 0, totalEjecutadoRD: 0 };
    const presupuestoRD = Number(p.presupuestoViaticosRD.toFixed(2));
    const aprobadoRD = Number(g.aprobadoRD.toFixed(2));
    const pendienteRD = Number(g.pendienteRD.toFixed(2));
    const ejecutadoRD = Number(g.totalEjecutadoRD.toFixed(2));
    const saldoRD = Number((presupuestoRD - ejecutadoRD).toFixed(2));
    return {
      proyectoId: p.id,
      codigoContrato: p.codigoContrato,
      nombre: p.nombre,
      presupuestoRD,
      aprobadoRD,
      pendienteRD,
      ejecutadoRD,
      saldoRD,
      excedido: saldoRD < 0,
    };
  });

  const sin = gastos['sin_asignar'] ?? { aprobadoRD: 0, pendienteRD: 0, totalEjecutadoRD: 0 };
  const sinAsignar = {
    aprobadoRD: Number(sin.aprobadoRD.toFixed(2)),
    pendienteRD: Number(sin.pendienteRD.toFixed(2)),
    ejecutadoRD: Number(sin.totalEjecutadoRD.toFixed(2)),
  };

  const presupuestoTotal = filas.reduce((acc, f) => acc + f.presupuestoRD, 0);
  const aprobadoTotal = filas.reduce((acc, f) => acc + f.aprobadoRD, 0) + sinAsignar.aprobadoRD;
  const pendienteTotal = filas.reduce((acc, f) => acc + f.pendienteRD, 0) + sinAsignar.pendienteRD;
  const ejecutadoTotal = filas.reduce((acc, f) => acc + f.ejecutadoRD, 0) + sinAsignar.ejecutadoRD;

  return {
    filas,
    sinAsignar,
    totales: {
      presupuestoRD: Number(presupuestoTotal.toFixed(2)),
      aprobadoRD: Number(aprobadoTotal.toFixed(2)),
      pendienteRD: Number(pendienteTotal.toFixed(2)),
      ejecutadoRD: Number(ejecutadoTotal.toFixed(2)),
      saldoRD: Number((presupuestoTotal - ejecutadoTotal).toFixed(2)),
    },
  };
}

// ============================================================================
// B5. Reporte de viáticos y rentas por Misión + CSV
// ============================================================================

export interface DesgloseMisionCargoCategoria {
  cargoCodigo: string;
  cargoEtiqueta: string;
  categoria: CategoriaViatico;
  cantidadRegistros: number;
  topeRD?: number;
  gastoTotalRD: number;
  aprobadoEmpresaRD: number;
  cargoColaboradorRD: number;
  pendienteRD: number;
  excedenteRD: number;
}

export interface FilaReporteMisionViaticos {
  misionId: string;
  nombre: string;
  zona: string;
  provincia: string;
  fechaInicio: string;
  fechaFin: string;
  cantidadViaticos: number;
  aprobadoEmpresaRD: number;
  cargoColaboradorRD: number;
  pendienteRD: number;
  excedenteTotalRD: number;
  costoRentasRD: number;
  totalCostoEmpresaRD: number;
  desglose: DesgloseMisionCargoCategoria[];
}

export interface ReporteViaticosPorMision {
  misiones: FilaReporteMisionViaticos[];
  sinMision: {
    cantidadViaticos: number;
    aprobadoEmpresaRD: number;
    pendienteRD: number;
  };
  totales: {
    aprobadoEmpresaRD: number;
    cargoColaboradorRD: number;
    pendienteRD: number;
    costoRentasRD: number;
    totalCostoEmpresaRD: number;
  };
}

export function calcularReporteViaticosPorMision(params: {
  misiones: Mision[];
  viaticos: Viatico[];
  rentas?: Renta[];
  cargos?: CargoConfig[];
  config?: ConfiguracionEmpresa;
}): ReporteViaticosPorMision {
  const { misiones, viaticos, rentas = [], cargos = [], config } = params;

  const filasMision: FilaReporteMisionViaticos[] = misiones.map((m) => {
    const viaticosMision = viaticos.filter(
      (v) => v.misionId === m.id && v.estadoAprobacion !== 'rechazado'
    );
    const desgloseMapa = new Map<string, DesgloseMisionCargoCategoria>();

    let aprobadoEmpresaRD = 0;
    let cargoColaboradorRD = 0;
    let pendienteRD = 0;
    let excedenteTotalRD = 0;

    for (const v of viaticosMision) {
      const cargoCodigo = v.cargoUsado || 'administrativo';
      const key = `${cargoCodigo}::${v.categoria}`;
      const topeCfg =
        v.topeAplicadoRD ??
        (config
          ? obtenerTopeViaticoParaCargoCategoria({
              config,
              cargoCodigo,
              categoria: v.categoria,
              fechaCalculoIso: v.fechaIso || m.fechaInicio,
            })?.montoMaximoPorMisionRD
          : undefined);

      if (!desgloseMapa.has(key)) {
        desgloseMapa.set(key, {
          cargoCodigo,
          cargoEtiqueta: resolverEtiquetaCargo(cargoCodigo, cargos),
          categoria: v.categoria,
          cantidadRegistros: 0,
          topeRD: topeCfg,
          gastoTotalRD: 0,
          aprobadoEmpresaRD: 0,
          cargoColaboradorRD: 0,
          pendienteRD: 0,
          excedenteRD: 0,
        });
      }

      const item = desgloseMapa.get(key)!;
      item.cantidadRegistros += 1;
      item.gastoTotalRD = Number((item.gastoTotalRD + v.montoRD).toFixed(2));
      const exc = v.excedenteRD ?? 0;
      item.excedenteRD = Number((item.excedenteRD + exc).toFixed(2));
      excedenteTotalRD += exc;

      if (v.estadoAprobacion === 'aprobado') {
        const cargoCol = v.montoCargoColaboradorRD ?? 0;
        const empMonto =
          v.montoAprobadoEmpresaRD ?? Math.max(0, Number((v.montoRD - cargoCol).toFixed(2)));
        item.aprobadoEmpresaRD = Number((item.aprobadoEmpresaRD + empMonto).toFixed(2));
        item.cargoColaboradorRD = Number((item.cargoColaboradorRD + cargoCol).toFixed(2));
        aprobadoEmpresaRD += empMonto;
        cargoColaboradorRD += cargoCol;
      } else {
        item.pendienteRD = Number((item.pendienteRD + v.montoRD).toFixed(2));
        pendienteRD += v.montoRD;
      }
    }

    const costoRentasRD = rentas
      .filter((r) => r.misionId === m.id && r.estado !== 'cancelada')
      .reduce((sum, r) => sum + r.costoTotalRD, 0);

    return {
      misionId: m.id,
      nombre: m.nombre,
      zona: m.zona,
      provincia: m.provincia,
      fechaInicio: m.fechaInicio,
      fechaFin: m.fechaFin,
      cantidadViaticos: viaticosMision.length,
      aprobadoEmpresaRD: Number(aprobadoEmpresaRD.toFixed(2)),
      cargoColaboradorRD: Number(cargoColaboradorRD.toFixed(2)),
      pendienteRD: Number(pendienteRD.toFixed(2)),
      excedenteTotalRD: Number(excedenteTotalRD.toFixed(2)),
      costoRentasRD: Number(costoRentasRD.toFixed(2)),
      totalCostoEmpresaRD: Number((aprobadoEmpresaRD + costoRentasRD).toFixed(2)),
      desglose: Array.from(desgloseMapa.values()).sort((a, b) =>
        `${a.cargoEtiqueta}-${a.categoria}`.localeCompare(`${b.cargoEtiqueta}-${b.categoria}`)
      ),
    };
  });

  const sueltos = viaticos.filter((v) => !v.misionId && v.estadoAprobacion !== 'rechazado');
  const sinMision = {
    cantidadViaticos: sueltos.length,
    aprobadoEmpresaRD: Number(
      sueltos
        .filter((v) => v.estadoAprobacion === 'aprobado')
        .reduce((sum, v) => sum + (v.montoAprobadoEmpresaRD ?? v.montoRD), 0)
        .toFixed(2)
    ),
    pendienteRD: Number(
      sueltos
        .filter((v) => v.estadoAprobacion === 'pendiente')
        .reduce((sum, v) => sum + v.montoRD, 0)
        .toFixed(2)
    ),
  };

  const rentasSinMision = rentas
    .filter((r) => !r.misionId && r.estado !== 'cancelada')
    .reduce((sum, r) => sum + r.costoTotalRD, 0);

  const aprobadoTotal =
    filasMision.reduce((s, f) => s + f.aprobadoEmpresaRD, 0) + sinMision.aprobadoEmpresaRD;
  const colaboradorTotal = filasMision.reduce((s, f) => s + f.cargoColaboradorRD, 0);
  const pendienteTotal =
    filasMision.reduce((s, f) => s + f.pendienteRD, 0) + sinMision.pendienteRD;
  const rentasTotal =
    filasMision.reduce((s, f) => s + f.costoRentasRD, 0) + rentasSinMision;

  return {
    misiones: filasMision,
    sinMision,
    totales: {
      aprobadoEmpresaRD: Number(aprobadoTotal.toFixed(2)),
      cargoColaboradorRD: Number(colaboradorTotal.toFixed(2)),
      pendienteRD: Number(pendienteTotal.toFixed(2)),
      costoRentasRD: Number(rentasTotal.toFixed(2)),
      totalCostoEmpresaRD: Number((aprobadoTotal + rentasTotal).toFixed(2)),
    },
  };
}

function escaparCsvCampo(valor: string | number | undefined): string {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? String(valor) : '0';
  }
  const txt = String(valor ?? '');
  const seguro = /^[=+\-@\t\r]/.test(txt) ? `'${txt}` : txt;
  if (/[",\n\r]/.test(seguro)) {
    return `"${seguro.replace(/"/g, '""')}"`;
  }
  return seguro;
}

export function generarCsvReporteMisiones(reporte: ReporteViaticosPorMision): string {
  const encabezados = [
    'Mision',
    'Zona',
    'Provincia',
    'Fecha Inicio',
    'Fecha Fin',
    'Cargo',
    'Categoria',
    'Tope RD$',
    'Gasto Total RD$',
    'Aprobado Empresa RD$',
    'Cargo Colaborador RD$',
    'Pendiente RD$',
    'Rentas Mision RD$',
    'Total Costo Empresa RD$',
  ];
  const lineas: string[] = [encabezados.map(escaparCsvCampo).join(',')];

  for (const m of reporte.misiones) {
    if (m.desglose.length === 0) {
      lineas.push(
        [
          m.nombre,
          m.zona,
          m.provincia,
          m.fechaInicio,
          m.fechaFin,
          'Sin gastos',
          '-',
          '',
          0,
          0,
          0,
          0,
          m.costoRentasRD,
          m.totalCostoEmpresaRD,
        ]
          .map(escaparCsvCampo)
          .join(',')
      );
      continue;
    }

    for (const d of m.desglose) {
      lineas.push(
        [
          m.nombre,
          m.zona,
          m.provincia,
          m.fechaInicio,
          m.fechaFin,
          d.cargoEtiqueta,
          d.categoria,
          d.topeRD !== undefined ? d.topeRD : 'Sin tope',
          d.gastoTotalRD,
          d.aprobadoEmpresaRD,
          d.cargoColaboradorRD,
          d.pendienteRD,
          m.costoRentasRD,
          m.totalCostoEmpresaRD,
        ]
          .map(escaparCsvCampo)
          .join(',')
      );
    }
  }

  return lineas.join('\n');
}

// ============================================================================
// B6. Consolidado mensual de viáticos para rendición administrativa (PDF)
// ============================================================================

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function extraerMesesDisponiblesViaticos(viaticos: Viatico[]): string[] {
  const meses = new Set<string>();
  for (const v of viaticos) {
    if (typeof v.fechaIso === 'string' && /^\d{4}-\d{2}/.test(v.fechaIso)) {
      meses.add(v.fechaIso.slice(0, 7));
    }
  }
  return Array.from(meses).sort((a, b) => b.localeCompare(a));
}

export function formatearMesIso(mesIso: string): string {
  if (!mesIso || mesIso === 'ALL') return 'Todos los meses';
  const match = /^(\d{4})-(\d{2})$/.exec(mesIso.trim());
  if (!match) return mesIso;
  const anio = match[1];
  const mesIdx = Number(match[2]) - 1;
  const nombreMes = MESES_ES[mesIdx] ?? match[2];
  return `${nombreMes} ${anio}`;
}

export function filtrarViaticosPorMes(viaticos: Viatico[], mesIso: string): Viatico[] {
  if (!mesIso || mesIso === 'ALL') return viaticos;
  return viaticos.filter((v) => typeof v.fechaIso === 'string' && v.fechaIso.startsWith(mesIso));
}

export interface ValidacionRangoFechasViaticos {
  valido: boolean;
  error?: string;
}

export function validarRangoFechasViaticos(
  fechaDesde?: string,
  fechaHasta?: string
): ValidacionRangoFechasViaticos {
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

function formatearFechaCortaEs(fechaIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fechaIso.trim());
  if (!match) return fechaIso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatearRangoFechasEtiqueta(
  fechaDesde?: string,
  fechaHasta?: string
): string {
  const desde = (fechaDesde ?? '').trim();
  const hasta = (fechaHasta ?? '').trim();
  if (desde && hasta) {
    if (desde === hasta) return formatearFechaCortaEs(desde);
    return `${formatearFechaCortaEs(desde)} – ${formatearFechaCortaEs(hasta)}`;
  }
  if (desde) return `Desde ${formatearFechaCortaEs(desde)}`;
  if (hasta) return `Hasta ${formatearFechaCortaEs(hasta)}`;
  return 'Todos los meses';
}

export function filtrarViaticosPorRangoFechas(
  viaticos: Viatico[],
  fechaDesde?: string,
  fechaHasta?: string
): Viatico[] {
  const desde = (fechaDesde ?? '').trim();
  const hasta = (fechaHasta ?? '').trim();
  if (!desde && !hasta) return viaticos;
  if (desde && hasta && desde > hasta) return [];
  return viaticos.filter((v) => {
    if (typeof v.fechaIso !== 'string' || !v.fechaIso.trim()) return false;
    const fecha = v.fechaIso.slice(0, 10);
    if (desde && fecha < desde) return false;
    if (hasta && fecha > hasta) return false;
    return true;
  });
}

export type PresetRangoFechasOperacion =
  | 'hoy'
  | 'ultimos_7'
  | 'ultimos_30'
  | 'este_mes'
  | 'mes_anterior';

export function obtenerHoySantoDomingoIso(ahora: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santo_Domingo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(ahora);
  } catch {
    return ahora.toISOString().slice(0, 10);
  }
}

export function calcularRangoFechaPreset(
  preset: PresetRangoFechasOperacion,
  hoyIso: string = obtenerHoySantoDomingoIso()
): { fechaDesde: string; fechaHasta: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoyIso.trim());
  const anio = match ? Number(match[1]) : new Date().getUTCFullYear();
  const mes = match ? Number(match[2]) : new Date().getUTCMonth() + 1;
  const dia = match ? Number(match[3]) : new Date().getUTCDate();

  const baseDate = new Date(Date.UTC(anio, mes - 1, dia));
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  const hoyNormalizado = toIso(baseDate);

  if (preset === 'hoy') {
    return { fechaDesde: hoyNormalizado, fechaHasta: hoyNormalizado };
  }
  if (preset === 'ultimos_7') {
    const inicio = new Date(baseDate);
    inicio.setUTCDate(inicio.getUTCDate() - 6);
    return { fechaDesde: toIso(inicio), fechaHasta: hoyNormalizado };
  }
  if (preset === 'ultimos_30') {
    const inicio = new Date(baseDate);
    inicio.setUTCDate(inicio.getUTCDate() - 29);
    return { fechaDesde: toIso(inicio), fechaHasta: hoyNormalizado };
  }
  if (preset === 'este_mes') {
    const primerDia = `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-01`;
    return { fechaDesde: primerDia, fechaHasta: hoyNormalizado };
  }

  const primerDiaMesActual = new Date(Date.UTC(anio, mes - 1, 1));
  const ultimoDiaMesAnt = new Date(primerDiaMesActual);
  ultimoDiaMesAnt.setUTCDate(0);
  const primerDiaMesAnt = new Date(
    Date.UTC(ultimoDiaMesAnt.getUTCFullYear(), ultimoDiaMesAnt.getUTCMonth(), 1)
  );
  return { fechaDesde: toIso(primerDiaMesAnt), fechaHasta: toIso(ultimoDiaMesAnt) };
}

export interface CriteriosFiltroViaticos {
  mesIso?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  categoria?: CategoriaViatico | 'ALL';
  estado?: EstadoAprobacionViatico | 'ALL';
  estados?: EstadoAprobacionViatico[];
}

export function filtrarViaticosConCriterios(
  viaticos: Viatico[],
  criterios: CriteriosFiltroViaticos
): Viatico[] {
  const {
    mesIso = 'ALL',
    fechaDesde,
    fechaHasta,
    categoria = 'ALL',
    estado = 'ALL',
    estados,
  } = criterios;

  const tieneRango = Boolean((fechaDesde ?? '').trim() || (fechaHasta ?? '').trim());
  const porFecha = tieneRango
    ? filtrarViaticosPorRangoFechas(viaticos, fechaDesde, fechaHasta)
    : filtrarViaticosPorMes(viaticos, mesIso);

  const tieneMultiEstado = Array.isArray(estados) && estados.length > 0;

  return porFecha.filter((v) => {
    if (categoria !== 'ALL' && v.categoria !== categoria) return false;
    if (tieneMultiEstado) {
      return estados.includes(v.estadoAprobacion);
    }
    if (estado !== 'ALL' && v.estadoAprobacion !== estado) return false;
    return true;
  });
}

export function filtrarViaticosPorProyecto(
  viaticos: Viatico[],
  proyectoId?: string
): Viatico[] {
  if (!proyectoId || proyectoId === 'ALL') return viaticos;
  return viaticos.filter((v) => {
    if (v.repartos.length === 0) {
      return proyectoId === 'sin_asignar';
    }
    return v.repartos.some((r) => r.proyectoId === proyectoId);
  });
}

export interface ResumenConsolidadoCategoria {
  categoria: CategoriaViatico;
  cantidad: number;
  itbisRD: number;
  montoTotalRD: number;
  aprobadoEmpresaRD: number;
  cargoColaboradorRD: number;
  pendienteRD: number;
  rechazadoRD: number;
}

export interface ResumenConsolidadoProyecto {
  proyectoId: string;
  codigoContrato: string;
  nombre: string;
  presupuestoRD: number;
  aprobadoEmpresaRD: number;
  pendienteRD: number;
  totalImputadoRD: number;
  saldoRD: number;
  porcentajeEjecucionPct: number | null;
  excedido: boolean;
  cantidadComprobantes: number;
  porCategoria: Partial<Record<CategoriaViatico, number>>;
}

export interface ResumenConsolidadoColaborador {
  nombre: string;
  cargoEtiqueta: string;
  cantidad: number;
  aprobadoEmpresaRD: number;
  cargoColaboradorRD: number;
  pendienteRD: number;
  rechazadoRD: number;
  totalSolicitadoRD: number;
}

export interface ResumenConsolidadoMision {
  misionId: string;
  nombre: string;
  zona: string;
  provincia: string;
  cantidad: number;
  aprobadoEmpresaRD: number;
  cargoColaboradorRD: number;
  pendienteRD: number;
  rechazadoRD: number;
  totalSolicitadoRD: number;
}

export interface DetalleConsolidadoViatico {
  id: string;
  fechaIso: string;
  timestampAST: string;
  creadoPorNombre: string;
  cargoEtiqueta: string;
  categoria: CategoriaViatico;
  comercio: string;
  metodo: string;
  ncf: string;
  misionNombre?: string;
  proyectosResumen: string;
  itbisRD: number;
  montoRD: number;
  montoOriginalRD?: number;
  montoAprobadoEmpresaRD: number;
  montoCargoColaboradorRD: number;
  estadoAprobacion: EstadoAprobacionViatico;
  motivo: string;
  tieneComprobante: boolean;
  distanceKm?: number;
  galonesCargados?: number;
  excedenteRD?: number;
  topeAplicadoRD?: number;
  decisionExcedente?: DecisionExcedenteViatico;
}

export interface ConsolidadoViaticosMensual {
  mesIso: string;
  proyectoIdFiltro: string;
  etiquetaPeriodo: string;
  resumen: {
    cantidadRegistros: number;
    cantidadAprobados: number;
    cantidadPendientes: number;
    cantidadRechazados: number;
    montoTotalRD: number;
    itbisTotalRD: number;
    aprobadoEmpresaRD: number;
    cargoColaboradorRD: number;
    pendienteRD: number;
    rechazadoRD: number;
  };
  resumenProyectos: {
    cantidadProyectos: number;
    presupuestoTotalRD: number;
    aprobadoTotalRD: number;
    pendienteTotalRD: number;
    totalImputadoRD: number;
    saldoTotalRD: number;
    proyectosExcedidos: number;
  };
  porCategoria: ResumenConsolidadoCategoria[];
  porProyecto: ResumenConsolidadoProyecto[];
  porColaborador: ResumenConsolidadoColaborador[];
  porMision: ResumenConsolidadoMision[];
  detalle: DetalleConsolidadoViatico[];
}

export function consolidarViaticosMensual(params: {
  viaticos: Viatico[];
  proyectos: Array<
    Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre'> & {
      presupuestoViaticosRD?: number;
    }
  >;
  misiones?: Array<Pick<Mision, 'id' | 'nombre' | 'zona' | 'provincia'>>;
  cargos?: CargoConfig[];
  mesIso?: string;
  fechaDesde?: string;
  fechaHasta?: string;
  proyectoIdFiltro?: string;
  incluirProyectosSinMovimientos?: boolean;
}): ConsolidadoViaticosMensual {
  const {
    viaticos,
    proyectos,
    misiones = [],
    cargos = [],
    mesIso = 'ALL',
    fechaDesde,
    fechaHasta,
    proyectoIdFiltro = 'ALL',
    incluirProyectosSinMovimientos = false,
  } = params;

  const tieneRangoPersonalizado = Boolean(
    (fechaDesde ?? '').trim() || (fechaHasta ?? '').trim()
  );
  const filtradosMes = tieneRangoPersonalizado
    ? filtrarViaticosPorRangoFechas(viaticos, fechaDesde, fechaHasta)
    : filtrarViaticosPorMes(viaticos, mesIso);
  const filtrados = filtrarViaticosPorProyecto(filtradosMes, proyectoIdFiltro);
  const tieneFiltroProyecto = Boolean(proyectoIdFiltro && proyectoIdFiltro !== 'ALL');
  const etiquetaPeriodo = tieneRangoPersonalizado
    ? formatearRangoFechasEtiqueta(fechaDesde, fechaHasta)
    : formatearMesIso(mesIso);

  let cantidadAprobados = 0;
  let cantidadPendientes = 0;
  let cantidadRechazados = 0;
  let montoTotalRD = 0;
  let itbisTotalRD = 0;
  let aprobadoEmpresaRD = 0;
  let cargoColaboradorRD = 0;
  let pendienteRD = 0;
  let rechazadoRD = 0;

  const mapaCategoria = new Map<CategoriaViatico, ResumenConsolidadoCategoria>();
  const mapaProyecto = new Map<
    string,
    {
      aprobadoRD: number;
      pendienteRD: number;
      comprobanteIds: Set<string>;
      porCategoria: Partial<Record<CategoriaViatico, number>>;
    }
  >();
  const mapaColaborador = new Map<string, ResumenConsolidadoColaborador>();
  const mapaMision = new Map<string, ResumenConsolidadoMision>();

  if (incluirProyectosSinMovimientos) {
    for (const p of proyectos) {
      if (tieneFiltroProyecto && p.id !== proyectoIdFiltro) continue;
      mapaProyecto.set(p.id, {
        aprobadoRD: 0,
        pendienteRD: 0,
        comprobanteIds: new Set(),
        porCategoria: {},
      });
    }
  }

  const detalle: DetalleConsolidadoViatico[] = [];

  const ordenados = [...filtrados].sort((a, b) => {
    const cmpFecha = a.fechaIso.localeCompare(b.fechaIso);
    if (cmpFecha !== 0) return cmpFecha;
    return a.timestampAST.localeCompare(b.timestampAST);
  });

  for (const v of ordenados) {
    const lineasBase =
      v.repartos.length > 0 ? v.repartos : [{ proyectoId: 'sin_asignar', montoRD: v.montoRD }];
    const lineasReparto = tieneFiltroProyecto
      ? lineasBase.filter((r) => r.proyectoId === proyectoIdFiltro)
      : lineasBase;

    const montoBaseEmpresa =
      v.estadoAprobacion === 'aprobado'
        ? (v.montoAprobadoEmpresaRD ??
          Math.max(0, Number((v.montoRD - (v.montoCargoColaboradorRD ?? 0)).toFixed(2))))
        : v.montoRD;

    const montoImputadoFiltro = lineasReparto.reduce((s, r) => s + r.montoRD, 0);
    const proporcionFiltro =
      tieneFiltroProyecto && montoBaseEmpresa > 0
        ? Math.min(1, montoImputadoFiltro / montoBaseEmpresa)
        : 1;

    const montoEfectivo = tieneFiltroProyecto
      ? v.estadoAprobacion === 'aprobado'
        ? Number(
            (
              montoImputadoFiltro +
              (v.montoCargoColaboradorRD ?? 0) * proporcionFiltro
            ).toFixed(2)
          )
        : Number(montoImputadoFiltro.toFixed(2))
      : v.montoRD;

    const itbisEfectivo = tieneFiltroProyecto
      ? Number((v.itbisRD * proporcionFiltro).toFixed(2))
      : v.itbisRD;

    montoTotalRD += montoEfectivo;
    itbisTotalRD += itbisEfectivo;

    let empMonto = 0;
    let colCargo = 0;
    let pendMonto = 0;
    let rechMonto = 0;

    if (v.estadoAprobacion === 'aprobado') {
      cantidadAprobados += 1;
      colCargo = tieneFiltroProyecto
        ? Number(((v.montoCargoColaboradorRD ?? 0) * proporcionFiltro).toFixed(2))
        : (v.montoCargoColaboradorRD ?? 0);
      empMonto = tieneFiltroProyecto
        ? Number(montoImputadoFiltro.toFixed(2))
        : montoBaseEmpresa;
      aprobadoEmpresaRD += empMonto;
      cargoColaboradorRD += colCargo;
    } else if (v.estadoAprobacion === 'rechazado') {
      cantidadRechazados += 1;
      rechMonto = montoEfectivo;
      rechazadoRD += rechMonto;
    } else {
      cantidadPendientes += 1;
      pendMonto = montoEfectivo;
      pendienteRD += pendMonto;
    }

    // Por categoría
    if (!mapaCategoria.has(v.categoria)) {
      mapaCategoria.set(v.categoria, {
        categoria: v.categoria,
        cantidad: 0,
        itbisRD: 0,
        montoTotalRD: 0,
        aprobadoEmpresaRD: 0,
        cargoColaboradorRD: 0,
        pendienteRD: 0,
        rechazadoRD: 0,
      });
    }
    const catItem = mapaCategoria.get(v.categoria)!;
    catItem.cantidad += 1;
    catItem.itbisRD = Number((catItem.itbisRD + itbisEfectivo).toFixed(2));
    catItem.montoTotalRD = Number((catItem.montoTotalRD + montoEfectivo).toFixed(2));
    catItem.aprobadoEmpresaRD = Number((catItem.aprobadoEmpresaRD + empMonto).toFixed(2));
    catItem.cargoColaboradorRD = Number((catItem.cargoColaboradorRD + colCargo).toFixed(2));
    catItem.pendienteRD = Number((catItem.pendienteRD + pendMonto).toFixed(2));
    catItem.rechazadoRD = Number((catItem.rechazadoRD + rechMonto).toFixed(2));

    // Por colaborador
    const cargoEtiqueta = v.cargoUsado
      ? resolverEtiquetaCargo(v.cargoUsado, cargos)
      : 'Sin cargo';
    const colabKey = `${v.creadoPorNombre}::${cargoEtiqueta}`;
    if (!mapaColaborador.has(colabKey)) {
      mapaColaborador.set(colabKey, {
        nombre: v.creadoPorNombre,
        cargoEtiqueta,
        cantidad: 0,
        aprobadoEmpresaRD: 0,
        cargoColaboradorRD: 0,
        pendienteRD: 0,
        rechazadoRD: 0,
        totalSolicitadoRD: 0,
      });
    }
    const colabItem = mapaColaborador.get(colabKey)!;
    colabItem.cantidad += 1;
    colabItem.aprobadoEmpresaRD = Number((colabItem.aprobadoEmpresaRD + empMonto).toFixed(2));
    colabItem.cargoColaboradorRD = Number((colabItem.cargoColaboradorRD + colCargo).toFixed(2));
    colabItem.pendienteRD = Number((colabItem.pendienteRD + pendMonto).toFixed(2));
    colabItem.rechazadoRD = Number((colabItem.rechazadoRD + rechMonto).toFixed(2));
    colabItem.totalSolicitadoRD = Number((colabItem.totalSolicitadoRD + montoEfectivo).toFixed(2));

    // Por misión
    const misionObj = v.misionId ? misiones.find((m) => m.id === v.misionId) : undefined;
    const misionKey = misionObj?.id || 'sin_mision';
    if (!mapaMision.has(misionKey)) {
      mapaMision.set(misionKey, {
        misionId: misionKey,
        nombre: misionObj ? misionObj.nombre : 'Gastos sin misión asignada',
        zona: misionObj?.zona || '—',
        provincia: misionObj?.provincia || '—',
        cantidad: 0,
        aprobadoEmpresaRD: 0,
        cargoColaboradorRD: 0,
        pendienteRD: 0,
        rechazadoRD: 0,
        totalSolicitadoRD: 0,
      });
    }
    const misItem = mapaMision.get(misionKey)!;
    misItem.cantidad += 1;
    misItem.aprobadoEmpresaRD = Number((misItem.aprobadoEmpresaRD + empMonto).toFixed(2));
    misItem.cargoColaboradorRD = Number((misItem.cargoColaboradorRD + colCargo).toFixed(2));
    misItem.pendienteRD = Number((misItem.pendienteRD + pendMonto).toFixed(2));
    misItem.rechazadoRD = Number((misItem.rechazadoRD + rechMonto).toFixed(2));
    misItem.totalSolicitadoRD = Number((misItem.totalSolicitadoRD + montoEfectivo).toFixed(2));

    // Por proyecto (excluye rechazados, consistente con calcularGastoPorProyecto)
    if (v.estadoAprobacion !== 'rechazado') {
      for (const r of lineasReparto) {
        if (!mapaProyecto.has(r.proyectoId)) {
          mapaProyecto.set(r.proyectoId, {
            aprobadoRD: 0,
            pendienteRD: 0,
            comprobanteIds: new Set(),
            porCategoria: {},
          });
        }
        const proyItem = mapaProyecto.get(r.proyectoId)!;
        if (v.estadoAprobacion === 'aprobado') {
          proyItem.aprobadoRD += r.montoRD;
        } else {
          proyItem.pendienteRD += r.montoRD;
        }
        proyItem.comprobanteIds.add(v.id);
        proyItem.porCategoria[v.categoria] = Number(
          ((proyItem.porCategoria[v.categoria] ?? 0) + r.montoRD).toFixed(2)
        );
      }
    }

    const misionNombre = misionObj?.nombre;

    const proyectosResumen = lineasReparto
      .map((r) => {
        if (r.proyectoId === 'sin_asignar') {
          return `Sin asignar (${r.montoRD.toFixed(2)})`;
        }
        const proy = proyectos.find((p) => p.id === r.proyectoId);
        const label = proy ? proy.codigoContrato : r.proyectoId;
        return `${label} (${r.montoRD.toFixed(2)})`;
      })
      .join(', ');

    detalle.push({
      id: v.id,
      fechaIso: v.fechaIso,
      timestampAST: v.timestampAST,
      creadoPorNombre: v.creadoPorNombre,
      cargoEtiqueta,
      categoria: v.categoria,
      comercio: v.comercio,
      metodo: v.metodo,
      ncf: v.ncf || '—',
      misionNombre,
      proyectosResumen,
      itbisRD: Number(itbisEfectivo.toFixed(2)),
      montoRD: Number(montoEfectivo.toFixed(2)),
      montoOriginalRD:
        tieneFiltroProyecto && Math.abs(montoEfectivo - v.montoRD) > 0.01
          ? Number(v.montoRD.toFixed(2))
          : undefined,
      montoAprobadoEmpresaRD: Number(empMonto.toFixed(2)),
      montoCargoColaboradorRD: Number(colCargo.toFixed(2)),
      estadoAprobacion: v.estadoAprobacion,
      motivo: v.motivoRechazo || v.motivoDecision || v.motivoExcedente || v.notas || '—',
      tieneComprobante: Boolean(v.receiptThumbnail || v.pendingReceiptBase64),
      distanceKm: v.distanceKm,
      galonesCargados: v.galonesCargados,
      excedenteRD: v.excedenteRD,
      topeAplicadoRD: v.topeAplicadoRD,
      decisionExcedente: v.decisionExcedente,
    });
  }

  const porCategoria = Array.from(mapaCategoria.values()).sort(
    (a, b) => b.montoTotalRD - a.montoTotalRD
  );

  const porProyecto: ResumenConsolidadoProyecto[] = Array.from(mapaProyecto.entries())
    .map(([proyectoId, vals]) => {
      const aprobado = Number(vals.aprobadoRD.toFixed(2));
      const pendiente = Number(vals.pendienteRD.toFixed(2));
      const totalImputadoRD = Number((aprobado + pendiente).toFixed(2));
      if (proyectoId === 'sin_asignar') {
        return {
          proyectoId,
          codigoContrato: 'SIN ASIGNAR',
          nombre: 'Gastos sin asignar a proyecto',
          presupuestoRD: 0,
          aprobadoEmpresaRD: aprobado,
          pendienteRD: pendiente,
          totalImputadoRD,
          saldoRD: Number((-totalImputadoRD).toFixed(2)),
          porcentajeEjecucionPct: null,
          excedido: false,
          cantidadComprobantes: vals.comprobanteIds.size,
          porCategoria: vals.porCategoria,
        };
      }
      const p = proyectos.find((x) => x.id === proyectoId);
      const presupuestoRD = Number((p?.presupuestoViaticosRD ?? 0).toFixed(2));
      const saldoRD = Number((presupuestoRD - totalImputadoRD).toFixed(2));
      const porcentajeEjecucionPct =
        presupuestoRD > 0 ? Number(((totalImputadoRD / presupuestoRD) * 100).toFixed(1)) : null;
      return {
        proyectoId,
        codigoContrato: p ? p.codigoContrato : proyectoId,
        nombre: p ? p.nombre : proyectoId,
        presupuestoRD,
        aprobadoEmpresaRD: aprobado,
        pendienteRD: pendiente,
        totalImputadoRD,
        saldoRD,
        porcentajeEjecucionPct,
        excedido: presupuestoRD > 0 && saldoRD < 0,
        cantidadComprobantes: vals.comprobanteIds.size,
        porCategoria: vals.porCategoria,
      };
    })
    .sort((a, b) => b.totalImputadoRD - a.totalImputadoRD);

  const presupuestoTotalRD = Number(
    porProyecto
      .filter((p) => p.proyectoId !== 'sin_asignar')
      .reduce((s, p) => s + p.presupuestoRD, 0)
      .toFixed(2)
  );
  const aprobadoProyectosTotalRD = Number(
    porProyecto.reduce((s, p) => s + p.aprobadoEmpresaRD, 0).toFixed(2)
  );
  const pendienteProyectosTotalRD = Number(
    porProyecto.reduce((s, p) => s + p.pendienteRD, 0).toFixed(2)
  );
  const totalImputadoProyectosRD = Number(
    porProyecto.reduce((s, p) => s + p.totalImputadoRD, 0).toFixed(2)
  );

  const porColaborador = Array.from(mapaColaborador.values()).sort(
    (a, b) => b.totalSolicitadoRD - a.totalSolicitadoRD
  );

  const porMision = Array.from(mapaMision.values())
    .filter((m) => m.misionId !== 'sin_mision' || mapaMision.size > 1)
    .sort((a, b) => b.totalSolicitadoRD - a.totalSolicitadoRD);

  return {
    mesIso,
    proyectoIdFiltro,
    etiquetaPeriodo,
    resumen: {
      cantidadRegistros: ordenados.length,
      cantidadAprobados,
      cantidadPendientes,
      cantidadRechazados,
      montoTotalRD: Number(montoTotalRD.toFixed(2)),
      itbisTotalRD: Number(itbisTotalRD.toFixed(2)),
      aprobadoEmpresaRD: Number(aprobadoEmpresaRD.toFixed(2)),
      cargoColaboradorRD: Number(cargoColaboradorRD.toFixed(2)),
      pendienteRD: Number(pendienteRD.toFixed(2)),
      rechazadoRD: Number(rechazadoRD.toFixed(2)),
    },
    resumenProyectos: {
      cantidadProyectos: porProyecto.filter((p) => p.proyectoId !== 'sin_asignar').length,
      presupuestoTotalRD,
      aprobadoTotalRD: aprobadoProyectosTotalRD,
      pendienteTotalRD: pendienteProyectosTotalRD,
      totalImputadoRD: totalImputadoProyectosRD,
      saldoTotalRD: Number((presupuestoTotalRD - totalImputadoProyectosRD).toFixed(2)),
      proyectosExcedidos: porProyecto.filter((p) => p.excedido).length,
    },
    porCategoria,
    porProyecto,
    porColaborador,
    porMision,
    detalle,
  };
}

export interface ResumenCorreoViaticos {
  asunto: string;
  cuerpo: string;
  mailtoHref: string;
}

export function generarResumenCorreoViaticos(params: {
  consolidado: ConsolidadoViaticosMensual;
  empresaNombre: string;
  empresaRnc?: string;
  moneda?: string;
  fileName: string;
  destinatario?: string;
  filtrosEtiqueta?: string;
}): ResumenCorreoViaticos {
  const {
    consolidado,
    empresaNombre,
    empresaRnc,
    moneda = 'RD$',
    fileName,
    destinatario = '',
    filtrosEtiqueta,
  } = params;

  const nombreEmpresaLimpio = (empresaNombre ?? '').trim();
  if (!nombreEmpresaLimpio) {
    throw new Error('Se requiere el nombre de la empresa emisora para generar el resumen de correo.');
  }

  const fmt = (val: number) =>
    `${moneda} ${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const asunto = `Resumen de Viáticos — ${nombreEmpresaLimpio} (${consolidado.etiquetaPeriodo})`;

  const lineas: string[] = [
    `Estimado(a),`,
    ``,
    `Adjunto el resumen detallado de viáticos correspondiente a ${consolidado.etiquetaPeriodo} para ${nombreEmpresaLimpio}${empresaRnc ? ` (RNC ${empresaRnc})` : ''}.`,
  ];

  if (filtrosEtiqueta) {
    lineas.push(`Alcance / Filtros: ${filtrosEtiqueta}`);
  }

  lineas.push(
    ``,
    `RESUMEN EJECUTIVO`,
    `- Comprobantes incluidos: ${consolidado.resumen.cantidadRegistros} (${consolidado.resumen.cantidadAprobados} aprob., ${consolidado.resumen.cantidadPendientes} pend., ${consolidado.resumen.cantidadRechazados} rech.)`,
    `- Aprobado empresa: ${fmt(consolidado.resumen.aprobadoEmpresaRD)}`,
    `- Pendiente de revisión: ${fmt(consolidado.resumen.pendienteRD)}`,
    `- Cargo a colaborador: ${fmt(consolidado.resumen.cargoColaboradorRD)}`,
    `- Rechazado: ${fmt(consolidado.resumen.rechazadoRD)}`,
    `- ITBIS fiscal registrado: ${fmt(consolidado.resumen.itbisTotalRD)}`,
    `- Total bruto reportado: ${fmt(consolidado.resumen.montoTotalRD)}`
  );

  if (consolidado.porCategoria.length > 0) {
    lineas.push(``, `DESGLOSE POR CATEGORÍA`);
    for (const c of consolidado.porCategoria) {
      lineas.push(
        `- ${c.categoria} (${c.cantidad}): ${fmt(c.montoTotalRD)} · Aprob. empresa: ${fmt(c.aprobadoEmpresaRD)}`
      );
    }
  }

  if (consolidado.porProyecto.length > 0) {
    lineas.push(``, `TOTALES E IMPUTACIÓN POR PROYECTO`);
    for (const p of consolidado.porProyecto.slice(0, 8)) {
      const infoPresup =
        p.presupuestoRD > 0
          ? ` · Presup: ${fmt(p.presupuestoRD)} · Saldo: ${fmt(p.saldoRD)}${p.excedido ? ' [EXCEDIDO]' : ''}`
          : '';
      lineas.push(
        `- ${p.codigoContrato} (${p.nombre}): ${fmt(p.totalImputadoRD)} (Aprob: ${fmt(p.aprobadoEmpresaRD)} · Pend: ${fmt(p.pendienteRD)})${infoPresup}`
      );
    }
    if (consolidado.porProyecto.length > 8) {
      lineas.push(`- (+${consolidado.porProyecto.length - 8} proyectos adicionales en el PDF adjunto)`);
    }
  }

  lineas.push(
    ``,
    `Documento PDF generado: ${fileName}`,
    `Nota: El detalle completo de cada comprobante (NCF, repartos, misiones y observaciones) se encuentra en el archivo PDF.`
  );

  const cuerpo = lineas.join('\n');
  const mailtoHref = `mailto:${encodeURIComponent(destinatario.trim())}?subject=${encodeURIComponent(
    asunto
  )}&body=${encodeURIComponent(cuerpo)}`;

  return { asunto, cuerpo, mailtoHref };
}

// ============================================================================
// B7. Normalización de análisis IA de comprobantes de viáticos
// ============================================================================

export interface CargoReciboExtraido {
  descripcion: string;
  montoRD: number;
}

export interface ResultadoAnalisisRecibo {
  merchant: string;
  amountRD: number;
  subtotalRD: number;
  itbisRD: number;
  otrosCargosRD: number;
  cargos: CargoReciboExtraido[];
  ncf: string;
  requiereNcf: boolean;
  category: CategoriaViatico;
  dateIso: string;
  notes: string;
  confidence: 'alta' | 'media' | 'baja';
}

const CATEGORIAS_VALIDAS_RECEIPT: CategoriaViatico[] = [
  'Combustible',
  'Dieta',
  'Hospedaje',
  'Peaje',
  'Materiales',
  'Otro',
];

function normalizarNumeroPositivo(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(String(val ?? '').replace(/,/g, '').trim());
  if (!Number.isFinite(n) || n < 0) return 0;
  return Number(n.toFixed(2));
}

function normalizarFechaRecibo(rawDate: unknown, fallbackDateIso: string): string {
  const txt = String(rawDate ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(txt)) {
    const [, mm, dd] = txt.split('-').map(Number);
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) return txt;
  }
  const dmy = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(txt);
  if (dmy) {
    const dd = Number(dmy[1]);
    const mm = Number(dmy[2]);
    const yyyy = dmy[3];
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }
  return fallbackDateIso;
}

function normalizarCategoriaRecibo(rawCat: unknown): CategoriaViatico {
  const norm = String(rawCat ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const found = CATEGORIAS_VALIDAS_RECEIPT.find(
    (c) =>
      c
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') === norm
  );
  return found ?? 'Otro';
}

function normalizarNcfRecibo(rawNcf: unknown): string {
  const limpio = String(rawNcf ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (
    !limpio ||
    limpio === 'N/A' ||
    limpio === 'NA' ||
    limpio === 'NOAPLICA' ||
    limpio === 'NINGUNO' ||
    limpio === 'NULL' ||
    limpio === '-'
  ) {
    return '';
  }
  return limpio;
}

export function normalizarResultadoAnalisisRecibo(
  raw: unknown,
  fallbackDateIso: string = new Date().toISOString().slice(0, 10)
): ResultadoAnalisisRecibo {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const merchant = String(obj.merchant ?? '').trim();
  const subtotalRD = normalizarNumeroPositivo(obj.subtotalRD);
  const itbisRD = normalizarNumeroPositivo(obj.itbisRD);
  const otrosCargosRD = normalizarNumeroPositivo(obj.otrosCargosRD);

  const cargosCrudos = Array.isArray(obj.cargos) ? obj.cargos : [];
  const cargos: CargoReciboExtraido[] = [];
  for (const c of cargosCrudos) {
    if (!c || typeof c !== 'object') continue;
    const rec = c as Record<string, unknown>;
    const descripcion = String(rec.descripcion ?? '').trim();
    const montoRD = normalizarNumeroPositivo(rec.montoRD);
    if (descripcion && montoRD >= 0) {
      cargos.push({ descripcion, montoRD });
    }
  }

  let amountRD = normalizarNumeroPositivo(obj.amountRD);
  if (amountRD <= 0 && (subtotalRD > 0 || itbisRD > 0 || otrosCargosRD > 0)) {
    amountRD = Number((subtotalRD + itbisRD + otrosCargosRD).toFixed(2));
  }

  const ncf = normalizarNcfRecibo(obj.ncf);
  const requiereNcf = Boolean(ncf) || obj.requiereNcf === true;
  const category = normalizarCategoriaRecibo(obj.category);
  const dateIso = normalizarFechaRecibo(obj.dateIso, fallbackDateIso);

  let notes = String(obj.notes ?? '').trim();
  if (!notes && cargos.length > 0) {
    notes = cargos.map((c) => `${c.descripcion}: RD$ ${c.montoRD.toFixed(2)}`).join(' · ');
  }

  const confRaw = String(obj.confidence ?? '')
    .trim()
    .toLowerCase();
  const confidence: 'alta' | 'media' | 'baja' =
    confRaw === 'alta' || confRaw === 'media' || confRaw === 'baja' ? confRaw : 'media';

  return {
    merchant,
    amountRD,
    subtotalRD,
    itbisRD,
    otrosCargosRD,
    cargos,
    ncf,
    requiereNcf,
    category,
    dateIso,
    notes,
    confidence,
  };
}

export interface AlertaTopeCategoriaRecibo {
  aplicaTope: boolean;
  superaTope: boolean;
  categoriaNoPermitida: boolean;
  topePermitidoRD?: number;
  excedenteReciboRD: number;
  cargoCodigo: string;
}

export function evaluarAlertaTopeCategoriaRecibo(params: {
  categoria: CategoriaViatico;
  montoReciboRD: number;
  cargoCodigo: string;
  config?: ConfiguracionEmpresa;
  topeDirecto?: TopeViaticoUsuarioResumen;
  fechaCalculoIso?: string;
}): AlertaTopeCategoriaRecibo {
  const {
    categoria,
    montoReciboRD,
    cargoCodigo,
    config,
    topeDirecto,
    fechaCalculoIso,
  } = params;

  const montoSeguro =
    Number.isFinite(montoReciboRD) && montoReciboRD > 0
      ? Number(montoReciboRD.toFixed(2))
      : 0;

  const topeVigente =
    topeDirecto?.montoMaximoPorMisionRD ??
    (config
      ? obtenerTopeViaticoParaCargoCategoria({
          config,
          cargoCodigo,
          categoria,
          fechaCalculoIso,
        })?.montoMaximoPorMisionRD
      : undefined);

  if (topeVigente === undefined) {
    return {
      aplicaTope: false,
      superaTope: false,
      categoriaNoPermitida: false,
      topePermitidoRD: undefined,
      excedenteReciboRD: 0,
      cargoCodigo,
    };
  }

  const categoriaNoPermitida = topeVigente === 0;
  const excedenteBruto = montoSeguro > topeVigente ? montoSeguro - topeVigente : 0;
  const excedenteReciboRD = Number(excedenteBruto.toFixed(2));
  const superaTope = excedenteReciboRD > 0 || (categoriaNoPermitida && montoSeguro > 0);

  return {
    aplicaTope: true,
    superaTope,
    categoriaNoPermitida,
    topePermitidoRD: topeVigente,
    excedenteReciboRD,
    cargoCodigo,
  };
}

// ============================================================================
// B8. Exportación CSV contable de viáticos filtrados
// ============================================================================

export interface ResultadoCsvViaticosContable {
  csv: string;
  cantidadComprobantes: number;
  cantidadLineas: number;
}

export function generarCsvViaticosContable(params: {
  viaticos: Viatico[];
  proyectos: Array<Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre'>>;
  misiones?: Mision[];
  cargos?: CargoConfig[];
}): ResultadoCsvViaticosContable {
  const { viaticos, proyectos, misiones = [], cargos = [] } = params;

  const ordenados = [...viaticos].sort((a, b) => {
    const fechaCmp = a.fechaIso.localeCompare(b.fechaIso);
    if (fechaCmp !== 0) return fechaCmp;
    return a.timestampAST.localeCompare(b.timestampAST);
  });

  const encabezados = [
    'Viatico_ID',
    'Fecha',
    'Hora_AST',
    'Registrado_Por',
    'Cargo',
    'Categoria',
    'Comercio',
    'NCF',
    'Subtotal_Gravado_RD',
    'ITBIS_RD',
    'Monto_Total_Viatico_RD',
    'Monto_Aprobado_Empresa_RD',
    'Monto_Cargo_Colaborador_RD',
    'Proyecto_Codigo',
    'Proyecto_Nombre',
    'Monto_Reparto_RD',
    'Mision',
    'Metodo',
    'Estado',
    'Decision_Excedente',
    'Motivo_Decision_Notas',
  ];

  const filas: string[] = [encabezados.map(escaparCsvCampo).join(',')];
  let cantidadLineas = 0;

  for (const v of ordenados) {
    const lineasReparto =
      v.repartos.length > 0 ? v.repartos : [{ proyectoId: 'sin_asignar', montoRD: v.montoRD }];
    const cargoEtiqueta = v.cargoUsado
      ? resolverEtiquetaCargo(v.cargoUsado, cargos)
      : 'Sin cargo';
    const misionNombre = v.misionId
      ? misiones.find((m) => m.id === v.misionId)?.nombre || ''
      : '';
    const subtotalGravado = Math.max(0, Number((v.montoRD - v.itbisRD).toFixed(2)));
    const aprobadoEmpresa =
      v.estadoAprobacion === 'aprobado' ? v.montoAprobadoEmpresaRD ?? v.montoRD : 0;
    const cargoColaborador =
      v.estadoAprobacion === 'aprobado' ? v.montoCargoColaboradorRD ?? 0 : 0;
    const motivoNotas = v.motivoRechazo || v.motivoDecision || v.motivoExcedente || v.notas || '';

    for (const r of lineasReparto) {
      const proyecto =
        r.proyectoId === 'sin_asignar'
          ? undefined
          : proyectos.find((p) => p.id === r.proyectoId);
      const proyectoCodigo =
        r.proyectoId === 'sin_asignar'
          ? 'SIN_ASIGNAR'
          : proyecto?.codigoContrato || r.proyectoId;
      const proyectoNombre =
        r.proyectoId === 'sin_asignar'
          ? 'Sin asignar a proyecto'
          : proyecto?.nombre || r.proyectoId;

      filas.push(
        [
          v.id,
          v.fechaIso,
          v.timestampAST,
          v.creadoPorNombre,
          cargoEtiqueta,
          v.categoria,
          v.comercio,
          v.ncf || '',
          subtotalGravado.toFixed(2),
          v.itbisRD.toFixed(2),
          v.montoRD.toFixed(2),
          aprobadoEmpresa.toFixed(2),
          cargoColaborador.toFixed(2),
          proyectoCodigo,
          proyectoNombre,
          r.montoRD.toFixed(2),
          misionNombre,
          v.metodo,
          v.estadoAprobacion,
          v.decisionExcedente || '',
          motivoNotas,
        ]
          .map(escaparCsvCampo)
          .join(',')
      );
      cantidadLineas += 1;
    }
  }

  return {
    csv: filas.join('\n'),
    cantidadComprobantes: ordenados.length,
    cantidadLineas,
  };
}

// ============================================================================
// B9. Distribución por categoría y estado de aprobación para analítica visual
// ============================================================================

export interface FilaDistribucionCategoriaEstado {
  categoria: CategoriaViatico;
  etiquetaCorta: string;
  cantidadTotal: number;
  cantidadAprobados: number;
  cantidadPendientes: number;
  cantidadRechazados: number;
  montoAprobadoRD: number;
  montoPendienteRD: number;
  montoRechazadoRD: number;
  montoTotalRD: number;
}

export interface FilaDistribucionEstado {
  estado: EstadoAprobacionViatico;
  etiqueta: string;
  cantidad: number;
  montoRD: number;
  porcentajeMontoPct: number;
  porcentajeCantidadPct: number;
}

export interface ResultadoDistribucionCategoriaEstado {
  porCategoria: FilaDistribucionCategoriaEstado[];
  porEstado: FilaDistribucionEstado[];
  totales: {
    cantidadTotal: number;
    montoTotalRD: number;
  };
}

const ETIQUETA_CORTA_CATEGORIA: Record<CategoriaViatico, string> = {
  Combustible: 'Combust.',
  Dieta: 'Dieta',
  Hospedaje: 'Hosped.',
  Peaje: 'Peaje',
  Materiales: 'Mater.',
  Otro: 'Otro',
};

export function calcularDistribucionCategoriaEstado(
  viaticos: Viatico[]
): ResultadoDistribucionCategoriaEstado {
  const mapa = new Map<CategoriaViatico, FilaDistribucionCategoriaEstado>();
  for (const cat of CATEGORIAS_VIATICO) {
    mapa.set(cat, {
      categoria: cat,
      etiquetaCorta: ETIQUETA_CORTA_CATEGORIA[cat],
      cantidadTotal: 0,
      cantidadAprobados: 0,
      cantidadPendientes: 0,
      cantidadRechazados: 0,
      montoAprobadoRD: 0,
      montoPendienteRD: 0,
      montoRechazadoRD: 0,
      montoTotalRD: 0,
    });
  }

  let cantAprob = 0;
  let cantPend = 0;
  let cantRech = 0;
  let montoAprob = 0;
  let montoPend = 0;
  let montoRech = 0;

  for (const v of viaticos) {
    const row = mapa.get(v.categoria) ?? mapa.get('Otro')!;
    const monto = Number((v.montoRD || 0).toFixed(2));
    row.cantidadTotal += 1;
    row.montoTotalRD = Number((row.montoTotalRD + monto).toFixed(2));

    if (v.estadoAprobacion === 'aprobado') {
      row.cantidadAprobados += 1;
      row.montoAprobadoRD = Number((row.montoAprobadoRD + monto).toFixed(2));
      cantAprob += 1;
      montoAprob += monto;
    } else if (v.estadoAprobacion === 'rechazado') {
      row.cantidadRechazados += 1;
      row.montoRechazadoRD = Number((row.montoRechazadoRD + monto).toFixed(2));
      cantRech += 1;
      montoRech += monto;
    } else {
      row.cantidadPendientes += 1;
      row.montoPendienteRD = Number((row.montoPendienteRD + monto).toFixed(2));
      cantPend += 1;
      montoPend += monto;
    }
  }

  const cantidadTotal = viaticos.length;
  const montoTotalRD = Number((montoAprob + montoPend + montoRech).toFixed(2));

  const pct = (part: number, total: number) =>
    total > 0 ? Number(((part / total) * 100).toFixed(1)) : 0;

  const porCategoria = Array.from(mapa.values());
  const porEstado: FilaDistribucionEstado[] = [
    {
      estado: 'aprobado',
      etiqueta: 'Aprobados',
      cantidad: cantAprob,
      montoRD: Number(montoAprob.toFixed(2)),
      porcentajeMontoPct: pct(montoAprob, montoTotalRD),
      porcentajeCantidadPct: pct(cantAprob, cantidadTotal),
    },
    {
      estado: 'pendiente',
      etiqueta: 'Pendientes',
      cantidad: cantPend,
      montoRD: Number(montoPend.toFixed(2)),
      porcentajeMontoPct: pct(montoPend, montoTotalRD),
      porcentajeCantidadPct: pct(cantPend, cantidadTotal),
    },
    {
      estado: 'rechazado',
      etiqueta: 'Rechazados',
      cantidad: cantRech,
      montoRD: Number(montoRech.toFixed(2)),
      porcentajeMontoPct: pct(montoRech, montoTotalRD),
      porcentajeCantidadPct: pct(cantRech, cantidadTotal),
    },
  ];

  return {
    porCategoria,
    porEstado,
    totales: {
      cantidadTotal,
      montoTotalRD,
    },
  };
}

// ============================================================================
// B10. Firma digital de supervisor o técnico al aprobar viáticos / reportes
// ============================================================================

export function etiquetaRolFirmanteViatico(rol: RolFirmanteViatico): string {
  return rol === 'supervisor' ? 'Supervisor / Aprobador' : 'Técnico / Campo';
}

export function validarFirmaDigitalViatico(
  firma?: Partial<FirmaDigitalViatico> | null
): { valido: boolean; error?: string } {
  if (!firma) {
    return {
      valido: false,
      error: 'Debes capturar la firma digital antes de confirmar la aprobación.',
    };
  }
  const dataUrl = (firma.imagenDataUrl ?? '').trim();
  if (!dataUrl.startsWith('data:image/') || dataUrl.length < 60) {
    return {
      valido: false,
      error: 'Traza la firma digital dentro del recuadro antes de guardar.',
    };
  }
  const nombre = (firma.firmanteNombre ?? '').trim();
  if (nombre.length < 2) {
    return {
      valido: false,
      error: 'Indica el nombre completo del firmante (mínimo 2 caracteres).',
    };
  }
  if (firma.rolFirmante !== 'supervisor' && firma.rolFirmante !== 'tecnico') {
    return {
      valido: false,
      error: 'Selecciona si la firma corresponde al supervisor o al técnico.',
    };
  }
  return { valido: true };
}




