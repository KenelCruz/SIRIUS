import type {
  ActividadComercial,
  Cliente,
  ComercialConfigVersion,
  ConfiguracionEmpresa,
  Contacto,
  ContratoFirmadoOportunidad,
  DatosLicitacion,
  DocumentoRequeridoLicitacion,
  EstadoServicio,
  EtapaOportunidad,
  Oportunidad,
  PreferenciaContacto,
  Proyecto,
  RolEmpresa,
  TipoOportunidad,
} from '../types/domain';
import type { ParsedExcelProjectRow } from '../utils/excelProjects';
import {
  asegurarConfiguracionEmpresa,
  esFechaIsoValida,
  obtenerReglasComercialesVigentes,
  obtenerServiciosVigentes,
  type ServicioCatalogoVigente,
} from './configuracion';
import { PROGRESO_POR_ESTADO } from './estados';
import { puedeGanarSinCotizacion, puedeGestionarComercial } from './permisos';
import { obtenerFechaHoyAST, sumarDiasIso } from './tecnico';
import { generarIdUuid } from './vistaCliente';

const MS_POR_DIA = 1000 * 60 * 60 * 24;

export const ETAPAS_OPORTUNIDAD: readonly EtapaOportunidad[] = [
  'prospecto',
  'contacto_inicial',
  'visita_tecnica',
  'licitacion_en_curso',
  'adjudicada',
  'cotizacion_enviada',
  'negociacion',
  'ganada',
  'perdida',
  'desierta',
] as const;

export const ETAPAS_CERRADAS_OPORTUNIDAD: readonly EtapaOportunidad[] = [
  'ganada',
  'perdida',
  'desierta',
] as const;

export const ETIQUETAS_ETAPA_OPORTUNIDAD: Record<EtapaOportunidad, string> = {
  prospecto: 'Prospecto',
  contacto_inicial: 'Contacto inicial',
  visita_tecnica: 'Visita técnica',
  licitacion_en_curso: 'Invitación / licitación',
  adjudicada: 'Adjudicada',
  cotizacion_enviada: 'Cotización enviada',
  negociacion: 'Negociación',
  ganada: 'Ganada',
  perdida: 'Perdida',
  desierta: 'Desierta',
};

export const TRANSICIONES_PERMITIDAS_OPORTUNIDAD: Record<EtapaOportunidad, EtapaOportunidad[]> = {
  prospecto: ['contacto_inicial', 'ganada', 'perdida'],
  contacto_inicial: ['visita_tecnica', 'licitacion_en_curso', 'cotizacion_enviada', 'ganada', 'perdida'],
  visita_tecnica: ['licitacion_en_curso', 'cotizacion_enviada', 'ganada', 'perdida'],
  licitacion_en_curso: ['adjudicada', 'cotizacion_enviada', 'ganada', 'perdida', 'desierta'],
  adjudicada: ['cotizacion_enviada', 'ganada', 'perdida'],
  cotizacion_enviada: ['negociacion', 'ganada', 'perdida', 'desierta'],
  negociacion: ['ganada', 'perdida', 'desierta'],
  ganada: [],
  perdida: [],
  desierta: [],
};

export function normalizarTextoComparacion(valor: string): string {
  return (valor || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizarRncComparacion(rnc: string): string {
  return (rnc || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().trim();
}

export function esCorreoValido(correo?: string): boolean {
  const limpio = (correo ?? '').trim();
  if (!limpio) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(limpio);
}

export function calcularDiasEntreIso(desdeIso: string, hastaIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desdeIso) || !/^\d{4}-\d{2}-\d{2}$/.test(hastaIso)) {
    return 0;
  }
  const [y1, m1, d1] = desdeIso.split('-').map(Number);
  const [y2, m2, d2] = hastaIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / MS_POR_DIA);
}

// ============================================================================
// Migración Opción A (idempotente) + Lectura de respaldo
// ============================================================================

export function migrarContactoTextoAContacto(params: {
  clientes: Cliente[];
  contactosExistentes: Contacto[];
  ahoraIso?: string;
}): {
  contactos: Contacto[];
  migrados: number;
} {
  const { clientes, contactosExistentes, ahoraIso = new Date().toISOString() } = params;
  const resultado = [...contactosExistentes];
  const clientesConContacto = new Set(contactosExistentes.map((c) => c.clienteId));
  let migrados = 0;

  for (const cliente of clientes) {
    const texto = (cliente.contacto ?? '').trim();
    if (!texto) continue;
    if (clientesConContacto.has(cliente.id)) continue;

    const tel = cliente.telefono?.trim() || undefined;
    const correo = cliente.email?.trim() || undefined;
    const sinMedioContacto = !tel && !correo;
    const preferencia: PreferenciaContacto = tel ? 'telefono' : correo ? 'correo' : 'telefono';

    const nuevo: Contacto = {
      id: generarIdUuid(),
      clienteId: cliente.id,
      nombre: texto,
      cargo: 'Contacto principal',
      ...(tel ? { telefono: tel } : {}),
      ...(correo ? { correo } : {}),
      preferenciaContacto: preferencia,
      esPrincipal: true,
      ...(sinMedioContacto ? { contactoPendiente: true } : {}),
      version: 1,
      updatedAt: ahoraIso,
    };

    resultado.push(nuevo);
    clientesConContacto.add(cliente.id);
    migrados += 1;
  }

  return { contactos: resultado, migrados };
}

export function obtenerContactoPrincipalCliente(
  cliente: Cliente | undefined,
  contactos: Contacto[]
): {
  contactoId?: string;
  nombre: string;
  cargo?: string;
  telefono?: string;
  correo?: string;
  whatsapp?: string;
  preferenciaContacto?: PreferenciaContacto;
  esRespaldoLegacy: boolean;
} {
  if (!cliente) {
    return { nombre: 'Sin contacto', esRespaldoLegacy: false };
  }
  const delCliente = contactos.filter((c) => c.clienteId === cliente.id);
  const principal = delCliente.find((c) => c.esPrincipal) ?? delCliente[0];
  if (principal) {
    return {
      contactoId: principal.id,
      nombre: principal.nombre,
      cargo: principal.cargo,
      telefono: principal.telefono,
      correo: principal.correo,
      whatsapp: principal.whatsapp,
      preferenciaContacto: principal.preferenciaContacto,
      esRespaldoLegacy: false,
    };
  }
  return {
    nombre: cliente.contacto?.trim() || 'Sin contacto registrado',
    telefono: cliente.telefono,
    correo: cliente.email,
    esRespaldoLegacy: Boolean(cliente.contacto?.trim()),
  };
}

// ============================================================================
// Ajuste 1: Creación unificada de Clientes + Contactos
// ============================================================================

export interface ContactoInput {
  nombre: string;
  cargo?: string;
  telefono?: string;
  correo?: string;
  whatsapp?: string;
  preferenciaContacto?: PreferenciaContacto;
  esPrincipal?: boolean;
  contactoPendiente?: boolean;
}

export interface CrearClienteConContactosInput {
  empresaId: string;
  nombre: string;
  rnc: string;
  contactos: ContactoInput[];
  contactoPendiente?: boolean;
  ahoraIso?: string;
}

export interface ResultadoCrearClienteConContactos {
  valido: boolean;
  error?: string;
  cliente?: Cliente;
  contactos?: Contacto[];
  contactoPrincipal?: Contacto;
}

