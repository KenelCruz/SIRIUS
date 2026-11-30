import {
  MENSAJE_ENLACE_NO_DISPONIBLE,
  esEnlaceCompartidoDisponible,
  proyectarVistaCliente,
  type VistaClienteProyecto,
} from '../domain';
import type { EstadoEmpresaSnapshot } from '../types/domain';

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

export interface ResolutorEnlaceCompartido {
  resolverEnlace(token: string): Promise<ResultadoResolucionEnlace>;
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
      ahoraIso.slice(0, 10)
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
}

export const localResolutorEnlace: ResolutorEnlaceCompartido =
  new LocalResolutorEnlaceCompartido();
