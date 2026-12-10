import type { EstadoSync } from '../types/domain';

export interface EntidadVersionada {
  id: string;
  version: number;
  updatedAt: string;
  syncStatus?: EstadoSync;
}

export interface SobrescrituraLWW {
  id: string;
  localUpdatedAt: string;
  remotoUpdatedAt: string;
}

export interface ResultadoReconciliacionLWW<T extends EntidadVersionada> {
  items: T[];
  sobrescritosLocales: SobrescrituraLWW[];
}

export function reconciliarEntidadLWW<T extends EntidadVersionada>(local: T, remoto: T): T {
  if (local.version !== remoto.version) {
    return local.version > remoto.version ? local : remoto;
  }
  const localTs = Date.parse(local.updatedAt) || 0;
  const remotoTs = Date.parse(remoto.updatedAt) || 0;
  return localTs >= remotoTs ? local : remoto;
}

export function reconciliarColeccionLWW<T extends EntidadVersionada>(
  locales: T[],
  remotos: T[]
): T[] {
  return reconciliarColeccionLWWConReporte(locales, remotos).items;
}

export function reconciliarColeccionLWWConReporte<T extends EntidadVersionada>(
  locales: T[],
  remotos: T[]
): ResultadoReconciliacionLWW<T> {
  const mapa = new Map<string, T>();
  const sobrescritosLocales: SobrescrituraLWW[] = [];

  for (const item of remotos) {
    mapa.set(item.id, item);
  }

  for (const localItem of locales) {
    const remotoItem = mapa.get(localItem.id);
    if (!remotoItem) {
      mapa.set(localItem.id, localItem);
    } else {
      const ganador = reconciliarEntidadLWW(localItem, remotoItem);
      const teniaCambiosLocales =
        localItem.syncStatus === 'pending' || localItem.syncStatus === 'needs_ocr';
      if (teniaCambiosLocales && ganador === remotoItem) {
        sobrescritosLocales.push({
          id: localItem.id,
          localUpdatedAt: localItem.updatedAt,
          remotoUpdatedAt: remotoItem.updatedAt,
        });
      }
      mapa.set(localItem.id, ganador);
    }
  }

  return {
    items: Array.from(mapa.values()),
    sobrescritosLocales,
  };
}

export type NivelAntiguedadDatos = 'reciente' | 'desactualizado' | 'critico' | 'sin_sincronizar';

export interface EvaluacionAntiguedadDatos {
  estado: NivelAntiguedadDatos;
  minutosTranscurridos: number | null;
  etiquetaAntiguedad: string;
  mensajeAviso: string | null;
  requiereAviso: boolean;
}

export function evaluarAntiguedadDatos(
  lastSyncedAt?: string,
  ahoraMs: number = Date.now(),
  umbralAdvertenciaMinutos: number = 30
): EvaluacionAntiguedadDatos {
  if (!lastSyncedAt) {
    return {
      estado: 'sin_sincronizar',
      minutosTranscurridos: null,
      etiquetaAntiguedad: 'Sin sincronización previa',
      mensajeAviso:
        'Aún no se registra una sincronización de respaldo. Los datos mostrados provienen únicamente de este dispositivo.',
      requiereAviso: true,
    };
  }

  const ts = Date.parse(lastSyncedAt);
  if (Number.isNaN(ts)) {
    return {
      estado: 'sin_sincronizar',
      minutosTranscurridos: null,
      etiquetaAntiguedad: 'Fecha de respaldo inválida',
      mensajeAviso:
        'No se pudo verificar cuándo se respaldaron estos datos. Conéctate o exporta un respaldo local.',
      requiereAviso: true,
    };
  }

  const diffMs = Math.max(0, ahoraMs - ts);
  const minutos = Math.floor(diffMs / 60000);
  const horas = Math.floor(minutos / 60);
  const dias = Math.floor(horas / 24);

  let etiquetaAntiguedad = 'Hace menos de 1 min';
  if (dias >= 1) {
    etiquetaAntiguedad = `Hace ${dias} día${dias === 1 ? '' : 's'}`;
  } else if (horas >= 1) {
    etiquetaAntiguedad = `Hace ${horas} h`;
  } else if (minutos >= 1) {
    etiquetaAntiguedad = `Hace ${minutos} min`;
  }

  if (minutos >= 24 * 60) {
    return {
      estado: 'critico',
      minutosTranscurridos: minutos,
      etiquetaAntiguedad,
      mensajeAviso: `Datos locales con ${etiquetaAntiguedad.toLowerCase()} de antigüedad. Verifica actualizaciones de rutas o asignaciones antes de iniciar campo.`,
      requiereAviso: true,
    };
  }

  if (minutos >= Math.max(1, umbralAdvertenciaMinutos)) {
    return {
      estado: 'desactualizado',
      minutosTranscurridos: minutos,
      etiquetaAntiguedad,
      mensajeAviso: `Último respaldo ${etiquetaAntiguedad.toLowerCase()}. Puede haber cambios recientes pendientes de actualizar.`,
      requiereAviso: true,
    };
  }

  return {
    estado: 'reciente',
    minutosTranscurridos: minutos,
    etiquetaAntiguedad,
    mensajeAviso: null,
    requiereAviso: false,
  };
}

