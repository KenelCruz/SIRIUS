import {
  LIMITE_ALMACENAMIENTO_FOTOS_BYTES,
  construirResumenAlmacenamientoFotos,
  evaluarCuotaAlmacenamientoFotos,
  seleccionarFotosPurgables,
} from '../domain';
import type {
  FotoCampoColaRegistro,
  ResumenAlmacenamientoFotos,
} from '../types/domain';

const DB_NAME = 'sirius_campo_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'fotos_campo';

export interface FotoStorageAdapter {
  getAll(): Promise<FotoCampoColaRegistro[]>;
  get(id: string): Promise<FotoCampoColaRegistro | undefined>;
  put(registro: FotoCampoColaRegistro): Promise<void>;
  delete(id: string): Promise<void>;
}

class MemoryFotoStorageAdapter implements FotoStorageAdapter {
  private map = new Map<string, FotoCampoColaRegistro>();

  async getAll(): Promise<FotoCampoColaRegistro[]> {
    return Array.from(this.map.values()).map((r) => structuredClone(r));
  }

  async get(id: string): Promise<FotoCampoColaRegistro | undefined> {
    const item = this.map.get(id);
    return item ? structuredClone(item) : undefined;
  }

  async put(registro: FotoCampoColaRegistro): Promise<void> {
    this.map.set(registro.id, structuredClone(registro));
  }

  async delete(id: string): Promise<void> {
    this.map.delete(id);
  }
}

class IndexedDbFotoStorageAdapter implements FotoStorageAdapter {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private fallback = new MemoryFotoStorageAdapter();

  private abrirDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB no disponible.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('empresaId', 'empresaId', { unique: false });
          store.createIndex('estadoSubida', 'estadoSubida', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB.'));
    });
    return this.dbPromise;
  }

  async getAll(): Promise<FotoCampoColaRegistro[]> {
    try {
      const db = await this.abrirDb();
      return await new Promise<FotoCampoColaRegistro[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as FotoCampoColaRegistro[]) || []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.fallback.getAll();
    }
  }

  async get(id: string): Promise<FotoCampoColaRegistro | undefined> {
    try {
      const db = await this.abrirDb();
      return await new Promise<FotoCampoColaRegistro | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result as FotoCampoColaRegistro | undefined);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.fallback.get(id);
    }
  }

  async put(registro: FotoCampoColaRegistro): Promise<void> {
    try {
      const db = await this.abrirDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(registro);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      await this.fallback.put(registro);
    }
  }

  async delete(id: string): Promise<void> {
    try {
      const db = await this.abrirDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      await this.fallback.delete(id);
    }
  }
}

export class FotoCampoLocalStore {
  private adapter: FotoStorageAdapter;
  readonly limiteBytes: number;

  constructor(options?: {
    adapter?: FotoStorageAdapter;
    limiteBytes?: number;
  }) {
    this.adapter =
      options?.adapter ??
      (typeof indexedDB !== 'undefined'
        ? new IndexedDbFotoStorageAdapter()
        : new MemoryFotoStorageAdapter());
    this.limiteBytes = options?.limiteBytes ?? LIMITE_ALMACENAMIENTO_FOTOS_BYTES;
  }

  async listarFotos(empresaId?: string): Promise<FotoCampoColaRegistro[]> {
    const todas = await this.adapter.getAll();
    const filtradas = empresaId ? todas.filter((r) => r.empresaId === empresaId) : todas;
    return filtradas.sort((a, b) => b.creadoEnIso.localeCompare(a.creadoEnIso));
  }

  async obtenerFoto(id: string): Promise<FotoCampoColaRegistro | undefined> {
    return this.adapter.get(id);
  }