export function crearClienteConContactos(
  input: CrearClienteConContactosInput
): ResultadoCrearClienteConContactos {
  const nombreCliente = (input.nombre ?? '').trim();
  const rncCliente = (input.rnc ?? '').trim();
  const ahoraIso = input.ahoraIso ?? new Date().toISOString();

  if (!nombreCliente) {
    return { valido: false, error: 'El nombre o razón social del cliente es obligatorio.' };
  }
  if (!rncCliente) {
    return { valido: false, error: 'El RNC del cliente es obligatorio.' };
  }
  if (!Array.isArray(input.contactos) || input.contactos.length === 0) {
    return {
      valido: false,
      error: 'Debes registrar al menos un contacto principal con nombre y medio de contacto.',
    };
  }

  const principalInputIdx = input.contactos.findIndex((c) => c.esPrincipal);
  const idxPrincipal = principalInputIdx >= 0 ? principalInputIdx : 0;
  const principalRaw = input.contactos[idxPrincipal];

  if (!principalRaw || !principalRaw.nombre?.trim()) {
    return {
      valido: false,
      error: 'El contacto principal debe tener nombre completo.',
    };
  }

  const telPrincipal = principalRaw.telefono?.trim() || '';
  const correoPrincipal = principalRaw.correo?.trim() || '';
  const waPrincipal = principalRaw.whatsapp?.trim() || '';
  const permiteContactoPendiente = Boolean(
    input.contactoPendiente || principalRaw.contactoPendiente
  );

  if (!telPrincipal && !correoPrincipal && !waPrincipal && !permiteContactoPendiente) {
    return {
      valido: false,
      error:
        'El contacto principal debe incluir al menos un medio de contacto (teléfono, correo o WhatsApp).',
    };
  }

  if (correoPrincipal && !esCorreoValido(correoPrincipal)) {
    return {
      valido: false,
      error: 'El correo electrónico del contacto principal no tiene un formato válido.',
    };
  }

  for (let i = 0; i < input.contactos.length; i++) {
    const item = input.contactos[i];
    if (!item.nombre?.trim()) {
      return {
        valido: false,
        error: `El contacto #${i + 1} debe tener nombre.`,
      };
    }
    if (item.correo?.trim() && !esCorreoValido(item.correo)) {
      return {
        valido: false,
        error: `El correo del contacto "${item.nombre.trim()}" no tiene un formato válido.`,
      };
    }
  }

  const clienteId = `cli-${generarIdUuid()}`;
  const cliente: Cliente = {
    id: clienteId,
    empresaId: input.empresaId,
    nombre: nombreCliente,
    rnc: rncCliente,
    // Campo legacy de solo lectura: ningún componente nuevo lo escribe
    contacto: '',
  };

  const contactos: Contacto[] = input.contactos.map((c, index) => {
    const tel = c.telefono?.trim() || undefined;
    const correo = c.correo?.trim() || undefined;
    const whatsapp = c.whatsapp?.trim() || undefined;
    const esPrincipal = index === idxPrincipal;
    const sinMedio = !tel && !correo && !whatsapp;
    const marcadoPendiente = Boolean(
      sinMedio && (input.contactoPendiente || c.contactoPendiente)
    );
    let preferencia: PreferenciaContacto = c.preferenciaContacto ?? 'telefono';
    if (!c.preferenciaContacto) {
      preferencia = tel ? 'telefono' : correo ? 'correo' : whatsapp ? 'whatsapp' : 'telefono';
    }
    return {
      id: generarIdUuid(),
      clienteId,
      nombre: c.nombre.trim(),
      cargo: c.cargo?.trim() || (esPrincipal ? 'Contacto principal' : 'Contacto'),
      ...(tel ? { telefono: tel } : {}),
      ...(correo ? { correo } : {}),
      ...(whatsapp ? { whatsapp } : {}),
      preferenciaContacto: preferencia,
      esPrincipal,
      ...(marcadoPendiente ? { contactoPendiente: true } : {}),
      version: 1,
      updatedAt: ahoraIso,
    };
  });

  const contactoPrincipal = contactos[idxPrincipal];
  return {
    valido: true,
    cliente,
    contactos,
    contactoPrincipal,
  };
}

// ============================================================================
// Transiciones y reglas de Oportunidades (CRM)
// ============================================================================

export function puedeTransicionarEtapa(
  oportunidad: Pick<Oportunidad, 'etapa' | 'tipo'> & { datosLicitacion?: DatosLicitacion },
  nuevaEtapa: EtapaOportunidad
): { permitido: boolean; error?: string } {
  if (oportunidad.etapa === nuevaEtapa) {
    return { permitido: false, error: 'La oportunidad ya se encuentra en esa etapa.' };
  }
  const permitidas = TRANSICIONES_PERMITIDAS_OPORTUNIDAD[oportunidad.etapa] ?? [];
  if (!permitidas.includes(nuevaEtapa)) {
    return {
      permitido: false,
      error: `Transición no permitida de "${ETIQUETAS_ETAPA_OPORTUNIDAD[oportunidad.etapa]}" a "${ETIQUETAS_ETAPA_OPORTUNIDAD[nuevaEtapa]}".`,
    };
  }
  if (nuevaEtapa === 'adjudicada') {
    if (oportunidad.tipo !== 'publica') {
      return {
        permitido: false,
        error: 'La etapa "Adjudicada" solo está permitida para licitaciones públicas.',
      };
    }
    const fechaAdj = (oportunidad.datosLicitacion?.fechaAdjudicacion ?? '').trim();
    if (!esFechaIsoValida(fechaAdj)) {
      return {
        permitido: false,
        error:
          'Para pasar a "Adjudicada" debes registrar una fecha de adjudicación válida (YYYY-MM-DD) en los datos de licitación.',
      };
    }
  }
  if (nuevaEtapa === 'desierta' && oportunidad.tipo !== 'publica') {
    return {
      permitido: false,
      error:
        'La etapa "Desierta" solo está permitida para licitaciones públicas (término pendiente de validación DGCP).',
    };
  }
  return { permitido: true };
}

export function puedePerderOportunidad(params: {
  oportunidad: Pick<Oportunidad, 'etapa' | 'tipo'>;
  rol: RolEmpresa;
  motivo: string;
}): { permitido: boolean; error?: string } {
  const { oportunidad, rol, motivo } = params;
  if (!puedeGestionarComercial(rol)) {
    return { permitido: false, error: 'Tu perfil no tiene permisos en el módulo comercial.' };
  }
  const trans = puedeTransicionarEtapa(oportunidad, 'perdida');
  if (!trans.permitido) return trans;
  if ((motivo ?? '').trim().length < 3) {
    return {
      permitido: false,
      error: 'Debes indicar el motivo de pérdida (mínimo 3 caracteres).',
    };
  }
  return { permitido: true };
}

export function puedeDeclararDesierta(params: {
  oportunidad: Pick<Oportunidad, 'etapa' | 'tipo'>;
  rol: RolEmpresa;
  motivo: string;
}): { permitido: boolean; error?: string } {
  const { oportunidad, rol, motivo } = params;
  if (!puedeGestionarComercial(rol)) {
    return { permitido: false, error: 'Tu perfil no tiene permisos en el módulo comercial.' };
  }
  if (oportunidad.tipo !== 'publica') {
    return {
      permitido: false,
      error:
        'Solo las licitaciones públicas pueden declararse "Desierta" (término pendiente de validación legal).',
    };
  }
  const trans = puedeTransicionarEtapa(oportunidad, 'desierta');
  if (!trans.permitido) return trans;
  if ((motivo ?? '').trim().length < 3) {
    return {
      permitido: false,
      error: 'Debes indicar el motivo para declarar la licitación desierta.',
    };
  }
  return { permitido: true };
}

export interface ResultadoPuedeGanarOportunidad {
  permitido: boolean;
  error?: string;
  modo?: 'cotizacion_aprobada' | 'contrato_firmado_excepcion';
  requiereAuditoriaExcepcion?: boolean;
  fechaLimiteFormalizacion?: string;
  plazoFormalizacionVencido?: boolean;
}

export function validarContratoFirmadoOportunidad(
  contrato?: ContratoFirmadoOportunidad
): boolean {
  if (!contrato) return false;
  const fechaValida = esFechaIsoValida((contrato.fechaFirma ?? '').trim());
  const docValido = (contrato.documentoAdjunto ?? '').trim().length > 0;
  return fechaValida && docValido;
}

