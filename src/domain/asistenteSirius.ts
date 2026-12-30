import type {
  CategoriaViatico,
  RolEmpresa,
  TipoOportunidad,
} from '../types/domain';
import {
  puedeCrearOEditarOperacion,
  puedeGestionarComercial,
  puedeVerAuditoria,
} from './permisos';
import { puedeVerConfiguracion } from './configuracion';

export type TipoAccionAsistente =
  | 'navegar_modulo'
  | 'abrir_modal_viatico'
  | 'abrir_modal_proyecto'
  | 'abrir_modal_kmz'
  | 'abrir_asistente_onboarding'
  | 'cambiar_tema'
  | 'abrir_licitaciones_por_vencer'
  | 'marcar_alertas_leidas'
  | 'posponer_vencimiento'
  | 'crear_cliente_rapido'
  | 'crear_oportunidad_rapida'
  | 'registrar_viatico_rapido'
  | 'simular_push_campo';

export type ModuloNavegableAsistente =
  | 'hoy'
  | 'comercial'
  | 'proyectos'
  | 'presupuestos'
  | 'agenda'
  | 'carta_ruta'
  | 'rutas'
  | 'map'
  | 'viaticos'
  | 'catalogos'
  | 'auditoria'
  | 'configuracion'
  | 'rutas_tecnico'
  | 'agenda_tecnico'
  | 'viaticos_tecnico';

export interface AccionAsistentePropuesta {
  id: string;
  tipo: TipoAccionAsistente;
  titulo: string;
  resumen: string;
  requiereConfirmacion: boolean;
  parametros: Record<string, string | number | boolean>;
  estado?: 'pendiente' | 'ejecutada' | 'cancelada' | 'error';
  resultadoTexto?: string;
}

export interface MensajeChatAsistente {
  id: string;
  rol: 'user' | 'assistant';
  texto: string;
  timestampIso: string;
  acciones?: AccionAsistentePropuesta[];
  modelo?: string;
  esError?: boolean;
}

export interface VencimientoResumenChat {
  claveDedupe: string;
  categoria: 'licitacion' | 'contrato_formalizacion' | 'contrato_renta';
  urgencia: 'vencido' | 'critico' | 'proximo';
  titulo: string;
  referenciaCodigo: string;
  etiquetaPlazo: string;
  fechaLimiteIso: string;
  oportunidadId?: string;
}

export interface ContextoAppAsistente {
  empresaNombre: string;
  rol: RolEmpresa;
  usuarioNombre: string;
  moneda: string;
  hoyIso: string;
  moduloActual: string;
  resumenOperativo: {
    proyectosTotal: number;
    rutasTotal: number;
    serviciosEnCampo: number;
    viaticosPendientes: number;
    viaticosAprobadosTotalRD: number;
    misionesEnCurso: number;
    misionesPorAprobar: number;
    rentasActivas: number;
    rentasVencidas: number;
    alertasNoLeidas: number;
    oportunidadesAbiertas: number;
    clientesTotal: number;
  };
  vencimientosProximos: VencimientoResumenChat[];
}

export const CATEGORIAS_VIATICO_VALIDAS: ReadonlySet<CategoriaViatico> = new Set([
  'Combustible',
  'Dieta',
  'Hospedaje',
  'Peaje',
  'Materiales',
  'Otro',
]);

export const MODULOS_ADMIN_VALIDOS: ReadonlySet<string> = new Set([
  'hoy',
  'comercial',
  'proyectos',
  'presupuestos',
  'agenda',
  'carta_ruta',
  'rutas',
  'map',
  'viaticos',
  'catalogos',
  'auditoria',
  'configuracion',
]);

export const MODULOS_TECNICO_VALIDOS: ReadonlySet<string> = new Set([
  'hoy',
  'rutas_tecnico',
  'agenda_tecnico',
  'viaticos_tecnico',
]);

export const MAX_MENSAJES_HISTORIAL = 40;
export const MAX_LONGITUD_TEXTO_CHAT = 2000;