  async obtenerResumen(empresaId?: string): Promise<ResumenAlmacenamientoFotos> {
    // La cuota es por dispositivo (incluye todas las empresas guardadas en el navegador),
    // mientras que los contadores reflejan la empresa activa si se especifica.
    const todas = await this.adapter.getAll();
    const bytesDispositivo = todas.reduce((sum, r) => sum + Math.max(0, r.bytesAlmacenados || 0), 0);
    const visibles = empresaId ? todas.filter((r) => r.empresaId === empresaId) : todas;
    const base = construirResumenAlmacenamientoFotos(visibles, this.limiteBytes);
    const evalDispositivo = evaluarCuotaAlmacenamientoFotos(bytesDispositivo, 0, this.limiteBytes);
    return {
      ...base,
      bytesUsados: bytesDispositivo,
      porcentajeUso: evalDispositivo.porcentajeUso,
      enAdvertencia: evalDispositivo.enAdvertencia,
      superaLimite: evalDispositivo.superaLimite,
    };
  }

  async guardarFoto(
    registro: FotoCampoColaRegistro,
    options: { autoPurgarSubidas?: boolean } = { autoPurgarSubidas: true }
  ): Promise<{ guardado: FotoCampoColaRegistro; purgablesEliminadas: number }> {
    const todas = await this.adapter.getAll();
    const existentesSinActual = todas.filter((r) => r.id !== registro.id);
    const bytesUsados = existentesSinActual.reduce(
      (sum, r) => sum + Math.max(0, r.bytesAlmacenados || 0),
      0
    );

    let evalCuota = evaluarCuotaAlmacenamientoFotos(
      bytesUsados,
      registro.bytesAlmacenados,
      this.limiteBytes
    );
    let purgablesEliminadas = 0;

    if (evalCuota.superaLimite && options.autoPurgarSubidas !== false) {
      const exceso = evalCuota.totalProyectado - this.limiteBytes;
      const { idsAPurgar, bytesLiberados } = seleccionarFotosPurgables(
        existentesSinActual,
        exceso
      );
      for (const id of idsAPurgar) {
        await this.adapter.delete(id);
        purgablesEliminadas += 1;
      }
      evalCuota = evaluarCuotaAlmacenamientoFotos(
        Math.max(0, bytesUsados - bytesLiberados),
        registro.bytesAlmacenados,
        this.limiteBytes
      );
    }

    if (evalCuota.superaLimite) {
      throw new Error(
        evalCuota.mensajeError ||
          'Límite local de almacenamiento por dispositivo alcanzado.'
      );
    }

    await this.adapter.put(registro);
    return { guardado: registro, purgablesEliminadas };
  }

  async actualizarFoto(
    id: string,
    patch: Partial<FotoCampoColaRegistro>
  ): Promise<FotoCampoColaRegistro | undefined> {
    const actual = await this.adapter.get(id);
    if (!actual) return undefined;
    const actualizado: FotoCampoColaRegistro = {
      ...actual,
      ...patch,
      actualizadoEnIso: new Date().toISOString(),
    };
    await this.adapter.put(actualizado);
    return actualizado;
  }

  async eliminarFoto(id: string): Promise<void> {
    await this.adapter.delete(id);
  }

  async purgarFotosSubidas(
    empresaId?: string,
    bytesObjetivo?: number
  ): Promise<{ eliminadas: number; bytesLiberados: number }> {
    const todas = await this.adapter.getAll();
    const candidatas = todas
      .filter((r) => r.estadoSubida === 'subida' && (!empresaId || r.empresaId === empresaId))
      .sort((a, b) => a.creadoEnIso.localeCompare(b.creadoEnIso));

    let eliminadas = 0;
    let bytesLiberados = 0;
    for (const reg of candidatas) {
      await this.adapter.delete(reg.id);
      eliminadas += 1;
      bytesLiberados += Math.max(0, reg.bytesAlmacenados || 0);
      if (bytesObjetivo !== undefined && bytesLiberados >= bytesObjetivo) {
        break;
      }
    }
    return { eliminadas, bytesLiberados };
  }
}

export const fotoCampoStore = new FotoCampoLocalStore();
export { MemoryFotoStorageAdapter };
