import type {
  EstadoGeocerca,
  RegistroCheckInCampo,
  RolEmpresa,
} from '../types/domain';
import { formatSantoDomingoAST } from '../utils/geodesy';
import type { AlertaOperativa } from './alertas';
import { formatearDistanciaGeocerca } from './geocerca';
import { obtenerFechaHoyAST } from './tecnico';

export type TipoEventoCampoPush = 'inicio_campo' | 'cierre_campo';

export interface EventoCampoPush {
  id: string;
  empresaId: string;
  tipo: TipoEventoCampoPush;
  rutaId: string;
  codigoParcela: string;
  rutaNombre: string;
  proyectoId: string;
  proyectoNombre: string;
  servicioId: string;
  servicioNombre: string;
  tecnicoUsuarioId: string;
  tecnicoNombre: string;
  timestampIso: string;
  fechaAst: string;
  fechaIso: string;
  estadoGeocerca?: EstadoGeocerca;
  distanciaParcelaM?: number;
  simulado?: boolean;
  leidoPorUsuarioIds: string[];
}

export interface PreferenciasPushCampo {
  sonidoActivo: boolean;
  notificacionBrowserActiva: boolean;
}

export const MAX_EVENTOS_PUSH_CAMPO = 30;
export const PUSH_CAMPO_CHANNEL_NAME = 'sirius_push_campo_channel_v1';
export const PUSH_CAMPO_CUSTOM_EVENT = 'sirius:push-campo';

export function claveEventosPushCampo(empresaId: string): string {
  return `sirius_push_campo_v1:${empresaId}`;
}

export function clavePreferenciasPushCampo(usuarioId: string): string {
  return `sirius_push_campo_prefs_v1:${usuarioId}`;
}

export function crearEventoCampoPush(params: {
  empresaId: string;
  tipo: TipoEventoCampoPush;
  rutaId: string;
  codigoParcela: string;
  rutaNombre: string;
  proyectoId: string;
  proyectoNombre: string;
  servicioId: string;
  servicioNombre: string;
  tecnicoUsuarioId: string;
  tecnicoNombre: string;
  checkInOut?: RegistroCheckInCampo;
  simulado?: boolean;
  now?: Date;
}): EventoCampoPush {
  const ahora = params.now ?? new Date();
  const suffix = Math.random().toString(36).slice(2, 7);
  return {
    id: `push-campo-${params.tipo}-${ahora.getTime()}-${suffix}`,
    empresaId: params.empresaId,
    tipo: params.tipo,
    rutaId: params.rutaId,
    codigoParcela: params.codigoParcela,
    rutaNombre: params.rutaNombre,
    proyectoId: params.proyectoId,
    proyectoNombre: params.proyectoNombre,
    servicioId: params.servicioId,
    servicioNombre: params.servicioNombre,
    tecnicoUsuarioId: params.tecnicoUsuarioId,
    tecnicoNombre: params.tecnicoNombre,
    timestampIso: ahora.toISOString(),
    fechaAst: formatSantoDomingoAST(ahora),
    fechaIso: obtenerFechaHoyAST(ahora),
    ...(params.checkInOut
      ? {
          estadoGeocerca: params.checkInOut.estadoGeocerca,
          distanciaParcelaM: params.checkInOut.distanciaBordeM,
        }
      : {}),
    ...(params.simulado ? { simulado: true } : {}),
    leidoPorUsuarioIds: [],
  };
}

function esEventoCampoPushValido(item: unknown): item is EventoCampoPush {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Partial<EventoCampoPush>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.empresaId === 'string' &&
    (obj.tipo === 'inicio_campo' || obj.tipo === 'cierre_campo') &&
    typeof obj.rutaId === 'string' &&
    typeof obj.codigoParcela === 'string' &&
    typeof obj.rutaNombre === 'string' &&
    typeof obj.servicioNombre === 'string' &&
    typeof obj.tecnicoNombre === 'string' &&
    typeof obj.timestampIso === 'string'
  );
}

