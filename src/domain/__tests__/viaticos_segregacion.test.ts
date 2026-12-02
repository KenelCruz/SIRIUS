import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import type { MembresiaEmpresa } from '../../types/domain';
import {
  MENSAJE_IDENTIDAD_VIATICO_REQUERIDA,
  MENSAJE_MEMBRESIA_CREADOR_REQUERIDA,
  MENSAJE_VIATICO_PROPIO,
  tieneCoordinadorODelegadoParaAdmin,
  validarDecisionViatico,
  validarDelegacionAprobadorAdmin,
  validarEdicionViatico,
  validarRedistribucionViatico,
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

describe('Parte 3 — Separación de funciones y delegación en viáticos', () => {
  let repo: LocalRepositorioOperacion;

  beforeEach(() => {
    installMemoryLocalStorage();
    repo = new LocalRepositorioOperacion();
  });

  it('rechaza decisiones o redistribuciones si falta usuarioId, creadoPorUsuarioId o empresaId y compara estrictamente', () => {
    const membresias: MembresiaEmpresa[] = [
      { id: 'm1', empresaId: 'emp-aia', usuarioId: 'usr-coord', rol: 'coordinador', activo: true },
      { id: 'm2', empresaId: 'emp-aia', usuarioId: 'usr-tec1', rol: 'tecnico', activo: true },
    ];

    const sinDecisor = validarDecisionViatico({
      estadoActual: 'pendiente',
      rol: 'coordinador',
      nuevoEstado: 'aprobado',
      usuarioId: '',
      creadoPorUsuarioId: 'usr-tec1',
      empresaId: 'emp-aia',
      membresias,
    });
    expect(sinDecisor.valido).toBe(false);
    expect(sinDecisor.error).toBe(MENSAJE_IDENTIDAD_VIATICO_REQUERIDA);

    const sinCreador = validarDecisionViatico({
      estadoActual: 'pendiente',
      rol: 'coordinador',
      nuevoEstado: 'aprobado',
      usuarioId: 'usr-coord',
      creadoPorUsuarioId: '  ',
      empresaId: 'emp-aia',
      membresias,
    });
    expect(sinCreador.valido).toBe(false);
    expect(sinCreador.error).toBe(MENSAJE_IDENTIDAD_VIATICO_REQUERIDA);

    // Simula un llamador que omita los campos en tiempo de ejecución (undefined)
    const runtimeUndefined = validarDecisionViatico({
      estadoActual: 'pendiente',
      rol: 'coordinador',
      nuevoEstado: 'aprobado',
      usuarioId: undefined as unknown as string,
      creadoPorUsuarioId: undefined as unknown as string,
      empresaId: 'emp-aia',
      membresias,
    });
    expect(runtimeUndefined.valido).toBe(false);
    expect(runtimeUndefined.error).toBe(MENSAJE_IDENTIDAD_VIATICO_REQUERIDA);

    // Espacios alrededor no evaden la comparación estricta de autoaprobación
    const conEspacios = validarDecisionViatico({
      estadoActual: 'pendiente',
      rol: 'coordinador',
      nuevoEstado: 'aprobado',
      usuarioId: ' usr-coord ',
      creadoPorUsuarioId: 'usr-coord',
      empresaId: 'emp-aia',
      membresias,
    });
    expect(conEspacios.valido).toBe(false);
    expect(conEspacios.error).toBe(MENSAJE_VIATICO_PROPIO);

    const redistSinDecisor = validarRedistribucionViatico({
      viatico: {
        estadoAprobacion: 'pendiente',
        creadoPorUsuarioId: 'usr-tec1',
        empresaId: 'emp-aia',
      },
      rol: 'coordinador',
      usuarioId: '',
      empresaId: 'emp-aia',
      membresias,
    });
    expect(redistSinDecisor.valido).toBe(false);
    expect(redistSinDecisor.error).toBe(MENSAJE_IDENTIDAD_VIATICO_REQUERIDA);

    const redistSinCreador = validarRedistribucionViatico({
      viatico: {
        estadoAprobacion: 'pendiente',
        creadoPorUsuarioId: '',
        empresaId: 'emp-aia',
      },
      rol: 'coordinador',
      usuarioId: 'usr-coord',
      empresaId: 'emp-aia',
      membresias,
    });
    expect(redistSinCreador.valido).toBe(false);
    expect(redistSinCreador.error).toBe(MENSAJE_IDENTIDAD_VIATICO_REQUERIDA);

    const redistSinEmpresaViatico = validarRedistribucionViatico({
      viatico: {
        estadoAprobacion: 'pendiente',
        creadoPorUsuarioId: 'usr-tec1',
        empresaId: '',
      },
      rol: 'coordinador',
      usuarioId: 'usr-coord',
      empresaId: 'emp-aia',
      membresias,
    });
    expect(redistSinEmpresaViatico.valido).toBe(false);
    expect(redistSinEmpresaViatico.error).toBe(MENSAJE_IDENTIDAD_VIATICO_REQUERIDA);

    expect(
      validarEdicionViatico({
        viatico: {
          id: 'v-x',
          empresaId: 'emp-aia',
          creadoPorUsuarioId: '',
          creadoPorNombre: 'X',
          fechaIso: '2026-06-15',
          timestampAST: '2026-06-15T10:00:00-04:00',
          categoria: 'Dieta',
          comercio: 'Test',
          montoRD: 100,
          itbisRD: 0,
          metodo: 'Manual',
          estadoAprobacion: 'pendiente',
          repartos: [{ proyectoId: 'proy-1', montoRD: 100 }],
          version: 1,
          updatedAt: '2026-06-15T14:00:00.000Z',
          syncStatus: 'pending',
        },
        rol: 'tecnico',
        usuarioId: '',
      }).valido
    ).toBe(false);
  });

  it('rechaza decisión o redistribución si no se encuentra la membresía del creador en la empresa', () => {
    const membresiasIncompletas: MembresiaEmpresa[] = [
      { id: 'm1', empresaId: 'emp-aia', usuarioId: 'usr-coord', rol: 'coordinador', activo: true },
      { id: 'm-otra-emp', empresaId: 'emp-caribe', usuarioId: 'usr-eliminado', rol: 'admin', activo: true },
    ];

    const resDecisionCoord = validarDecisionViatico({
      estadoActual: 'pendiente',
      rol: 'coordinador',
      nuevoEstado: 'aprobado',
      usuarioId: 'usr-coord',
      creadoPorUsuarioId: 'usr-eliminado',
      empresaId: 'emp-aia',
      membresias: membresiasIncompletas,
    });
    expect(resDecisionCoord.valido).toBe(false);
    expect(resDecisionCoord.error).toBe(MENSAJE_MEMBRESIA_CREADOR_REQUERIDA);

    const resRedist = validarRedistribucionViatico({
      viatico: {
        estadoAprobacion: 'pendiente',
        creadoPorUsuarioId: 'usr-eliminado',
        empresaId: 'emp-aia',
      },
      rol: 'coordinador',
      usuarioId: 'usr-coord',
      empresaId: 'emp-aia',
      membresias: membresiasIncompletas,
    });
    expect(resRedist.valido).toBe(false);
    expect(resRedist.error).toBe(MENSAJE_MEMBRESIA_CREADOR_REQUERIDA);

    // Si el creador aparece como admin desactivado, tampoco se salta la regla de delegación
    const adminDesactivado = validarDecisionViatico({
      estadoActual: 'pendiente',
      rol: 'coordinador',
      nuevoEstado: 'aprobado',
      usuarioId: 'usr-coord',
      creadoPorUsuarioId: 'usr-admin',
      empresaId: 'emp-aia',
      membresias: [
        ...membresiasIncompletas,
        {
          id: 'm-adm-off',
          empresaId: 'emp-aia',
          usuarioId: 'usr-admin',
          rol: 'admin',
          aprobadorDelegadoId: 'usr-coord',
          activo: false,
        },
      ],
    });
    expect(adminDesactivado.valido).toBe(false);
  });

  it('el coordinador NO puede aprobar, rechazar ni redistribuir un viático que él mismo registró', async () => {
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    const propio = await repo.registrarViatico('emp-aia', {
      creadoPorUsuarioId: 'usr-coord',
      creadoPorNombre: 'Lic. Patricia Vargas',
      rutaId: 'ruta-1',
      fechaIso: '2026-06-15',
      timestampAST: '2026-06-15T10:00:00-04:00',
      categoria: 'Dieta',
      comercio: 'Restaurante Propio',
      montoRD: 1500,
      itbisRD: 0,
      metodo: 'Manual',
      repartos: [{ proyectoId: 'proy-1', montoRD: 1500 }],
      syncStatus: 'pending',
    });

    await expect(
      repo.decidirViatico({
        empresaId: 'emp-aia',
        viaticoId: propio.id,
        nuevoEstado: 'aprobado',
      })
    ).rejects.toThrowError(MENSAJE_VIATICO_PROPIO);

    await expect(
      repo.decidirViatico({
        empresaId: 'emp-aia',
        viaticoId: propio.id,
        nuevoEstado: 'rechazado',
        motivoRechazo: 'Intento propio',
      })
    ).rejects.toThrowError(MENSAJE_VIATICO_PROPIO);

    await expect(
      repo.actualizarRepartoViatico('emp-aia', propio.id, [
        { proyectoId: 'sin_asignar', montoRD: 1500 },
      ])
    ).rejects.toThrowError(MENSAJE_VIATICO_PROPIO);
  });

  it('un viático del admin NO puede aprobarlo él mismo, otro admin ni un coordinador no delegado; solo su coordinador delegado válido', async () => {
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    const delAdmin = await repo.registrarViatico('emp-aia', {
      creadoPorUsuarioId: 'usr-admin',
      creadoPorNombre: 'Ing. Roberto Domínguez',
      rutaId: 'ruta-1',
      fechaIso: '2026-06-15',
      timestampAST: '2026-06-15T10:00:00-04:00',
      categoria: 'Combustible',
      comercio: 'Estación Admin',
      montoRD: 2200,
      itbisRD: 335.59,
      metodo: 'Manual',
      repartos: [{ proyectoId: 'proy-1', montoRD: 2200 }],
      syncStatus: 'pending',
    });

    // El mismo admin no puede aprobarlo
    await expect(
      repo.decidirViatico({
        empresaId: 'emp-aia',
        viaticoId: delAdmin.id,
        nuevoEstado: 'aprobado',
      })
    ).rejects.toThrowError(MENSAJE_VIATICO_PROPIO);

    // Sin delegación explícita, el coordinador tampoco puede aprobar ni redistribuir el viático del admin
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    await expect(
      repo.decidirViatico({
        empresaId: 'emp-aia',
        viaticoId: delAdmin.id,
        nuevoEstado: 'aprobado',
        motivoDecision: 'Sin delegación previa',
      })
    ).rejects.toThrowError(/designar un coordinador delegado/i);

    await expect(
      repo.actualizarRepartoViatico('emp-aia', delAdmin.id, [
        { proyectoId: 'sin_asignar', montoRD: 2200 },
      ])
    ).rejects.toThrowError(/designar un coordinador delegado/i);

    // El admin designa a usr-coord como aprobador delegado
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    await repo.establecerDelegadoViaticos({
      empresaId: 'emp-aia',
      delegadoUsuarioId: 'usr-coord',
    });

    // Validación pura: otro admin u otro coordinador NO delegado siguen bloqueados aunque exista delegado
    const snapConDelegado = await repo.cargarSnapshotEmpresa('emp-aia');
    const membresiasConOtros: MembresiaEmpresa[] = [
      ...snapConDelegado.membresias,
      { id: 'mem-admin2', empresaId: 'emp-aia', usuarioId: 'usr-admin2', rol: 'admin', activo: true },
      { id: 'mem-coord2', empresaId: 'emp-aia', usuarioId: 'usr-coord2', rol: 'coordinador', activo: true },
    ];
    expect(
      validarDecisionViatico({
        estadoActual: 'pendiente',
        rol: 'admin',
        nuevoEstado: 'aprobado',
        usuarioId: 'usr-admin2',
        creadoPorUsuarioId: 'usr-admin',
        empresaId: 'emp-aia',
        membresias: membresiasConOtros,
      })
    ).toMatchObject({
      valido: false,
      error: expect.stringMatching(/coordinador delegado/i),
    });

    expect(
      validarDecisionViatico({
        estadoActual: 'pendiente',
        rol: 'coordinador',
        nuevoEstado: 'aprobado',
        usuarioId: 'usr-coord2',
        creadoPorUsuarioId: 'usr-admin',
        empresaId: 'emp-aia',
        membresias: membresiasConOtros,
      })
    ).toMatchObject({
      valido: false,
      error: expect.stringMatching(/coordinador delegado/i),
    });

    // El coordinador delegado válido SÍ puede redistribuir y aprobar el viático del admin
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    const redist = await repo.actualizarRepartoViatico('emp-aia', delAdmin.id, [
      { proyectoId: 'proy-1', montoRD: 1800 },
      { proyectoId: 'sin_asignar', montoRD: 400 },
    ]);
    expect(redist.repartos).toHaveLength(2);

    const aprobado = await repo.decidirViatico({
      empresaId: 'emp-aia',
      viaticoId: delAdmin.id,
      nuevoEstado: 'aprobado',
      motivoDecision: 'Verificado por coordinador delegado',
    });
    expect(aprobado.estadoAprobacion).toBe('aprobado');
    expect(aprobado.aprobadoPorUsuarioId).toBe('usr-coord');
  });

  it('el viático del técnico lo aprueba el coordinador normalmente', async () => {
    await repo.iniciarSesion('carlos@aiaservices.do', 'demo123');
    const delTec = await repo.registrarViatico('emp-aia', {
      creadoPorUsuarioId: 'usr-tec1',
      creadoPorNombre: 'Carlos Méndez',
      rutaId: 'ruta-1',
      fechaIso: '2026-06-15',
      timestampAST: '2026-06-15T10:00:00-04:00',
      categoria: 'Peaje',
      comercio: 'Peaje Circunvalación',
      montoRD: 300,
      itbisRD: 0,
      metodo: 'Manual',
      repartos: [{ proyectoId: 'proy-1', montoRD: 300 }],
      syncStatus: 'pending',
    });

    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    const aprobado = await repo.decidirViatico({
      empresaId: 'emp-aia',
      viaticoId: delTec.id,
      nuevoEstado: 'aprobado',
    });
    expect(aprobado.estadoAprobacion).toBe('aprobado');
  });

  it('el admin delega aprobación en un coordinador activo; el delegado no puede re-delegar; desactivarlo invalida su aprobación', async () => {
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    await repo.establecerDelegadoViaticos({
      empresaId: 'emp-aia',
      delegadoUsuarioId: 'usr-coord',
    });

    const delAdmin = await repo.registrarViatico('emp-aia', {
      creadoPorUsuarioId: 'usr-admin',
      creadoPorNombre: 'Ing. Roberto Domínguez',
      rutaId: 'ruta-1',
      fechaIso: '2026-06-15',
      timestampAST: '2026-06-15T12:00:00-04:00',
      categoria: 'Dieta',
      comercio: 'Comedor Sin Coord',
      montoRD: 800,
      itbisRD: 0,
      metodo: 'Manual',
      repartos: [{ proyectoId: 'proy-1', montoRD: 800 }],
      syncStatus: 'pending',
    });
    expect(delAdmin.estadoAprobacion).toBe('pendiente');

    // Validación pura: coordinador delegado no puede re-delegar
    const snap = await repo.cargarSnapshotEmpresa('emp-aia');
    const membAdmin = snap.membresias.find((m) => m.usuarioId === 'usr-admin')!;
    const membCoord = snap.membresias.find((m) => m.usuarioId === 'usr-coord')!;
    expect(membAdmin.aprobadorDelegadoId).toBe('usr-coord');

    const reDelegar = validarDelegacionAprobadorAdmin({
      rolEjecutor: 'coordinador',
      membresiaAdmin: membCoord,
      delegadoUsuarioId: 'usr-tec1',
      membresiasEmpresa: snap.membresias,
    });
    expect(reDelegar.valido).toBe(false);

    // Delegar en técnico está bloqueado
    await expect(
      repo.establecerDelegadoViaticos({
        empresaId: 'emp-aia',
        delegadoUsuarioId: 'usr-tec1',
      })
    ).rejects.toThrowError(/coordinador activo/i);

    // Si desactivamos el único coordinador activo, admin sigue pudiendo registrar viáticos pero la verificación avisa y bloquea decisión
    await repo.actualizarAccesoMembresia({
      empresaId: 'emp-aia',
      usuarioId: 'usr-coord',
      rol: 'coordinador',
      activo: false,
    });
    const snapSinCoord = await repo.cargarSnapshotEmpresa('emp-aia');
    const aviso = tieneCoordinadorODelegadoParaAdmin({
      empresaId: 'emp-aia',
      adminUsuarioId: 'usr-admin',
      membresias: snapSinCoord.membresias,
    });
    expect(aviso.tieneCoordinadorActivo).toBe(false);
    expect(aviso.delegadoValidoId).toBeUndefined();

    expect(
      validarDecisionViatico({
        estadoActual: 'pendiente',
        rol: 'coordinador',
        nuevoEstado: 'aprobado',
        usuarioId: 'usr-coord',
        creadoPorUsuarioId: 'usr-admin',
        empresaId: 'emp-aia',
        membresias: snapSinCoord.membresias,
      }).valido
    ).toBe(false);
  });
});
