import {
  MENSAJE_ENLACE_NO_DISPONIBLE,
  esEnlaceCompartidoDisponible,
  generarIdUuid,
  proyectarVistaCliente,
  validarRespuestaClientePortal,
  type InputRespuestaClientePortal,
  type VistaClienteProyecto,
} from '../domain';
import type {
  EstadoEmpresaSnapshot,
  HistorialEvento,
  RespuestaClientePortal,
} from '../types/domain';
import { formatSantoDomingoAST } from '../utils/geodesy';

const DB_STORAGE_KEY = 'sirius_saas_db_v3';

export type ResultadoResolucionEnlace =
  | {
      ok: true;
      datos: VistaClienteProyecto;
    }
  | {
      ok: false;
      error: string;
    };

export type ResultadoRespuestaCliente =
  | {
      ok: true;
      datos: VistaClienteProyecto;
      respuesta: RespuestaClientePortal;
    }
  | {
      ok: false;
      error: string;
    };

export interface ResolutorEnlaceCompartido {
  resolverEnlace(token: string): Promise<ResultadoResolucionEnlace>;
  registrarRespuestaCliente(
    token: string,
    input: Omit<InputRespuestaClientePortal, 'alcance'>
  ): Promise<ResultadoRespuestaCliente>;
}

export interface DatabaseConSnapshots {
  snapshotsPorEmpresa?: Record<string, EstadoEmpresaSnapshot>;
}

/**
 * Resuelve un token contra los snapshots almacenados, valida disponibilidad/revocación/expiración
 * e incrementa el contador de vistas sin exponer datos internos ni requerir sesión.
 */
export function resolverEnlaceEnDatabase(
  db: DatabaseConSnapshots,
  token: string,
  ahoraIso: string = new Date().toISOString()
): { resultado: ResultadoResolucionEnlace; modificado: boolean } {
  const tokenLimpio = (token || '').trim();
  if (!tokenLimpio || !db?.snapshotsPorEmpresa) {
    return {
      resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
      modificado: false,
    };
  }

  for (const snap of Object.values(db.snapshotsPorEmpresa)) {
    const enlaces = snap?.enlacesCompartidos;
    if (!Array.isArray(enlaces) || enlaces.length === 0) continue;

    const enlace = enlaces.find((e) => e.token === tokenLimpio);
    if (!enlace) continue;

    if (!esEnlaceCompartidoDisponible(enlace, ahoraIso)) {
      return {
        resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
        modificado: false,
      };
    }

    const datos = proyectarVistaCliente(
      snap,
      enlace.proyectoId,
      enlace.alcance,
      ahoraIso.slice(0, 10),
      enlace.respuestaCliente
    );
    if (!datos) {
      return {
        resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
        modificado: false,
      };
    }

    enlace.vistas = (Number.isFinite(enlace.vistas) ? enlace.vistas : 0) + 1;
    return {
      resultado: { ok: true, datos },
      modificado: true,
    };
  }

  return {
    resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
    modificado: false,
  };
}

/**
 * Registra la aprobación con firma digital u observaciones del cliente sobre un enlace activo.
 * Nunca expone el token en el historial de auditoría.
 */