export function cargarEventosPushCampo(empresaId: string): EventoCampoPush[] {
  if (!empresaId) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(claveEventosPushCampo(empresaId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(esEventoCampoPushValido)
      .map((ev) => ({
        ...ev,
        leidoPorUsuarioIds: Array.isArray(ev.leidoPorUsuarioIds)
          ? ev.leidoPorUsuarioIds.filter((x): x is string => typeof x === 'string')
          : [],
      }))
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
      .slice(0, MAX_EVENTOS_PUSH_CAMPO);
  } catch {
    return [];
  }
}

export function guardarEventosPushCampo(
  empresaId: string,
  eventos: EventoCampoPush[]
): void {
  if (!empresaId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const acotados = [...eventos]
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
      .slice(0, MAX_EVENTOS_PUSH_CAMPO);
    localStorage.setItem(claveEventosPushCampo(empresaId), JSON.stringify(acotados));
  } catch {
    // Ignorar error de cuota o modo privado
  }
}

function emitirBroadcastPushCampo(evento: EventoCampoPush): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(PUSH_CAMPO_CHANNEL_NAME);
      channel.postMessage(evento);
      channel.close();
    }
  } catch {
    // Ignorar si el entorno no soporta BroadcastChannel
  }

  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<EventoCampoPush>(PUSH_CAMPO_CUSTOM_EVENT, { detail: evento })
      );
    }
  } catch {
    // Ignorar en entornos sin DOM
  }
}

export function registrarEventoCampoPush(evento: EventoCampoPush): EventoCampoPush[] {
  const actuales = cargarEventosPushCampo(evento.empresaId);
  const sinDuplicado = actuales.filter((item) => item.id !== evento.id);
  const actualizados = [evento, ...sinDuplicado]
    .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
    .slice(0, MAX_EVENTOS_PUSH_CAMPO);
  guardarEventosPushCampo(evento.empresaId, actualizados);
  emitirBroadcastPushCampo(evento);
  return actualizados;
}

export function eventoCampoLeidoPor(
  evento: EventoCampoPush,
  usuarioId: string
): boolean {
  if (!usuarioId) return false;
  return evento.leidoPorUsuarioIds.includes(usuarioId);
}

export function obtenerEventosCampoNoLeidos(
  eventos: EventoCampoPush[],
  usuarioId: string
): EventoCampoPush[] {
  if (!usuarioId) return eventos;
  return eventos.filter((ev) => !eventoCampoLeidoPor(ev, usuarioId));
}

export function marcarEventoCampoLeido(
  empresaId: string,
  eventoId: string,
  usuarioId: string
): EventoCampoPush[] {
  const actuales = cargarEventosPushCampo(empresaId);
  if (!usuarioId) return actuales;
  const actualizados = actuales.map((ev) => {
    if (ev.id !== eventoId || ev.leidoPorUsuarioIds.includes(usuarioId)) return ev;
    return {
      ...ev,
      leidoPorUsuarioIds: [...ev.leidoPorUsuarioIds, usuarioId],
    };
  });
  guardarEventosPushCampo(empresaId, actualizados);
  return actualizados;
}

export function marcarTodosEventosCampoLeidos(
  empresaId: string,
  usuarioId: string
): EventoCampoPush[] {
  const actuales = cargarEventosPushCampo(empresaId);
  if (!usuarioId) return actuales;
  const actualizados = actuales.map((ev) =>
    ev.leidoPorUsuarioIds.includes(usuarioId)
      ? ev
      : { ...ev, leidoPorUsuarioIds: [...ev.leidoPorUsuarioIds, usuarioId] }
  );
  guardarEventosPushCampo(empresaId, actualizados);
  return actualizados;
}

export function limpiarEventosPushCampo(empresaId: string): void {
  if (!empresaId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(claveEventosPushCampo(empresaId));
  } catch {
    // Ignorar error de almacenamiento
  }
}

export function formatearEtiquetaGeocercaPush(
  estado?: EstadoGeocerca,
  distanciaM?: number
): string | null {
  if (!estado) return null;
  const distTexto =
    typeof distanciaM === 'number' && Number.isFinite(distanciaM) && distanciaM > 0
      ? ` · ${formatearDistanciaGeocerca(distanciaM)}`
      : '';
  switch (estado) {
    case 'en_parcela':
      return `En parcela${distTexto}`;
    case 'cerca_parcela':
      return `Cerca de parcela${distTexto}`;
    case 'fuera_rango':
      return `Fuera de geocerca${distTexto}`;
    default:
      return null;
  }
}

