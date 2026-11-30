import { useCallback, useEffect, useState } from 'react';
import {
  LIMITE_ALMACENAMIENTO_FOTOS_BYTES,
  MAX_REINTENTOS_SUBIDA_FOTO,
  calcularBackoffReintentoMs,
  calcularProximoReintentoIso,
  seleccionarColaSubidaFotos,
} from '../domain';
import type {
  FotoCampoColaRegistro,
  ResumenAlmacenamientoFotos,
} from '../types/domain';
import { FotoCampoLocalStore, fotoCampoStore } from '../data/FotoCampoIndexedDb';

export type FotoUploadTransport = (params: {
  registro: FotoCampoColaRegistro;
  sessionToken: string;
}) => Promise<{ urlRemota: string; uploadedAt: string }>;

export const defaultFotoUploadTransport: FotoUploadTransport = async ({
  registro,
  sessionToken,
}) => {
  const res = await fetch('/api/field-photos/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-session-token': sessionToken,
    },
    body: JSON.stringify({
      id: registro.id,
      empresaId: registro.empresaId,
      meta: registro.meta,
      imageBase64: registro.dataUrl,
      mimeType: registro.meta.mimeType || 'image/jpeg',
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Error HTTP ${res.status} al subir foto de campo.`);
  }
  const json = await res.json();
  return {
    urlRemota: String(json.urlRemota || `/api/field-photos/${registro.empresaId}/${registro.id}`),
    uploadedAt: String(json.uploadedAt || new Date().toISOString()),
  };
};

export interface FotoSyncState {
  registros: FotoCampoColaRegistro[];
  resumen: ResumenAlmacenamientoFotos;
  isUploading: boolean;
  ultimoEvento?: string;
}

const EMPTY_RESUMEN: ResumenAlmacenamientoFotos = {
  totalFotos: 0,
  pendientes: 0,
  subiendo: 0,
  subidas: 0,
  conError: 0,
  bytesUsados: 0,
  limiteBytes: LIMITE_ALMACENAMIENTO_FOTOS_BYTES,
  porcentajeUso: 0,
  enAdvertencia: false,
  superaLimite: false,
};

export class FotoCampoSyncManager {
  private store: FotoCampoLocalStore;
  private transport: FotoUploadTransport;
  private listeners = new Set<() => void>();
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private isUploading = false;
  private inFlightPromise: Promise<{ subidas: number; fallidas: number }> | null = null;
  private activeEmpresaId = '';
  private activeToken = '';
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private ultimoEvento: string | undefined;

  constructor(options?: {
    store?: FotoCampoLocalStore;
    transport?: FotoUploadTransport;
  }) {
    this.store = options?.store ?? fotoCampoStore;
    this.transport = options?.transport ?? defaultFotoUploadTransport;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const fn of this.listeners) {
      fn();
    }
  }

  configurarContexto(params: {
    empresaId: string;
    sessionToken: string;
    isOnline: boolean;
  }) {
    const cambioOnline = !this.isOnline && params.isOnline;
    const cambioEmpresa = this.activeEmpresaId !== params.empresaId;
    this.activeEmpresaId = params.empresaId;
    this.activeToken = params.sessionToken;
    this.isOnline = params.isOnline;

    if (!params.isOnline) {
      this.limpiarTimer();
    }
    if ((cambioOnline || cambioEmpresa) && params.isOnline && params.empresaId && params.sessionToken) {
      void this.procesarCola();
    }
    this.notify();
  }

  private limpiarTimer() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  async obtenerEstado(empresaId?: string): Promise<FotoSyncState> {
    const emp = empresaId ?? (this.activeEmpresaId || undefined);
    const registros = await this.store.listarFotos(emp);
    const resumen = await this.store.obtenerResumen(emp);
    return {
      registros,
      resumen,
      isUploading: this.isUploading,
      ultimoEvento: this.ultimoEvento,
    };
  }

  async encolarFoto(
    registro: FotoCampoColaRegistro
  ): Promise<{ guardado: FotoCampoColaRegistro; purgablesEliminadas: number }> {
    const res = await this.store.guardarFoto(registro, { autoPurgarSubidas: true });
    this.ultimoEvento = this.isOnline
      ? 'Foto comprimida y encolada para subida en segundo plano.'
      : 'Foto comprimida y guardada en almacenamiento local (offline).';
    this.notify();
    if (this.isOnline && this.activeToken) {
      void this.procesarCola();
    }
    return res;
  }

  async procesarCola(options: { forzarReintentoInmediato?: boolean } = {}): Promise<{
    subidas: number;
    fallidas: number;
  }> {
    if (this.inFlightPromise) {
      if (!options.forzarReintentoInmediato) {
        return this.inFlightPromise;
      }
      await this.inFlightPromise;
    }
    if (!this.isOnline || !this.activeToken || !this.activeEmpresaId) {
      return { subidas: 0, fallidas: 0 };
    }

    const run = async (): Promise<{ subidas: number; fallidas: number }> => {
      this.limpiarTimer();
      this.isUploading = true;
      this.notify();

      let subidas = 0;
      let fallidas = 0;

      try {
        const todas = await this.store.listarFotos(this.activeEmpresaId);
        if (options.forzarReintentoInmediato) {
          for (const r of todas) {
            if (r.estadoSubida === 'error') {
              await this.store.actualizarFoto(r.id, {
                estadoSubida: 'pendiente',
                proximoReintentoEnIso: undefined,
              });
            }
          }
        }

        const listaActual = await this.store.listarFotos(this.activeEmpresaId);
        const elegibles = seleccionarColaSubidaFotos(listaActual, new Date().toISOString());

        for (const item of elegibles) {
          if (!this.isOnline || !this.activeToken) break;

          await this.store.actualizarFoto(item.id, {
            estadoSubida: 'subiendo',
          });
          this.notify();

          try {
            const uploaded = await this.transport({
              registro: item,
              sessionToken: this.activeToken,
            });
            await this.store.actualizarFoto(item.id, {
              estadoSubida: 'subida',
              urlRemota: uploaded.urlRemota,
              subidaEnIso: uploaded.uploadedAt,
              ultimoError: undefined,
              proximoReintentoEnIso: undefined,
            });
            subidas += 1;
            this.ultimoEvento = `Foto ${item.meta.predioNombre} subida (${subidas}).`;
          } catch (err: unknown) {
            const siguienteIntento = item.intentos + 1;
            const msg =
              err instanceof Error
                ? err.message
                : 'Error de conexión al subir la fotografía.';
            await this.store.actualizarFoto(item.id, {
              estadoSubida: 'error',
              intentos: siguienteIntento,
              ultimoError: msg,
              proximoReintentoEnIso:
                siguienteIntento < MAX_REINTENTOS_SUBIDA_FOTO
                  ? calcularProximoReintentoIso(siguienteIntento)
                  : undefined,
            });
            fallidas += 1;
            this.ultimoEvento = `Reintento programado para foto (${siguienteIntento}/${MAX_REINTENTOS_SUBIDA_FOTO}).`;
          }
          this.notify();
        }
      } finally {
        this.isUploading = false;
        this.inFlightPromise = null;
        this.notify();
        await this.programarSiguienteReintento();
      }

      return { subidas, fallidas };
    };

    this.inFlightPromise = run();
    return this.inFlightPromise;
  }

  private async programarSiguienteReintento() {
    if (!this.isOnline || !this.activeEmpresaId || !this.activeToken) return;
    const lista = await this.store.listarFotos(this.activeEmpresaId);
    const ahoraMs = Date.now();
    const reintentables = lista.filter(
      (r) =>
        (r.estadoSubida === 'pendiente' ||
          (r.estadoSubida === 'error' && r.intentos < MAX_REINTENTOS_SUBIDA_FOTO))
    );
    if (reintentables.length === 0) return;

    let minDelayMs = calcularBackoffReintentoMs(1);
    for (const r of reintentables) {
      if (r.estadoSubida === 'pendiente') {
        minDelayMs = 1500;
        break;
      }
      if (r.proximoReintentoEnIso) {
        const diff = Date.parse(r.proximoReintentoEnIso) - ahoraMs;
        minDelayMs = Math.min(minDelayMs, Math.max(1000, diff));
      }
    }

    this.limpiarTimer();
    this.retryTimer = setTimeout(() => {
      void this.procesarCola();
    }, minDelayMs);
  }

  async reintentarFoto(id: string): Promise<void> {
    await this.store.actualizarFoto(id, {
      estadoSubida: 'pendiente',
      intentos: 0,
      ultimoError: undefined,
      proximoReintentoEnIso: undefined,
    });
    this.notify();
    if (this.isOnline && this.activeToken) {
      await this.procesarCola();
    }
  }

  async purgarSubidas(
    empresaId?: string
  ): Promise<{ eliminadas: number; bytesLiberados: number }> {
    const res = await this.store.purgarFotosSubidas(
      empresaId ?? (this.activeEmpresaId || undefined)
    );
    if (res.eliminadas > 0) {
      this.ultimoEvento = `Se liberaron ${res.eliminadas} foto(s) ya respaldadas en el servidor.`;
    }
    this.notify();
    return res;
  }
}

export const fotoCampoSyncManager = new FotoCampoSyncManager();

export function useFotosCampoSync(params: {
  empresaId: string;
  sessionToken: string;
  isOnline: boolean;
}) {
  const { empresaId, sessionToken, isOnline } = params;
  const [state, setState] = useState<FotoSyncState>({
    registros: [],
    resumen: EMPTY_RESUMEN,
    isUploading: false,
  });

  const refrescar = useCallback(async () => {
    const next = await fotoCampoSyncManager.obtenerEstado(empresaId || undefined);
    setState(next);
  }, [empresaId]);

  useEffect(() => {
    fotoCampoSyncManager.configurarContexto({
      empresaId,
      sessionToken,
      isOnline,
    });
  }, [empresaId, sessionToken, isOnline]);

  useEffect(() => {
    let active = true;
    const syncLocal = async () => {
      const next = await fotoCampoSyncManager.obtenerEstado(empresaId || undefined);
      if (active) setState(next);
    };
    void syncLocal();
    const unsub = fotoCampoSyncManager.subscribe(() => {
      void syncLocal();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [empresaId]);

  const reintentarTodo = useCallback(async () => {
    await fotoCampoSyncManager.procesarCola({ forzarReintentoInmediato: true });
    await refrescar();
  }, [refrescar]);

  const reintentarUna = useCallback(
    async (id: string) => {
      await fotoCampoSyncManager.reintentarFoto(id);
      await refrescar();
    },
    [refrescar]
  );

  const liberarSubidas = useCallback(async () => {
    const res = await fotoCampoSyncManager.purgarSubidas(empresaId || undefined);
    await refrescar();
    return res;
  }, [empresaId, refrescar]);

  return {
    ...state,
    refrescar,
    reintentarTodo,
    reintentarUna,
    liberarSubidas,
  };
}