export const GUIA_CONOCIMIENTO_SIRIUS = `
Guía operativa de la plataforma (SIRIUS / GeoMatrix RD — Levantamientos topográficos y agronómicos en República Dominicana):

1. Inicio (Tablero operativo):
   - Muestra "Atención prioritaria hoy", la barra plegable "Vencimientos próximos" (licitaciones, contratos marco por formalizar y rentas), el "Monitor de campo", "Alertas comerciales" y los indicadores clave (brigadas hoy, servicios activos, cuadrillas, flota y distribución de viáticos).
   - Desde los botones superiores puedes cambiar entre modo claro y oscuro, ver notificaciones en la campana, instalar la PWA y abrir este asistente.

2. Proyectos, Rutas y Mapas KMZ/DWG:
   - Crear proyecto: botón "Nuevo proyecto" en la barra superior (Admin/Coordinador) o desde Proyectos.
   - Subir archivo KMZ/KML: dentro de Proyectos o el botón de importar KMZ, selecciona el archivo; el sistema extrae parcelas, calcula área en tareas/m²/hectáreas y convierte a UTM 19N.
   - Visor cartográfico y 3D: en Mapa puedes alternar entre cartografía interactiva OpenStreetMap/Google Maps, diorama 3D y planos CAD (DWG/DXF).
   - Enlace público para cliente: dentro de un proyecto puedes generar un enlace de solo lectura para compartir avance con el cliente.

3. Cartas de Ruta y Misiones en campo:
   - En "Cartas de Ruta" se solicitan y aprueban salidas de brigadas con vehículo, equipos GNSS y presupuesto estimado.
   - El técnico/chofer ve sus rutas asignadas en "Mis rutas", hace check-in/check-out con geocerca, registra notas de bitácora y fotos de campo (funciona sin señal y se sincroniza al recuperar conexión).

4. Viáticos y lectura automática de recibos (OCR):
   - Registrar viático: botón "Registrar viático" (disponible en Inicio y Viáticos). Puedes tomar foto del comprobante para extraer comercio, monto RD$, ITBIS, NCF y categoría automáticamente, o llenarlo manualmente.
   - Los viáticos pasan por aprobación/rechazo de Admin/Coordinador. Si superan el tope por cargo, se marca un excedente para decidir si lo asume la empresa o se carga al colaborador.
   - Se pueden exportar reportes en PDF y Excel.

5. Comercial / CRM, Licitaciones y Contratos:
   - Subvistas: Pipeline (Kanban de oportunidades), Licitaciones (procesos formales públicos/privados con fecha límite y lista de documentos requeridos) y Clientes (con contactos y carga CSV).
   - Transiciones: puedes avanzar etapas, registrar actividades (llamada, visita, correo, reunión), generar cotizaciones PDF y ganar una oportunidad (con cotización aprobada o excepción Admin con contrato firmado y plazo para formalizar).
   - Cuando una licitación o contrato marco se acerca a su fecha límite, aparece en "Vencimientos próximos" y en la campana superior.

6. Vencimientos Proactivos:
   - Barra plegable en Inicio: muestra vencidos, críticos y próximos según los días de antelación configurados en Configuración > Comercial (puedes cambiar la vista rápida a 7d, 15d o 30d).
   - Cada aviso permite: Abrir directamente la licitación/contrato, Posponer (+1d o +3d), Marcar como visto o Reactivar desde la pestaña Pospuestos.
   - También incluye aviso flotante automático al abrir el tablero y notificaciones opcionales del navegador.

7. Agenda, Catálogos, Flota, Rentas y Presupuestos:
   - Agenda: asigna cuadrillas, vehículos y equipos GNSS a rutas por fechas; alerta automáticamente si hay conflictos de disponibilidad.
   - Catálogos: administra personal, cuadrillas, vehículos, equipos GNSS y contratos de renta (con alerta de rentas vencidas sin devolución).
   - Presupuestos: compara monto planificado vs ejecutado por proyecto y categoría, detectando sobregiros (>100%) o alertas (>=85%).

8. Auditoría, Configuración y Roles:
   - Auditoría: historial de cambios, overrides autorizados y centro completo de alertas filtrables por módulo y severidad.
   - Configuración (solo Admin): datos de empresa, cargos, topes de viáticos, rendimiento de flota, reglas comerciales (días de antelación y umbral crítico), feriados y asistente de puesta en marcha.
   - Roles: Admin (acceso total), Coordinador (operación, comercial y aprobaciones sin configuración crítica), Técnico y Chofer (solo sus rutas, agenda, bitácora y viáticos propios).

9. Modo Sin Conexión (PWA):
   - Los módulos de campo (Inicio técnico, Mis rutas, detalle, agenda, viáticos, mapa KMZ, visor CAD y bitácora) se guardan en caché automáticamente para funcionar sin señal.
   - Los módulos de oficina se cargan bajo demanda y se guardan al abrirlos por primera vez con conexión.
`.trim();