export function puedeGanarOportunidad(params: {
  oportunidad: Oportunidad;
  rol: RolEmpresa;
  configuracion?: ConfiguracionEmpresa;
  motivoExcepcionAdmin?: string;
  ahoraIso?: string;
}): ResultadoPuedeGanarOportunidad {
  const {
    oportunidad,
    rol,
    configuracion,
    motivoExcepcionAdmin,
    ahoraIso = new Date().toISOString(),
  } = params;

  if (!puedeGestionarComercial(rol)) {
    return {
      permitido: false,
      error: 'Tu perfil técnico no tiene acceso para cerrar oportunidades comerciales.',
    };
  }

  const trans = puedeTransicionarEtapa(oportunidad, 'ganada');
  if (!trans.permitido) {
    return { permitido: false, error: trans.error };
  }

  if (oportunidad.cotizacionAprobada === true) {
    return {
      permitido: true,
      modo: 'cotizacion_aprobada',
      requiereAuditoriaExcepcion: false,
      plazoFormalizacionVencido: false,
    };
  }

  if (!validarContratoFirmadoOportunidad(oportunidad.contratoFirmado)) {
    return {
      permitido: false,
      error:
        'Para ganar la oportunidad necesitas una cotización aprobada o un contrato firmado con fecha de firma y documento adjunto.',
    };
  }

  if (!puedeGanarSinCotizacion(rol)) {
    return {
      permitido: false,
      error:
        'Ganar con contrato firmado sin cotización aprobada es una excepción exclusiva del rol Admin.',
    };
  }

  const motivoLimpio = (motivoExcepcionAdmin ?? oportunidad.excepcionSinCotizacionMotivo ?? '').trim();
  if (motivoLimpio.length < 3) {
    return {
      permitido: false,
      error:
        'Debes registrar un motivo obligatorio para ganar por excepción sin cotización aprobada.',
    };
  }

  const configSegura = asegurarConfiguracionEmpresa(oportunidad.empresaId, configuracion);
  const reglas = obtenerReglasComercialesVigentes(configSegura, ahoraIso.slice(0, 10));
  const contrato = oportunidad.contratoFirmado!;
  const plazoDias =
    contrato.plazoFormalizarCotizacionDias > 0
      ? contrato.plazoFormalizarCotizacionDias
      : reglas.plazoFormalizarCotizacionPorTipo[oportunidad.tipo];

  const fechaLimiteFormalizacion = sumarDiasIso(contrato.fechaFirma, plazoDias);
  const hoyIso = ahoraIso.slice(0, 10);
  const plazoFormalizacionVencido =
    !oportunidad.cotizacionFormalizadaEn && hoyIso > fechaLimiteFormalizacion;

  return {
    permitido: true,
    modo: 'contrato_firmado_excepcion',
    requiereAuditoriaExcepcion: true,
    fechaLimiteFormalizacion,
    plazoFormalizacionVencido,
  };
}

export function saltarVisitaTecnica(params: {
  oportunidad: Oportunidad;
  etapaDestino?: 'licitacion_en_curso' | 'cotizacion_enviada';
  ahoraIso?: string;
}): { valido: boolean; error?: string; oportunidadActualizada?: Oportunidad } {
  const { oportunidad, etapaDestino, ahoraIso = new Date().toISOString() } = params;
  if (oportunidad.etapa !== 'contacto_inicial' && oportunidad.etapa !== 'visita_tecnica') {
    return {
      valido: false,
      error: 'Solo se puede omitir la visita técnica desde Contacto inicial o Visita técnica.',
    };
  }

  const destino =
    etapaDestino ??
    (oportunidad.tipo === 'publica' || oportunidad.esProcesoFormalPrivada
      ? 'licitacion_en_curso'
      : 'cotizacion_enviada');

  const oportunidadActualizada: Oportunidad = {
    ...oportunidad,
    etapa: destino,
    visitaTecnicaSaltada: true,
    version: oportunidad.version + 1,
    updatedAt: ahoraIso,
    syncStatus: 'pending',
  };

  return { valido: true, oportunidadActualizada };
}

export interface ResultadoTransicionOportunidad {
  valido: boolean;
  error?: string;
  oportunidadActualizada?: Oportunidad;
  requiereProyecto?: boolean;
  requiereAuditoriaExcepcion?: boolean;
  alertaFormalizacionVencida?: boolean;
  fechaLimiteFormalizacion?: string;
}

export function transicionarOportunidad(params: {
  oportunidad: Oportunidad;
  nuevaEtapa: EtapaOportunidad;
  rol: RolEmpresa;
  configuracion?: ConfiguracionEmpresa;
  motivoPerdida?: string;
  motivoExcepcionAdmin?: string;
  ahoraIso?: string;
}): ResultadoTransicionOportunidad {
  const {
    oportunidad,
    nuevaEtapa,
    rol,
    configuracion,
    motivoPerdida = '',
    motivoExcepcionAdmin = '',
    ahoraIso = new Date().toISOString(),
  } = params;

  if (!puedeGestionarComercial(rol)) {
    return {
      valido: false,
      error: 'El perfil técnico no tiene acceso al pipeline comercial.',
    };
  }

  const checkEtapa = puedeTransicionarEtapa(oportunidad, nuevaEtapa);
  if (!checkEtapa.permitido) {
    return { valido: false, error: checkEtapa.error };
  }

  if (nuevaEtapa === 'perdida') {
    const checkPerdida = puedePerderOportunidad({
      oportunidad,
      rol,
      motivo: motivoPerdida,
    });
    if (!checkPerdida.permitido) {
      return { valido: false, error: checkPerdida.error };
    }
    return {
      valido: true,
      oportunidadActualizada: {
        ...oportunidad,
        etapa: 'perdida',
        motivoPerdida: motivoPerdida.trim(),
        version: oportunidad.version + 1,
        updatedAt: ahoraIso,
        syncStatus: 'pending',
      },
    };
  }

  if (nuevaEtapa === 'desierta') {
    const checkDesierta = puedeDeclararDesierta({
      oportunidad,
      rol,
      motivo: motivoPerdida,
    });
    if (!checkDesierta.permitido) {
      return { valido: false, error: checkDesierta.error };
    }
    return {
      valido: true,
      oportunidadActualizada: {
        ...oportunidad,
        etapa: 'desierta',
        motivoPerdida: motivoPerdida.trim(),
        version: oportunidad.version + 1,
        updatedAt: ahoraIso,
        syncStatus: 'pending',
      },
    };
  }

  if (nuevaEtapa === 'ganada') {
    const checkGanar = puedeGanarOportunidad({
      oportunidad,
      rol,
      configuracion,
      motivoExcepcionAdmin,
      ahoraIso,
    });
    if (!checkGanar.permitido) {
      return { valido: false, error: checkGanar.error };
    }

    const motivoExc =
      checkGanar.modo === 'contrato_firmado_excepcion'
        ? (motivoExcepcionAdmin || oportunidad.excepcionSinCotizacionMotivo || '').trim()
        : undefined;

    return {
      valido: true,
      requiereProyecto: true,
      requiereAuditoriaExcepcion: Boolean(checkGanar.requiereAuditoriaExcepcion),
      alertaFormalizacionVencida: Boolean(checkGanar.plazoFormalizacionVencido),
      fechaLimiteFormalizacion: checkGanar.fechaLimiteFormalizacion,
      oportunidadActualizada: {
        ...oportunidad,
        etapa: 'ganada',
        ...(motivoExc ? { excepcionSinCotizacionMotivo: motivoExc } : {}),
        version: oportunidad.version + 1,
        updatedAt: ahoraIso,
        syncStatus: 'pending',
      },
    };
  }

  const visitaSaltada =
    oportunidad.etapa === 'contacto_inicial' &&
    (nuevaEtapa === 'licitacion_en_curso' || nuevaEtapa === 'cotizacion_enviada')
      ? true
      : oportunidad.visitaTecnicaSaltada;

  return {
    valido: true,
    oportunidadActualizada: {
      ...oportunidad,
      etapa: nuevaEtapa,
      ...(visitaSaltada !== undefined ? { visitaTecnicaSaltada: visitaSaltada } : {}),
      version: oportunidad.version + 1,
      updatedAt: ahoraIso,
      syncStatus: 'pending',
    },
  };
}