export function registrarRespuestaClienteEnDatabase(
  db: DatabaseConSnapshots,
  token: string,
  input: Omit<InputRespuestaClientePortal, 'alcance'>,
  ahoraIso: string = new Date().toISOString()
): { resultado: ResultadoRespuestaCliente; modificado: boolean } {
  const tokenLimpio = (token || '').trim();
  if (!tokenLimpio || !db?.snapshotsPorEmpresa) {
    return {
      resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
      modificado: false,
    };
  }

  for (const snap of Object.values(db.snapshotsPorEmpresa)) {
    const enlaces = snap?.enlacesCompartidos;
    if (!Array.isArray(enlaces) || enlaces.length === 0) continue;

    const enlace = enlaces.find((e) => e.token === tokenLimpio);
    if (!enlace) continue;

    if (!esEnlaceCompartidoDisponible(enlace, ahoraIso)) {
      return {
        resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
        modificado: false,
      };
    }

    const validacion = validarRespuestaClientePortal({
      ...input,
      alcance: enlace.alcance,
      ahoraIso,
    });
    if (!validacion.valido || !validacion.respuesta) {
      return {
        resultado: {
          ok: false,
          error: validacion.error || 'No se pudo validar la respuesta del cliente.',
        },
        modificado: false,
      };
    }

    const respuesta = validacion.respuesta;
    enlace.respuestaCliente = respuesta;

    const proyecto = snap.proyectos.find((p) => p.id === enlace.proyectoId);
    if (proyecto) {
      if (respuesta.tipo === 'aprobacion_cotizacion') {
        proyecto.aprobacionClienteCotizacion = respuesta;
      } else if (respuesta.tipo === 'acta_entrega') {
        proyecto.conformidadClienteEntrega = respuesta;
      }
      proyecto.version = (Number.isFinite(proyecto.version) ? proyecto.version : 0) + 1;
      proyecto.updatedAt = ahoraIso;
      proyecto.syncStatus = 'pending';
    }

    const evento: HistorialEvento = {
      id: `hist-${generarIdUuid()}`,
      empresaId: snap.empresa.id,
      entidadTipo: 'enlace',
      entidadId: enlace.id,
      accion:
        respuesta.decision === 'aprobado'
          ? enlace.alcance === 'cotizacion'
            ? 'Cotización aprobada por cliente (firma digital)'
            : 'Acta de avance conformada por cliente (firma digital)'
          : 'Observaciones enviadas por cliente desde portal',
      detalle: `${respuesta.nombreFirmante}${
        respuesta.cargoORelacion ? ` (${respuesta.cargoORelacion})` : ''
      } · Enlace ${enlace.alcance}${
        respuesta.comentario ? ` · "${respuesta.comentario.slice(0, 100)}"` : ''
      }.`,
      valorNuevo: respuesta.decision,
      usuarioId: 'portal-cliente',
      usuarioNombre: respuesta.nombreFirmante,
      fechaAST: formatSantoDomingoAST(ahoraIso),
    };
    snap.historial = [evento, ...(snap.historial ?? [])];

    const datos = proyectarVistaCliente(
      snap,
      enlace.proyectoId,
      enlace.alcance,
      ahoraIso.slice(0, 10),
      respuesta
    );
    if (!datos) {
      return {
        resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
        modificado: false,
      };
    }

    return {
      resultado: { ok: true, datos, respuesta },
      modificado: true,
    };
  }

  return {
    resultado: { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE },
    modificado: false,
  };
}

export class LocalResolutorEnlaceCompartido implements ResolutorEnlaceCompartido {
  async resolverEnlace(token: string): Promise<ResultadoResolucionEnlace> {
    try {
      const raw = localStorage.getItem(DB_STORAGE_KEY);
      if (!raw) {
        return { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE };
      }
      const parsed = JSON.parse(raw) as DatabaseConSnapshots;
      const { resultado, modificado } = resolverEnlaceEnDatabase(parsed, token);
      if (modificado) {
        try {
          localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(parsed));
        } catch {
          // Ignorar fallo de cuota al incrementar vistas
        }
      }
      return resultado;
    } catch {
      return { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE };
    }
  }

  async registrarRespuestaCliente(
    token: string,
    input: Omit<InputRespuestaClientePortal, 'alcance'>
  ): Promise<ResultadoRespuestaCliente> {
    try {
      const raw = localStorage.getItem(DB_STORAGE_KEY);
      if (!raw) {
        return { ok: false, error: MENSAJE_ENLACE_NO_DISPONIBLE };
      }
      const parsed = JSON.parse(raw) as DatabaseConSnapshots;
      const { resultado, modificado } = registrarRespuestaClienteEnDatabase(
        parsed,
        token,
        input
      );
      if (modificado) {
        localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(parsed));
      }
      return resultado;
    } catch {
      return {
        ok: false,
        error: 'No se pudo guardar la respuesta del cliente en este dispositivo.',
      };
    }
  }
}

export const localResolutorEnlace: ResolutorEnlaceCompartido =
  new LocalResolutorEnlaceCompartido();