export function esAccionPermitidaParaRol(
  tipo: TipoAccionAsistente,
  rol: RolEmpresa,
  parametros?: Record<string, unknown>
): { permitida: boolean; motivo?: string } {
  const esTecnico = rol === 'tecnico';

  switch (tipo) {
    case 'cambiar_tema':
    case 'abrir_modal_viatico':
    case 'marcar_alertas_leidas':
      return { permitida: true };

    case 'navegar_modulo': {
      const modulo = String(parametros?.modulo ?? '').trim();
      if (esTecnico) {
        return MODULOS_TECNICO_VALIDOS.has(modulo)
          ? { permitida: true }
          : { permitida: false, motivo: 'Tu rol técnico solo puede acceder a Inicio, Mis rutas, Agenda y Mis viáticos.' };
      }
      if (modulo === 'configuracion' && !puedeVerConfiguracion(rol)) {
        return { permitida: false, motivo: 'Solo el rol Administrador puede abrir Configuración.' };
      }
      if (modulo === 'auditoria' && !puedeVerAuditoria(rol)) {
        return { permitida: false, motivo: 'No tienes permiso para abrir Auditoría.' };
      }
      if (modulo === 'comercial' && !puedeGestionarComercial(rol)) {
        return { permitida: false, motivo: 'No tienes permiso para acceder al módulo Comercial.' };
      }
      return MODULOS_ADMIN_VALIDOS.has(modulo)
        ? { permitida: true }
        : { permitida: false, motivo: `El módulo "${modulo}" no es válido.` };
    }

    case 'registrar_viatico_rapido':
      return { permitida: true };

    case 'abrir_modal_proyecto':
    case 'abrir_modal_kmz':
    case 'simular_push_campo':
      return puedeCrearOEditarOperacion(rol)
        ? { permitida: true }
        : { permitida: false, motivo: 'Esta acción está reservada para Admin o Coordinador.' };

    case 'abrir_asistente_onboarding':
      return rol === 'admin'
        ? { permitida: true }
        : { permitida: false, motivo: 'Solo el Administrador puede abrir el asistente de configuración inicial.' };

    case 'abrir_licitaciones_por_vencer':
    case 'posponer_vencimiento':
    case 'crear_cliente_rapido':
    case 'crear_oportunidad_rapida':
      return puedeGestionarComercial(rol)
        ? { permitida: true }
        : { permitida: false, motivo: 'Esta acción comercial requiere rol Admin o Coordinador.' };

    default:
      return { permitida: false, motivo: 'Acción no reconocida.' };
  }
}

export function sanitizarTipoOportunidad(valor: unknown): TipoOportunidad {
  return String(valor ?? '').toLowerCase() === 'publica' ? 'publica' : 'privada';
}

export function sanitizarCategoriaViatico(valor: unknown): CategoriaViatico {
  const txt = String(valor ?? '').trim().toLowerCase();
  if (txt.includes('combust') || txt.includes('gasol') || txt.includes('diesel')) return 'Combustible';
  if (txt.includes('diet') || txt.includes('comid') || txt.includes('almuerz') || txt.includes('cena')) return 'Dieta';
  if (txt.includes('hosped') || txt.includes('hotel')) return 'Hospedaje';
  if (txt.includes('peaj')) return 'Peaje';
  if (
    txt.includes('mater') ||
    txt.includes('estac') ||
    txt.includes('pintur') ||
    txt.includes('ferret')
  ) {
    return 'Materiales';
  }
  return 'Otro';
}

export function claveHistorialAsistente(empresaId: string, usuarioId: string): string {
  return `sirius_chat_historial_v1:${empresaId}:${usuarioId}`;
}

export function cargarHistorialAsistente(
  empresaId: string,
  usuarioId: string
): MensajeChatAsistente[] {
  if (!empresaId || !usuarioId) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(claveHistorialAsistente(empresaId, usuarioId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is MensajeChatAsistente =>
          Boolean(m) &&
          typeof m.id === 'string' &&
          (m.rol === 'user' || m.rol === 'assistant') &&
          typeof m.texto === 'string' &&
          typeof m.timestampIso === 'string'
      )
      .slice(-MAX_MENSAJES_HISTORIAL);
  } catch {
    return [];
  }
}

export function guardarHistorialAsistente(
  empresaId: string,
  usuarioId: string,
  mensajes: MensajeChatAsistente[]
): void {
  if (!empresaId || !usuarioId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      claveHistorialAsistente(empresaId, usuarioId),
      JSON.stringify(mensajes.slice(-MAX_MENSAJES_HISTORIAL))
    );
  } catch {
    // ignorar error de cuota o modo privado
  }
}

export function obtenerSugerenciasIniciales(rol: RolEmpresa): string[] {
  if (rol === 'tecnico') {
    return [
      '¿Cómo registro una bitácora y fotos sin señal?',
      '¿Cómo subo un comprobante de viático?',
      'Registra un viático de Combustible por RD$ 2,500',
      'Llévame a Mis rutas',
    ];
  }
  return [
    '¿Qué licitaciones o contratos están por vencer?',
    '¿Cómo subo un KMZ y creo un proyecto?',
    'Registra un viático de Combustible de RD$ 3,200',
    'Crea una licitación pública para MOPC por RD$ 450,000',
  ];
}