export function crearDocumentosLicitacionIniciales(
  tipo: TipoOportunidad,
  configuracion: ConfiguracionEmpresa,
  fechaIso: string = obtenerFechaHoyAST()
): DocumentoRequeridoLicitacion[] {
  const reglas = obtenerReglasComercialesVigentes(configuracion, fechaIso);
  const nombres =
    tipo === 'publica'
      ? reglas.documentosPorTipoLicitacion.publica
      : reglas.documentosPorTipoLicitacion.privada;
  return nombres.map((nombre) => ({ nombre, entregado: false }));
}

export function construirProyectoDesdeOportunidadGanada(params: {
  oportunidad: Oportunidad;
  cliente?: Cliente;
  configuracion?: ConfiguracionEmpresa;
  proyectosExistentes: Proyecto[];
  fechaHoy?: string;
}): {
  proyectoInput: Omit<
    Proyecto,
    'id' | 'empresaId' | 'estado' | 'fechaCreacion' | 'version' | 'updatedAt' | 'syncStatus'
  > & { estado?: EstadoServicio; progresoPct?: number };
  servicioCatalogo: ServicioCatalogoVigente;
} {
  const {
    oportunidad,
    cliente,
    configuracion,
    proyectosExistentes,
    fechaHoy = obtenerFechaHoyAST(),
  } = params;
  const configSegura = asegurarConfiguracionEmpresa(oportunidad.empresaId, configuracion);
  const reglas = obtenerReglasComercialesVigentes(configSegura, fechaHoy);
  const serviciosVigentes = obtenerServiciosVigentes(configSegura, fechaHoy);
  const servicioCatalogo =
    serviciosVigentes.find((s) => s.codigo === oportunidad.servicioCodigo && s.activo) ??
    serviciosVigentes.find((s) => s.codigo === oportunidad.servicioCodigo) ??
    serviciosVigentes.find((s) => s.activo) ??
    serviciosVigentes[0];

  const valorContratoRD =
    oportunidad.valorEstimadoRD > 0
      ? Math.round(oportunidad.valorEstimadoRD)
      : servicioCatalogo.precioBaseRD;
  const pctViaticos = Math.max(0, reglas.porcentajeViaticosContrato) / 100;
  const minViaticos = Math.max(0, reglas.minimoViaticosContratoRD);
  const presupuestoViaticosRD = Math.max(minViaticos, Math.round(valorContratoRD * pctViaticos));

  const prefijoBase = (reglas.prefijoContrato ?? '').trim().toUpperCase().replace(/-+$/, '');
  const prefijoAlfanum = prefijoBase.replace(/[^A-Z0-9]/g, '');
  if (!prefijoBase || !prefijoAlfanum) {
    throw new Error(
      'No se puede generar el código de contrato porque el prefijo configurado está vacío o no contiene letras ni dígitos.'
    );
  }
  const year = fechaHoy.slice(0, 4) || String(new Date().getFullYear());
  const existentes = new Set(proyectosExistentes.map((p) => p.codigoContrato.toUpperCase()));
  let seq = proyectosExistentes.length + 1;
  let codigoContrato = `${prefijoBase}-${year}-C${String(seq).padStart(3, '0')}`;
  while (existentes.has(codigoContrato.toUpperCase())) {
    seq += 1;
    codigoContrato = `${prefijoBase}-${year}-C${String(seq).padStart(3, '0')}`;
  }

  const nombreBase =
    oportunidad.titulo?.trim() ||
    `${servicioCatalogo.nombre} — ${cliente?.nombre ?? 'Cliente comercial'}`;
  const estadoInicial: EstadoServicio = oportunidad.cotizacionAprobada ? 'aprobado' : 'cotizado';

  return {
    servicioCatalogo,
    proyectoInput: {
      clienteId: oportunidad.clienteId,
      nombre: nombreBase,
      codigoContrato,
      valorContratoRD,
      presupuestoViaticosRD,
      estado: estadoInicial,
      progresoPct: PROGRESO_POR_ESTADO[estadoInicial],
      condicionesPago: oportunidad.cotizacionAprobada
        ? 'Cotización aprobada desde pipeline comercial'
        : 'Contrato firmado pendiente de formalizar cotización',
      notas: `Originado desde oportunidad ${oportunidad.id} (${oportunidad.tipo === 'publica' ? 'Licitación pública' : 'Oportunidad privada'}) · Catálogo v${servicioCatalogo.version} (${servicioCatalogo.codigo}).`,
    },
  };
}

// ============================================================================
// Alta rápida, sugerencias y parseo de firma / correo
// ============================================================================

export function sugerirClienteExistente(query: string, clientes: Cliente[]): Cliente[] {
  const qNorm = normalizarTextoComparacion(query);
  const qRnc = normalizarRncComparacion(query);
  if (!qNorm && !qRnc) return [];

  return clientes
    .filter((c) => {
      const nomNorm = normalizarTextoComparacion(c.nombre);
      const rncNorm = normalizarRncComparacion(c.rnc);
      const coincideNombre = Boolean(qNorm) && nomNorm.includes(qNorm);
      const coincideRnc = Boolean(qRnc) && rncNorm.includes(qRnc);
      return coincideNombre || coincideRnc;
    })
    .slice(0, 6);
}

export interface FirmaCorreoParseada {
  nombre?: string;
  cargo?: string;
  telefono?: string;
  correo?: string;
  whatsapp?: string;
  empresa?: string;
}

export function parsearFirmaOCorreo(texto: string): FirmaCorreoParseada {
  const raw = (texto || '').trim();
  if (!raw) return {};

  const emailMatch = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const correo = emailMatch ? emailMatch[0].trim() : undefined;

  // Teléfonos RD (+1 809/829/849...) o internacionales simples
  const phoneRegex = /(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\+?\d{8,15})/g;
  const phoneMatches = raw.match(phoneRegex) ?? [];
  let telefono: string | undefined;
  let whatsapp: string | undefined;

  const lineas = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const linea of lineas) {
    const low = normalizarTextoComparacion(linea);
    const m = linea.match(phoneRegex);
    if (!m || m.length === 0) continue;
    if (low.includes('wa') || low.includes('whatsapp')) {
      whatsapp = whatsapp ?? m[0].trim();
    } else if (!telefono) {
      telefono = m[0].trim();
    }
  }
  if (!telefono && phoneMatches.length > 0) {
    telefono = phoneMatches[0]?.trim();
  }

  let nombre: string | undefined;
  let cargo: string | undefined;
  let empresa: string | undefined;

  for (const linea of lineas) {
    const low = normalizarTextoComparacion(linea);
    if (/^(saludos|atentamente|cordialmente|de:|from:|para:|to:|asunto:|subject:|enviado)/i.test(low)) {
      continue;
    }
    if (correo && linea.includes(correo)) continue;
    if (/^(tel|cel|movil|whatsapp|wa|oficina|ext|rnc|dir)/i.test(low)) continue;
    if (/^\+?\d[\d\s().-]{6,}$/.test(linea)) continue;

    if (!nombre) {
      nombre = linea.replace(/[|,;]+$/, '').trim();
      continue;
    }
    if (!cargo) {
      const partes = linea.split(/[|,·–-]/).map((p) => p.trim()).filter(Boolean);
      if (partes.length >= 2) {
        cargo = partes[0];
        empresa = partes.slice(1).join(' ');
      } else {
        cargo = linea;
      }
      continue;
    }
    if (!empresa && !linea.includes('@')) {
      empresa = linea;
      break;
    }
  }

  return {
    ...(nombre ? { nombre } : {}),
    ...(cargo ? { cargo } : {}),
    ...(telefono ? { telefono } : {}),
    ...(correo ? { correo } : {}),
    ...(whatsapp ? { whatsapp } : {}),
    ...(empresa ? { empresa } : {}),
  };
}

