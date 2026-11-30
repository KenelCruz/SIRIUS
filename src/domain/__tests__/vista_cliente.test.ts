import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import { localResolutorEnlace } from '../../data/ResolutorEnlace';
import { parsePublicShareToken } from '../../routes/publico';
import {
  generarTokenEnlaceCompartido,
  MENSAJE_ENLACE_NO_DISPONIBLE,
} from '../index';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
}

function collectAllKeysDeep(obj: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(obj)) {
    for (const item of obj) collectAllKeysDeep(item, out);
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      out.add(key);
      collectAllKeysDeep(value, out);
    }
  }
  return out;
}

const FORBIDDEN_INTERNAL_KEYS_ALWAYS = [
  'presupuestos',
  'presupuestoViaticosRD',
  'valorContratoRD',
  'costos',
  'costoTotalRD',
  'viaticos',
  'personal',
  'telefonos',
  'telefono',
  'vehiculos',
  'equipos',
  'cuadrillas',
  'asignaciones',
  'bitacoras',
  'historial',
  'margen',
  'aprobadoPorUsuarioId',
  'aprobadoPorNombre',
  'creadoPorUsuarioId',
  'creadoPorNombre',
];

describe('Parte 4 — Vistas para el cliente sin inicio de sesión (/compartido/:token)', () => {
  let repo: LocalRepositorioOperacion;

  beforeEach(async () => {
    installMemoryLocalStorage();
    repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
  });

  it('genera tokens de al menos 128 bits aleatorios sin incluir proyectoId ni exponer token en historial', async () => {
    const tokenA = generarTokenEnlaceCompartido();
    const tokenB = generarTokenEnlaceCompartido();
    expect(tokenA.length).toBeGreaterThanOrEqual(22);
    expect(tokenB.length).toBeGreaterThanOrEqual(22);
    expect(tokenA).not.toBe(tokenB);
    expect(tokenA).toMatch(/^[A-Za-z0-9_-]+$/);

    const enlace = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'cotizacion',
    });
    expect(enlace.token).not.toContain('proy-1');
    expect(enlace.token.length).toBeGreaterThanOrEqual(22);
    expect(enlace.vistas).toBe(0);
    expect(enlace.revocado).toBe(false);

    const snap = await repo.cargarSnapshotEmpresa('emp-aia');
    const historialConcat = JSON.stringify(snap.historial);
    expect(historialConcat).not.toContain(enlace.token);
  });

  it('prohíbe a técnicos crear o revocar enlaces compartidos', async () => {
    const enlace = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'avance',
    });

    await repo.iniciarSesion('carlos@aiaservices.do', 'demo123');
    await expect(
      repo.crearEnlaceCompartido({
        empresaId: 'emp-aia',
        proyectoId: 'proy-1',
        alcance: 'avance',
      })
    ).rejects.toThrowError(/Solo Admin o Coordinador/i);

    await expect(
      repo.revocarEnlaceCompartido({
        empresaId: 'emp-aia',
        enlaceId: enlace.id,
      })
    ).rejects.toThrowError(/Solo Admin o Coordinador/i);
  });

  it('resuelve sin sesión, incrementa vistas, y rechaza enlaces inválidos, expirados o revocados con mensaje genérico', async () => {
    const enlaceValido = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'cotizacion',
    });

    const enlaceExpirado = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'avance',
      expiraEn: '2020-01-01',
    });

    // Cerrar sesión para verificar acceso completamente público
    await repo.cerrarSesion();

    const res1 = await localResolutorEnlace.resolverEnlace(enlaceValido.token);
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.datos.alcance).toBe('cotizacion');
    }

    const res2 = await localResolutorEnlace.resolverEnlace(enlaceValido.token);
    expect(res2.ok).toBe(true);

    // Validar incremento de vistas en BD local
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    const snapVistas = await repo.cargarSnapshotEmpresa('emp-aia');
    const guardado = snapVistas.enlacesCompartidos?.find((e) => e.id === enlaceValido.id);
    expect(guardado?.vistas).toBe(2);

    // Expirado y desconocido -> mismo mensaje genérico
    await repo.cerrarSesion();
    const resExp = await localResolutorEnlace.resolverEnlace(enlaceExpirado.token);
    expect(resExp.ok).toBe(false);
    if (!resExp.ok) {
      expect(resExp.error).toBe(MENSAJE_ENLACE_NO_DISPONIBLE);
    }

    const resUnknown = await localResolutorEnlace.resolverEnlace('token_que_no_existe_123456');
    expect(resUnknown.ok).toBe(false);
    if (!resUnknown.ok) {
      expect(resUnknown.error).toBe(MENSAJE_ENLACE_NO_DISPONIBLE);
    }

    // Revocar y verificar bloqueo
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    await repo.revocarEnlaceCompartido({
      empresaId: 'emp-aia',
      enlaceId: enlaceValido.id,
    });
    await repo.cerrarSesion();
    const resRev = await localResolutorEnlace.resolverEnlace(enlaceValido.token);
    expect(resRev.ok).toBe(false);
    if (!resRev.ok) {
      expect(resRev.error).toBe(MENSAJE_ENLACE_NO_DISPONIBLE);
    }
  });

  it('audita que ni cotización ni avance filtran datos internos ni teléfono personal/cliente (y avance omite precios)', async () => {
    const enlaceCot = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'cotizacion',
    });
    const enlaceAvance = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'avance',
    });
    await repo.cerrarSesion();

    const resCot = await localResolutorEnlace.resolverEnlace(enlaceCot.token);
    expect(resCot.ok).toBe(true);
    if (resCot.ok) {
      const keysCot = collectAllKeysDeep(resCot.datos);
      for (const forbidden of FORBIDDEN_INTERNAL_KEYS_ALWAYS) {
        expect(keysCot.has(forbidden)).toBe(false);
      }
    }

    const resAv = await localResolutorEnlace.resolverEnlace(enlaceAvance.token);
    expect(resAv.ok).toBe(true);
    if (resAv.ok) {
      const keysAv = collectAllKeysDeep(resAv.datos);
      for (const forbidden of [...FORBIDDEN_INTERNAL_KEYS_ALWAYS, 'cotizacionRD', 'valorTotalRD', 'condicionesPago']) {
        expect(keysAv.has(forbidden)).toBe(false);
      }
      expect(keysAv.has('progresoPct')).toBe(true);
    }
  });

  it('parsea correctamente la ruta pública /compartido/:token', () => {
    expect(parsePublicShareToken('/compartido/abc123_DEF-90')).toBe('abc123_DEF-90');
    expect(parsePublicShareToken('/compartido/abc123_DEF-90/')).toBe('abc123_DEF-90');
    expect(parsePublicShareToken('/')).toBeNull();
    expect(parsePublicShareToken('/compartido/')).toBeNull();
    expect(parsePublicShareToken('/proyectos/pro-1')).toBeNull();
  });
});