export function mapEventoCampoPushAAlertaOperativa(
  evento: EventoCampoPush,
  _rol?: RolEmpresa
): AlertaOperativa {
  const esInicio = evento.tipo === 'inicio_campo';
  const geoTexto = formatearEtiquetaGeocercaPush(
    evento.estadoGeocerca,
    evento.distanciaParcelaM
  );
  const sufijoSim = evento.simulado ? ' · Simulación' : '';
  const sufijoGeo = geoTexto ? ` (${geoTexto})` : '';

  return {
    id: evento.id,
    severidad: 'informativa',
    modulo: 'rutas',
    moduloEtiqueta: 'Campo en vivo',
    titulo: esInicio
      ? `Inicio de levantamiento · ${evento.codigoParcela}`
      : `Levantamiento finalizado · ${evento.codigoParcela}`,
    detalle: `${evento.tecnicoNombre} ${
      esInicio ? 'inició ruta de levantamiento' : 'finalizó trabajo en campo'
    } para "${evento.servicioNombre}" en ${evento.rutaNombre}${sufijoGeo} · ${evento.fechaAst}${sufijoSim}.`,
    fechaIso: evento.fechaIso,
    tabDestinoAdmin: 'proyectos',
    tabDestinoTecnico: 'ruta_detalle',
    entidadId: evento.rutaId,
    entidadTipo: 'ruta',
    accionEtiqueta: 'Ver ruta',
  };
}

export function cargarPreferenciasPushCampo(
  usuarioId: string
): PreferenciasPushCampo {
  const defaults: PreferenciasPushCampo = {
    sonidoActivo: true,
    notificacionBrowserActiva: false,
  };
  if (!usuarioId) return defaults;
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(clavePreferenciasPushCampo(usuarioId));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PreferenciasPushCampo>;
    return {
      sonidoActivo:
        typeof parsed.sonidoActivo === 'boolean' ? parsed.sonidoActivo : true,
      notificacionBrowserActiva:
        typeof parsed.notificacionBrowserActiva === 'boolean'
          ? parsed.notificacionBrowserActiva
          : false,
    };
  } catch {
    return defaults;
  }
}

export function guardarPreferenciasPushCampo(
  usuarioId: string,
  prefs: PreferenciasPushCampo
): void {
  if (!usuarioId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      clavePreferenciasPushCampo(usuarioId),
      JSON.stringify(prefs)
    );
  } catch {
    // Ignorar error de almacenamiento
  }
}

export function obtenerPermisoBrowserPush():
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported' {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export async function solicitarPermisoBrowserPush(): Promise<
  'granted' | 'denied' | 'default' | 'unsupported'
> {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    if (Notification.permission === 'granted') return 'granted';
    const res = await Notification.requestPermission();
    return res;
  } catch {
    return 'unsupported';
  }
}

export function enviarNotificacionBrowserPush(evento: EventoCampoPush): boolean {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return false;
    }
    if (Notification.permission !== 'granted') return false;
    const esInicio = evento.tipo === 'inicio_campo';
    const titulo = esInicio
      ? `SIRIUS · Inicio en campo (${evento.codigoParcela})`
      : `SIRIUS · Cierre en campo (${evento.codigoParcela})`;
    const geoTxt = formatearEtiquetaGeocercaPush(
      evento.estadoGeocerca,
      evento.distanciaParcelaM
    );
    const body = `${evento.tecnicoNombre} ${
      esInicio ? 'inició' : 'finalizó'
    } "${evento.servicioNombre}" en ${evento.rutaNombre}${geoTxt ? ` · ${geoTxt}` : ''}.`;

    new Notification(titulo, {
      body,
      tag: evento.id,
    });
    return true;
  } catch {
    return false;
  }
}

export function reproducirTonoPushSimulado(tipo: TipoEventoCampoPush): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notas =
      tipo === 'inicio_campo' ? [587.33, 880] : [659.25, 987.77, 1174.66];
    const now = ctx.currentTime;

    notas.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.11;
      const end = start + 0.14;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.075, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignorar si Web Audio no está permitido o disponible
  }
}