export function validarCamposAltaRapida(params: {
  clienteNombre: string;
  servicioCodigo: string;
  contactoNombre: string;
  telefono?: string;
  correo?: string;
  whatsapp?: string;
}): { valido: boolean; error?: string } {
  if (!params.clienteNombre.trim()) {
    return { valido: false, error: 'El nombre del cliente es obligatorio en el alta rápida.' };
  }
  if (!params.servicioCodigo.trim()) {
    return { valido: false, error: 'Debes seleccionar un servicio del catálogo.' };
  }
  if (!params.contactoNombre.trim()) {
    return { valido: false, error: 'El nombre del contacto principal es obligatorio.' };
  }
  if (!params.telefono?.trim() && !params.correo?.trim() && !params.whatsapp?.trim()) {
    return {
      valido: false,
      error: 'Debes indicar al menos un medio de contacto (teléfono, correo o WhatsApp).',
    };
  }
  if (params.correo?.trim() && !esCorreoValido(params.correo)) {
    return { valido: false, error: 'El correo ingresado no es válido.' };
  }
  return { valido: true };
}

// ============================================================================
// Ajuste 2: Previsualización y confirmación de importación Excel
// ============================================================================

export interface ExcelPreviewClienteNuevoItem {
  claveNormalizada: string;
  nombre: string;
  rnc: string;
  contactoNombre: string;
  contactoCargo: string;
  telefono?: string;
  correo?: string;
  whatsapp?: string;
  contactoPendiente?: boolean;
  rowNumbers: number[];
}

export interface ExcelPreviewAdvertencia {
  rowNumber: number;
  clienteNombre: string;
  contactoNombre: string;
  motivo: string;
}

export interface ExcelPreviewClienteCoincidenteItem {
  rowNumber: number;
  clienteExistente: Cliente;
  motivoCoincidencia: 'rnc' | 'nombre';
  nombreArchivo: string;
  rncArchivo: string;
}

export interface ExcelPreviewFilaError {
  rowNumber: number;
  nombreProyecto: string;
  clienteNombre: string;
  motivo: string;
}

export interface ExcelPreviewFilaOmitida {
  rowNumber: number;
  nombreProyecto: string;
  codigoContrato: string;
  motivo: string;
}

export interface ExcelPreviewFilaValida {
  row: ParsedExcelProjectRow;
  clienteExistente?: Cliente;
  clienteNuevoClave?: string;
  contactoPendiente?: boolean;
}

export interface ExcelImportPreview {
  clientesNuevos: ExcelPreviewClienteNuevoItem[];
  clientesCoincidentes: ExcelPreviewClienteCoincidenteItem[];
  advertencias: ExcelPreviewAdvertencia[];
  filasConError: ExcelPreviewFilaError[];
  filasOmitidas: ExcelPreviewFilaOmitida[];
  filasValidas: ExcelPreviewFilaValida[];
  totalFilas: number;
}

export function buscarClienteExistentePorRncONombre(
  clientes: Cliente[],
  nombre: string,
  rnc: string
): { cliente: Cliente; motivo: 'rnc' | 'nombre' } | null {
  const rncNorm = normalizarRncComparacion(rnc);
  if (rncNorm) {
    const porRnc = clientes.find((c) => normalizarRncComparacion(c.rnc) === rncNorm);
    if (porRnc) return { cliente: porRnc, motivo: 'rnc' };
  }
  const nomNorm = normalizarTextoComparacion(nombre);
  if (nomNorm) {
    const porNom = clientes.find((c) => normalizarTextoComparacion(c.nombre) === nomNorm);
    if (porNom) return { cliente: porNom, motivo: 'nombre' };
  }
  return null;
}

export function previsualizarImportacionExcel(params: {
  rows: ParsedExcelProjectRow[];
  clientesExistentes: Cliente[];
  proyectosExistentes: Proyecto[];
}): ExcelImportPreview {
  const { rows, clientesExistentes, proyectosExistentes } = params;

  const codigosExistentes = new Set(
    proyectosExistentes.map((p) => p.codigoContrato.trim().toUpperCase())
  );
  const codigosEnArchivo = new Set<string>();

  const clientesNuevosMap = new Map<string, ExcelPreviewClienteNuevoItem>();
  const clientesCoincidentes: ExcelPreviewClienteCoincidenteItem[] = [];
  const advertencias: ExcelPreviewAdvertencia[] = [];
  const filasConError: ExcelPreviewFilaError[] = [];
  const filasOmitidas: ExcelPreviewFilaOmitida[] = [];
  const filasValidas: ExcelPreviewFilaValida[] = [];

  for (const row of rows) {
    const codigoUpper = row.codigoContrato.trim().toUpperCase();

    if (codigosExistentes.has(codigoUpper)) {
      filasOmitidas.push({
        rowNumber: row.rowNumber,
        nombreProyecto: row.nombre || 'Sin nombre',
        codigoContrato: row.codigoContrato,
        motivo: `El código de contrato "${row.codigoContrato}" ya existe en los proyectos actuales.`,
      });
      continue;
    }

    if (codigosEnArchivo.has(codigoUpper)) {
      filasOmitidas.push({
        rowNumber: row.rowNumber,
        nombreProyecto: row.nombre || 'Sin nombre',
        codigoContrato: row.codigoContrato,
        motivo: `Fila duplicada en el archivo con el mismo código "${row.codigoContrato}".`,
      });
      continue;
    }

    if (!row.isValid || row.errors.length > 0) {
      filasConError.push({
        rowNumber: row.rowNumber,
        nombreProyecto: row.nombre || 'Sin nombre',
        clienteNombre: row.clienteNombre || 'Sin cliente',
        motivo: row.errors.join(' '),
      });
      continue;
    }

    if (!row.clienteNombre.trim()) {
      filasConError.push({
        rowNumber: row.rowNumber,
        nombreProyecto: row.nombre,
        clienteNombre: 'Sin cliente',
        motivo: 'Falta el nombre o razón social del cliente.',
      });
      continue;
    }

    const matchExistente = buscarClienteExistentePorRncONombre(
      clientesExistentes,
      row.clienteNombre,
      row.clienteRnc
    );

    if (matchExistente) {
      codigosEnArchivo.add(codigoUpper);
      clientesCoincidentes.push({
        rowNumber: row.rowNumber,
        clienteExistente: matchExistente.cliente,
        motivoCoincidencia: matchExistente.motivo,
        nombreArchivo: row.clienteNombre,
        rncArchivo: row.clienteRnc,
      });
      filasValidas.push({
        row,
        clienteExistente: matchExistente.cliente,
      });
      continue;
    }

    // Cliente nuevo: validar mediante crearClienteConContactos (Ajuste 1 + Corrección 5)
    const rncNorm = normalizarRncComparacion(row.clienteRnc);
    const nomNorm = normalizarTextoComparacion(row.clienteNombre);
    const clave = rncNorm ? `rnc:${rncNorm}` : `nom:${nomNorm}`;
    const yaEnBatch = clientesNuevosMap.get(clave);

    const contactoNombre = row.contactoNombre?.trim() || yaEnBatch?.contactoNombre || '';
    const contactoCargo = row.contactoCargo?.trim() || yaEnBatch?.contactoCargo || 'Contacto principal';
    const telefono = row.contactoTelefono?.trim() || yaEnBatch?.telefono;
    const correo = row.contactoCorreo?.trim() || yaEnBatch?.correo;
    const whatsapp = row.contactoWhatsapp?.trim() || yaEnBatch?.whatsapp;
    const sinMedioContacto = !telefono && !correo && !whatsapp;
    const esContactoPendiente = Boolean(contactoNombre && sinMedioContacto);

    const validacionCliente = crearClienteConContactos({
      empresaId: 'preview',
      nombre: row.clienteNombre,
      rnc: row.clienteRnc,
      contactoPendiente: esContactoPendiente,
      contactos: [
        {
          nombre: contactoNombre,
          cargo: contactoCargo,
          telefono,
          correo,
          whatsapp,
          esPrincipal: true,
          contactoPendiente: esContactoPendiente,
        },
      ],
    });

    if (!validacionCliente.valido) {
      filasConError.push({
        rowNumber: row.rowNumber,
        nombreProyecto: row.nombre,
        clienteNombre: row.clienteNombre,
        motivo: validacionCliente.error || 'Datos incompletos para crear el cliente nuevo.',
      });
      continue;
    }

    codigosEnArchivo.add(codigoUpper);

    if (esContactoPendiente) {
      advertencias.push({
        rowNumber: row.rowNumber,
        clienteNombre: row.clienteNombre.trim(),
        contactoNombre,
        motivo:
          'Cliente sin teléfono, correo ni WhatsApp; se importará con contacto pendiente de completar.',
      });
    }

    if (yaEnBatch) {
      yaEnBatch.rowNumbers.push(row.rowNumber);
      if (yaEnBatch.contactoPendiente && !sinMedioContacto) {
        yaEnBatch.contactoPendiente = false;
        yaEnBatch.telefono = telefono;
        yaEnBatch.correo = correo;
        yaEnBatch.whatsapp = whatsapp;
      }
    } else {
      clientesNuevosMap.set(clave, {
        claveNormalizada: clave,
        nombre: row.clienteNombre.trim(),
        rnc: row.clienteRnc.trim(),
        contactoNombre,
        contactoCargo,
        ...(telefono ? { telefono } : {}),
        ...(correo ? { correo } : {}),
        ...(whatsapp ? { whatsapp } : {}),
        ...(esContactoPendiente ? { contactoPendiente: true } : {}),
        rowNumbers: [row.rowNumber],
      });
    }

    filasValidas.push({
      row,
      clienteNuevoClave: clave,
      ...(esContactoPendiente ? { contactoPendiente: true } : {}),
    });
  }

  return {
    clientesNuevos: Array.from(clientesNuevosMap.values()),
    clientesCoincidentes,
    advertencias,
    filasConError,
    filasOmitidas,
    filasValidas,
    totalFilas: rows.length,
  };
}

export interface ProyectoImportConfirmadoItem {
  rowNumber: number;
  clienteId: string;
  clienteNombre: string;
  esClienteNuevo: boolean;
  proyectoInput: Omit<
    Proyecto,
    'id' | 'empresaId' | 'estado' | 'fechaCreacion' | 'version' | 'updatedAt' | 'syncStatus'
  > & { estado?: EstadoServicio; progresoPct?: number };
}

export function confirmarImportacionExcel(params: {
  preview: ExcelImportPreview;
  empresaId: string;
  filasOmitidasManualIds?: Set<number>;
  ahoraIso?: string;
}): {
  clientesCreados: Cliente[];
  contactosCreados: Contacto[];
  proyectosACrear: ProyectoImportConfirmadoItem[];
  omitidasManualCount: number;
  erroresOmitidosCount: number;
} {
  const {
    preview,
    empresaId,
    filasOmitidasManualIds = new Set<number>(),
    ahoraIso = new Date().toISOString(),
  } = params;

  const filasActivas = preview.filasValidas.filter(
    (item) => !filasOmitidasManualIds.has(item.row.rowNumber)
  );

  const nuevosPorClave = new Map<string, { cliente: Cliente; contactos: Contacto[] }>();
  const clientesCreados: Cliente[] = [];
  const contactosCreados: Contacto[] = [];
  const proyectosACrear: ProyectoImportConfirmadoItem[] = [];

  for (const item of filasActivas) {
    let clienteId = '';
    let clienteNombre = '';
    let esClienteNuevo = false;

    if (item.clienteExistente) {
      clienteId = item.clienteExistente.id;
      clienteNombre = item.clienteExistente.nombre;
    } else if (item.clienteNuevoClave) {
      let creado = nuevosPorClave.get(item.clienteNuevoClave);
      if (!creado) {
        const meta = preview.clientesNuevos.find(
          (c) => c.claveNormalizada === item.clienteNuevoClave
        );
        if (!meta) continue;
        const resCli = crearClienteConContactos({
          empresaId,
          nombre: meta.nombre,
          rnc: meta.rnc,
          contactoPendiente: meta.contactoPendiente,
          ahoraIso,
          contactos: [
            {
              nombre: meta.contactoNombre,
              cargo: meta.contactoCargo,
              telefono: meta.telefono,
              correo: meta.correo,
              whatsapp: meta.whatsapp,
              esPrincipal: true,
              contactoPendiente: meta.contactoPendiente,
            },
          ],
        });
        if (!resCli.valido || !resCli.cliente || !resCli.contactos) {
          continue;
        }
        creado = { cliente: resCli.cliente, contactos: resCli.contactos };
        nuevosPorClave.set(item.clienteNuevoClave, creado);
        clientesCreados.push(resCli.cliente);
        contactosCreados.push(...resCli.contactos);
      }
      clienteId = creado.cliente.id;
      clienteNombre = creado.cliente.nombre;
      esClienteNuevo = true;
    } else {
      continue;
    }

    proyectosACrear.push({
      rowNumber: item.row.rowNumber,
      clienteId,
      clienteNombre,
      esClienteNuevo,
      proyectoInput: {
        clienteId,
        nombre: item.row.nombre,
        codigoContrato: item.row.codigoContrato,
        valorContratoRD: item.row.valorContratoRD,
        presupuestoViaticosRD: item.row.presupuestoViaticosRD,
        estado: item.row.estado,
        progresoPct: item.row.progresoPct,
        notas: item.row.notas,
      },
    });
  }

  return {
    clientesCreados,
    contactosCreados,
    proyectosACrear,
    omitidasManualCount: preview.filasValidas.length - filasActivas.length,
    erroresOmitidosCount: preview.filasConError.length,
  };
}

// ============================================================================
// Importación CSV de Clientes y Contactos (con vista previa)
// ============================================================================

export interface CsvContactoPreviewItem {
  rowNumber: number;
  clienteNombre: string;
  clienteRnc: string;
  contactoNombre: string;
  contactoCargo: string;
  telefono?: string;
  correo?: string;
  whatsapp?: string;
  preferenciaContacto: PreferenciaContacto;
  esClienteExistente: boolean;
  clienteExistenteId?: string;
  esDuplicado?: boolean;
  motivoDuplicado?: 'archivo' | 'existente';
  advertenciaDuplicado?: string;
  contactoPendiente?: boolean;
  advertenciaPendiente?: string;
  error?: string;
}

export function previsualizarImportacionCsvContactos(params: {
  csvText: string;
  clientesExistentes: Cliente[];
  contactosExistentes?: Contacto[];
}): {
  validos: CsvContactoPreviewItem[];
  advertencias: CsvContactoPreviewItem[];
  duplicados: CsvContactoPreviewItem[];
  errores: CsvContactoPreviewItem[];
} {
  const lines = (params.csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const validos: CsvContactoPreviewItem[] = [];
  const advertencias: CsvContactoPreviewItem[] = [];
  const duplicados: CsvContactoPreviewItem[] = [];
  const errores: CsvContactoPreviewItem[] = [];

  if (lines.length === 0) return { validos, advertencias, duplicados, errores };

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const parseLine = (line: string): string[] =>
    line.split(delimiter).map((cell) => cell.trim().replace(/^"(.*)"$/, '$1'));

  const headers = parseLine(lines[0]).map((h) => normalizarTextoComparacion(h));
  const hasHeader = headers.some((h) => h.includes('cliente') || h.includes('contacto') || h.includes('rnc'));
  const startIdx = hasHeader ? 1 : 0;

  const findCol = (keywords: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    const found = headers.findIndex((h) => keywords.some((k) => h.includes(k)));
    return found >= 0 ? found : fallbackIdx;
  };

  const idxCliente = findCol(['cliente', 'empresa', 'razon'], 0);
  const idxRnc = findCol(['rnc', 'cedula'], 1);
  const idxContacto = findCol(['contacto', 'nombre contacto'], 2);
  const idxCargo = findCol(['cargo', 'puesto'], 3);
  const idxTelefono = findCol(['telefono', 'tel', 'celular'], 4);
  const idxCorreo = findCol(['correo', 'email', 'mail'], 5);
  const idxWhatsapp = findCol(['whatsapp', 'wa'], 6);
  const idxPref = findCol(['preferencia'], 7);

  const contactosExistentesPorCliente = new Set<string>();
  for (const c of params.contactosExistentes ?? []) {
    const nomNorm = normalizarTextoComparacion(c.nombre);
    if (c.clienteId && nomNorm) {
      contactosExistentesPorCliente.add(`${c.clienteId}::${nomNorm}`);
    }
  }
  const vistosEnArchivo = new Set<string>();

  for (let i = startIdx; i < lines.length; i++) {
    const cols = parseLine(lines[i]);
    const rowNumber = i + 1;
    const clienteNombre = cols[idxCliente] ?? '';
    const clienteRnc = cols[idxRnc] ?? '';
    const contactoNombre = (cols[idxContacto] ?? '').trim();
    const contactoCargo = cols[idxCargo] ?? 'Contacto principal';
    const telefono = cols[idxTelefono]?.trim() || undefined;
    const correo = cols[idxCorreo]?.trim() || undefined;
    const whatsapp = cols[idxWhatsapp]?.trim() || undefined;
    const prefRaw = normalizarTextoComparacion(cols[idxPref] ?? '');
    const preferenciaContacto: PreferenciaContacto =
      prefRaw === 'correo' || prefRaw === 'email'
        ? 'correo'
        : prefRaw === 'whatsapp'
        ? 'whatsapp'
        : telefono
        ? 'telefono'
        : correo
        ? 'correo'
        : whatsapp
        ? 'whatsapp'
        : 'telefono';

    const match = buscarClienteExistentePorRncONombre(
      params.clientesExistentes,
      clienteNombre,
      clienteRnc
    );

    const sinMedioContacto = !telefono && !correo && !whatsapp;
    const esContactoPendiente = Boolean(contactoNombre && sinMedioContacto);

    const check = crearClienteConContactos({
      empresaId: 'csv-preview',
      nombre: match ? match.cliente.nombre : clienteNombre,
      rnc: match ? match.cliente.rnc || clienteRnc || 'N/A' : clienteRnc,
      contactoPendiente: esContactoPendiente,
      contactos: [
        {
          nombre: contactoNombre,
          cargo: contactoCargo,
          telefono,
          correo,
          whatsapp,
          preferenciaContacto,
          esPrincipal: true,
          contactoPendiente: esContactoPendiente,
        },
      ],
    });

    const itemBase: CsvContactoPreviewItem = {
      rowNumber,
      clienteNombre: match ? match.cliente.nombre : clienteNombre,
      clienteRnc: match ? match.cliente.rnc : clienteRnc,
      contactoNombre,
      contactoCargo,
      telefono,
      correo,
      whatsapp,
      preferenciaContacto,
      esClienteExistente: Boolean(match),
      clienteExistenteId: match?.cliente.id,
      ...(esContactoPendiente
        ? {
            contactoPendiente: true,
            advertenciaPendiente:
              'Contacto sin teléfono, correo ni WhatsApp; se importará con contacto pendiente de completar.',
          }
        : {}),
      ...(check.valido ? {} : { error: check.error }),
    };

    if (!check.valido) {
      errores.push(itemBase);
      continue;
    }

    const contactoNorm = normalizarTextoComparacion(contactoNombre);
    const clienteKey = match
      ? `id:${match.cliente.id}`
      : normalizarRncComparacion(clienteRnc)
      ? `rnc:${normalizarRncComparacion(clienteRnc)}`
      : `nom:${normalizarTextoComparacion(clienteNombre)}`;
    const claveUnica = `${clienteKey}::${contactoNorm}`;

    const esDupArchivo = vistosEnArchivo.has(claveUnica);
    const esDupExistente =
      Boolean(match) && contactosExistentesPorCliente.has(`${match!.cliente.id}::${contactoNorm}`);

    if (esDupArchivo || esDupExistente) {
      duplicados.push({
        ...itemBase,
        esDuplicado: true,
        motivoDuplicado: esDupArchivo ? 'archivo' : 'existente',
        advertenciaDuplicado: esDupArchivo
          ? `Contacto duplicado en el archivo CSV para "${itemBase.clienteNombre}".`
          : `El contacto "${contactoNombre}" ya existe en "${itemBase.clienteNombre}".`,
      });
    } else {
      vistosEnArchivo.add(claveUnica);
      validos.push(itemBase);
      if (esContactoPendiente) {
        advertencias.push(itemBase);
      }
    }
  }

  return { validos, advertencias, duplicados, errores };
}

// ============================================================================
// Alertas Comerciales y Recordatorios
// ============================================================================

export type TipoAlertaComercial =
  | 'licitacion_proxima'
  | 'licitacion_vencida'
  | 'documentos_pendientes'
  | 'formalizacion_contrato_vencida'
  | 'oportunidad_estancada'
  | 'accion_vencida'
  | 'contacto_pendiente';

export interface AlertaComercial {
  id: string;
  tipo: TipoAlertaComercial;
  severidad: 'critica' | 'advertencia' | 'informativa';
  titulo: string;
  detalle: string;
  oportunidadId?: string;
  clienteId?: string;
  fechaReferenciaIso: string;
}

export function calcularDiasSinMovimiento(
  oportunidad: Pick<Oportunidad, 'id' | 'updatedAt'>,
  actividades: ActividadComercial[],
  hoyIso: string = obtenerFechaHoyAST()
): number {
  const fechas = actividades
    .filter((a) => a.oportunidadId === oportunidad.id)
    .map((a) => a.fecha.slice(0, 10))
    .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f));

  const ultimaActividad =
    fechas.length > 0 ? fechas.sort((a, b) => b.localeCompare(a))[0] : oportunidad.updatedAt.slice(0, 10);

  return Math.max(0, calcularDiasEntreIso(ultimaActividad, hoyIso));
}

export function esOportunidadEstancada(
  oportunidad: Pick<Oportunidad, 'id' | 'etapa' | 'updatedAt'>,
  actividades: ActividadComercial[],
  reglas: ComercialConfigVersion,
  hoyIso: string = obtenerFechaHoyAST()
): boolean {
  if (ETAPAS_CERRADAS_OPORTUNIDAD.includes(oportunidad.etapa)) return false;
  return calcularDiasSinMovimiento(oportunidad, actividades, hoyIso) >= reglas.diasEstancamiento;
}

const LONGITUD_FECHA_ISO = 10;
const MAX_DOCS_EN_DETALLE_ALERTA = 2;
const PRIORIDAD_ALERTA_COMERCIAL: Record<AlertaComercial['severidad'], number> = {
  critica: 0,
  advertencia: 1,
  informativa: 2,
};

export function calcularAlertasComerciales(params: {
  empresaId: string;
  oportunidades: Oportunidad[];
  actividades: ActividadComercial[];
  clientes: Cliente[];
  contactos?: Contacto[];
  configuracion?: ConfiguracionEmpresa;
  hoyIso?: string;
}): AlertaComercial[] {
  const {
    empresaId,
    oportunidades,
    actividades,
    clientes,
    contactos = [],
    configuracion,
    hoyIso = obtenerFechaHoyAST(),
  } = params;

  if (!empresaId || !empresaId.trim()) {
    throw new Error('El parámetro empresaId es obligatorio para calcular alertas comerciales.');
  }

  const configSegura = asegurarConfiguracionEmpresa(empresaId.trim(), configuracion);
  const reglas = obtenerReglasComercialesVigentes(configSegura, hoyIso);
  const umbralCriticoDias = reglas.umbralCriticoDiasLicitacion;

  const clientePorId = new Map(clientes.map((c) => [c.id, c]));
  const alertas: AlertaComercial[] = [];

  for (const op of oportunidades) {
    const cliente = clientePorId.get(op.clienteId);
    const clienteNombre = cliente?.nombre ?? 'Cliente';
    const tituloOp = op.titulo?.trim() || clienteNombre;
    const cerrada = ETAPAS_CERRADAS_OPORTUNIDAD.includes(op.etapa);

    // 1. Licitación: fecha límite y documentos faltantes
    if (!cerrada && op.datosLicitacion?.fechaLimiteOfertas) {
      const limite = op.datosLicitacion.fechaLimiteOfertas.slice(0, LONGITUD_FECHA_ISO);
      const diasRestantes = calcularDiasEntreIso(hoyIso, limite);
      if (diasRestantes < 0) {
        alertas.push({
          id: `com-lic-venc-${op.id}`,
          tipo: 'licitacion_vencida',
          severidad: 'critica',
          titulo: `Licitación con fecha límite vencida: ${tituloOp}`,
          detalle: `Proceso ${op.datosLicitacion.numeroProceso || 'S/N'} (${clienteNombre}) venció el ${limite}.`,
          oportunidadId: op.id,
          clienteId: op.clienteId,
          fechaReferenciaIso: limite,
        });
      } else if (diasRestantes <= reglas.diasAntelacionRecordatorio) {
        alertas.push({
          id: `com-lic-prox-${op.id}`,
          tipo: 'licitacion_proxima',
          severidad: diasRestantes <= umbralCriticoDias ? 'critica' : 'advertencia',
          titulo: `Cierre de ofertas en ${diasRestantes} día(s): ${tituloOp}`,
          detalle: `Proceso ${op.datosLicitacion.numeroProceso || 'S/N'} · Entidad: ${op.datosLicitacion.entidadConvocante || clienteNombre} · Límite ${limite}.`,
          oportunidadId: op.id,
          clienteId: op.clienteId,
          fechaReferenciaIso: limite,
        });
      }

      const docsFaltantes = op.datosLicitacion.documentosRequeridos.filter((d) => !d.entregado);
      if (docsFaltantes.length > 0 && diasRestantes <= reglas.diasAntelacionRecordatorio) {
        alertas.push({
          id: `com-docs-${op.id}`,
          tipo: 'documentos_pendientes',
          severidad: diasRestantes <= umbralCriticoDias ? 'critica' : 'advertencia',
          titulo: `${docsFaltantes.length} documento(s) pendiente(s) en ${tituloOp}`,
          detalle: `Faltan: ${docsFaltantes.slice(0, MAX_DOCS_EN_DETALLE_ALERTA).map((d) => d.nombre).join(', ')}${docsFaltantes.length > MAX_DOCS_EN_DETALLE_ALERTA ? '…' : ''}`,
          oportunidadId: op.id,
          clienteId: op.clienteId,
          fechaReferenciaIso: limite,
        });
      }
    }

    // 2. Contrato firmado ganado por excepción sin formalizar cotización dentro del plazo
    if (
      op.etapa === 'ganada' &&
      !op.cotizacionAprobada &&
      !op.cotizacionFormalizadaEn &&
      validarContratoFirmadoOportunidad(op.contratoFirmado)
    ) {
      const contrato = op.contratoFirmado!;
      const plazo =
        contrato.plazoFormalizarCotizacionDias > 0
          ? contrato.plazoFormalizarCotizacionDias
          : reglas.plazoFormalizarCotizacionPorTipo[op.tipo];
      const fechaLimite = sumarDiasIso(contrato.fechaFirma, plazo);
      if (hoyIso > fechaLimite) {
        const diasVencidos = calcularDiasEntreIso(fechaLimite, hoyIso);
        alertas.push({
          id: `com-form-venc-${op.id}`,
          tipo: 'formalizacion_contrato_vencida',
          severidad: 'critica',
          titulo: `Plazo vencido para formalizar cotización: ${tituloOp}`,
          detalle: `Contrato firmado el ${contrato.fechaFirma} (límite ${fechaLimite}, vencido hace ${diasVencidos} día(s)). Formaliza la cotización en el proyecto.`,
          oportunidadId: op.id,
          clienteId: op.clienteId,
          fechaReferenciaIso: fechaLimite,
        });
      }
    }

    // 3. Oportunidad estancada
    if (!cerrada) {
      const diasSinMov = calcularDiasSinMovimiento(op, actividades, hoyIso);
      if (diasSinMov >= reglas.diasEstancamiento) {
        alertas.push({
          id: `com-estancada-${op.id}`,
          tipo: 'oportunidad_estancada',
          severidad: 'advertencia',
          titulo: `Oportunidad estancada (${diasSinMov} días sin movimiento): ${tituloOp}`,
          detalle: `${clienteNombre} · Próxima acción: ${op.proximaAccion || 'Sin definir'}.`,
          oportunidadId: op.id,
          clienteId: op.clienteId,
          fechaReferenciaIso: op.updatedAt.slice(0, LONGITUD_FECHA_ISO),
        });
      }
    }

    // 4. Acción próxima vencida por oportunidad (independiente de otras oportunidades del mismo cliente)
    const fechaAccion = (op.fechaProximaAccion ?? '').slice(0, LONGITUD_FECHA_ISO);
    if (!cerrada && esFechaIsoValida(fechaAccion) && fechaAccion <= hoyIso) {
      alertas.push({
        id: `com-accion-${op.id}`,
        tipo: 'accion_vencida',
        severidad: fechaAccion < hoyIso ? 'advertencia' : 'informativa',
        titulo: `Acción próxima vencida: ${tituloOp}`,
        detalle: `${clienteNombre} · Programada (${fechaAccion}): ${op.proximaAccion || 'Realizar seguimiento'}.`,
        oportunidadId: op.id,
        clienteId: op.clienteId,
        fechaReferenciaIso: fechaAccion,
      });
    }
  }

  // 5. Clientes con contacto pendiente de completar medios de contacto
  const clientesConContactoPendienteReportado = new Set<string>();
  for (const contacto of contactos) {
    if (!contacto.contactoPendiente) continue;
    if (
      contacto.telefono?.trim() ||
      contacto.correo?.trim() ||
      contacto.whatsapp?.trim()
    ) {
      continue;
    }
    if (clientesConContactoPendienteReportado.has(contacto.clienteId)) continue;
    clientesConContactoPendienteReportado.add(contacto.clienteId);
    const cliente = clientePorId.get(contacto.clienteId);
    const clienteNombre = cliente?.nombre ?? 'Cliente';
    alertas.push({
      id: `com-cnt-pend-${contacto.id}`,
      tipo: 'contacto_pendiente',
      severidad: 'informativa',
      titulo: 'Contacto pendiente de completar',
      detalle: `${clienteNombre} · Completa teléfono, correo o WhatsApp de "${contacto.nombre}".`,
      clienteId: contacto.clienteId,
      fechaReferenciaIso: (contacto.updatedAt || hoyIso).slice(0, LONGITUD_FECHA_ISO),
    });
  }

  return alertas.sort((a, b) => {
    const pDiff = PRIORIDAD_ALERTA_COMERCIAL[a.severidad] - PRIORIDAD_ALERTA_COMERCIAL[b.severidad];
    if (pDiff !== 0) return pDiff;
    return a.fechaReferenciaIso.localeCompare(b.fechaReferenciaIso);
  });
}

export interface ResultadoEnvioRecordatorioCorreo {
  enviado: boolean;
  motivo: string;
}

export function enviarRecordatorioCorreo(params: {
  contacto: Contacto;
  oportunidad: Pick<Oportunidad, 'id' | 'titulo'>;
  asunto: string;
  cuerpo: string;
  habilitado: boolean;
}): ResultadoEnvioRecordatorioCorreo {
  const { contacto, asunto, cuerpo, habilitado } = params;

  if (!habilitado) {
    return {
      enviado: false,
      motivo: 'Los recordatorios por correo están desactivados en Configuración > Comercial.',
    };
  }

  if (contacto.preferenciaContacto !== 'correo') {
    return {
      enviado: false,
      motivo: `El contacto "${contacto.nombre}" prefiere "${contacto.preferenciaContacto}", no correo electrónico.`,
    };
  }

  if (!esCorreoValido(contacto.correo)) {
    return {
      enviado: false,
      motivo: `El contacto "${contacto.nombre}" no tiene un correo electrónico válido registrado.`,
    };
  }

  if (!asunto.trim() || !cuerpo.trim()) {
    return {
      enviado: false,
      motivo: 'El asunto y el mensaje del recordatorio son obligatorios.',
    };
  }

  // No hay servidor de correo conectado en la fase piloto
  return {
    enviado: false,
    motivo: 'Envío de correo no configurado',
  };
}
