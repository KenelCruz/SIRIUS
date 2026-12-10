import { beforeEach, describe, expect, it } from 'vitest';
import { FotoCampoLocalStore, MemoryFotoStorageAdapter } from '../../data/FotoCampoIndexedDb';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import { FotoCampoSyncManager } from '../../services/FotoCampoSyncManager';
import type { FotoCampoColaRegistro, FotoCampoMetadata } from '../../types/domain';
import {
  LIMITE_ALMACENAMIENTO_FOTOS_BYTES,
  MAX_DIM_FOTO_CAMPO_PX,
  MAX_FOTOS_POR_ENTRADA_BITACORA,
  MAX_REINTENTOS_SUBIDA_FOTO,
  calcularBackoffReintentoMs,
  calcularDimensionesObjetivo,
  construirDetalleAuditoriaFoto,
  evaluarAntiguedadDatos,
  evaluarCuotaAlmacenamientoFotos,
  mapEntidadAModuloAuditoria,
  puedeReintentarSubidaFoto,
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

function makeMeta(overrides: Partial<FotoCampoMetadata> = {}): FotoCampoMetadata {
  return {
    id: overrides.id ?? 'foto-1',
    empresaId: overrides.empresaId ?? 'emp-aia',
    servicioId: overrides.servicioId ?? 'srv-1',
    rutaId: overrides.rutaId ?? 'ruta-1',
    proyectoId: overrides.proyectoId ?? 'proy-1',
    proyectoNombre: overrides.proyectoNombre ?? 'Deslinde Norte',
    codigoContrato: overrides.codigoContrato ?? 'PRY-001',
    predioNombre: overrides.predioNombre ?? 'Parcela 14-A',
    codigoParcela: overrides.codigoParcela ?? 'P-14A',
    usuarioId: overrides.usuarioId ?? 'usr-tec',
    usuarioNombre: overrides.usuarioNombre ?? 'Ing. Carlos Méndez',
    capturadaEnIso: overrides.capturadaEnIso ?? '2026-11-30T14:00:00.000Z',
    fechaAST: overrides.fechaAST ?? '30/11/2026 10:00 AM',
    gps: overrides.gps ?? {
      lat: 18.4861,
      lon: -69.9312,
      easting: 401700,
      northing: 2044100,
      zone: '19N',
      precisionM: 4,
      fuente: 'gps_dispositivo',
    },
    anchoPx: overrides.anchoPx ?? 1600,
    altoPx: overrides.altoPx ?? 1200,
    tamanoOriginalBytes: overrides.tamanoOriginalBytes ?? 4_200_000,
    tamanoComprimidoBytes: overrides.tamanoComprimidoBytes ?? 420_000,
    mimeType: overrides.mimeType ?? 'image/jpeg',
  };
}

function makeRegistro(
  id: string,
  bytesAlmacenados: number,
  estadoSubida: FotoCampoColaRegistro['estadoSubida'] = 'pendiente',
  creadoEnIso = '2026-11-30T14:00:00.000Z'
): FotoCampoColaRegistro {
  return {
    id,
    empresaId: 'emp-aia',
    meta: makeMeta({ id, tamanoComprimidoBytes: bytesAlmacenados, capturadaEnIso: creadoEnIso }),
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    previewDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    bytesAlmacenados,
    estadoSubida,
    intentos: 0,
    creadoEnIso,
    actualizadoEnIso: creadoEnIso,
  };
}

describe('Optimización, metadatos, cuota local y subida en segundo plano de fotos de campo', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('redimensiona proporcionalmente respetando el lado máximo objetivo de 1600 px', () => {
    expect(MAX_DIM_FOTO_CAMPO_PX).toBe(1600);
    expect(calcularDimensionesObjetivo(4000, 3000)).toEqual({ ancho: 1600, alto: 1200 });
    expect(calcularDimensionesObjetivo(3000, 4000)).toEqual({ ancho: 1200, alto: 1600 });
    expect(calcularDimensionesObjetivo(1280, 960)).toEqual({ ancho: 1280, alto: 960 });
  });

  it('define límite de almacenamiento local por dispositivo (50 MB), advierte al 80% y solo purga fotos ya subidas', async () => {
    expect(LIMITE_ALMACENAMIENTO_FOTOS_BYTES).toBe(50 * 1024 * 1024);

    const warn = evaluarCuotaAlmacenamientoFotos(8_500, 0, 10_000);
    expect(warn.enAdvertencia).toBe(true);
    expect(warn.superaLimite).toBe(false);
    expect(warn.mensajeAdvertencia).toBeTruthy();

    const store = new FotoCampoLocalStore({
      adapter: new MemoryFotoStorageAdapter(),
      limiteBytes: 1000,
    });

    await store.guardarFoto(makeRegistro('subida-1', 450, 'subida', '2026-11-30T10:00:00.000Z'));
    await store.guardarFoto(makeRegistro('pendiente-1', 450, 'pendiente', '2026-11-30T11:00:00.000Z'));

    // Al guardar una nueva foto de 450 B (total 1350 > 1000), debe purgar 'subida-1' y conservar 'pendiente-1'
    const { purgablesEliminadas } = await store.guardarFoto(
      makeRegistro('pendiente-2', 450, 'pendiente', '2026-11-30T12:00:00.000Z')
    );
    expect(purgablesEliminadas).toBe(1);
    expect(await store.obtenerFoto('subida-1')).toBeUndefined();
    expect(await store.obtenerFoto('pendiente-1')).toBeDefined();
    expect(await store.obtenerFoto('pendiente-2')).toBeDefined();

    // Con 900 B pendientes y sin fotos subidas, no debe permitir rebasar 1000 B ni borrar pendientes
    await expect(
      store.guardarFoto(makeRegistro('pendiente-3', 200, 'pendiente', '2026-11-30T13:00:00.000Z'))
    ).rejects.toThrow(/Límite local de almacenamiento/);
    expect(await store.obtenerFoto('pendiente-1')).toBeDefined();
    expect(await store.obtenerFoto('pendiente-2')).toBeDefined();
  });

  it('sube fotos en segundo plano al recuperar conexión y maneja reintentos con backoff exponencial', async () => {
    expect(calcularBackoffReintentoMs(1)).toBe(2000);
    expect(calcularBackoffReintentoMs(2)).toBe(4000);
    expect(calcularBackoffReintentoMs(3)).toBe(8000);
    expect(
      puedeReintentarSubidaFoto(
        { estadoSubida: 'error', intentos: MAX_REINTENTOS_SUBIDA_FOTO },
        '2026-11-30T15:00:00.000Z'
      )
    ).toBe(false);

    const store = new FotoCampoLocalStore({ adapter: new MemoryFotoStorageAdapter() });
    let debeFallar = true;
    let uploads = 0;

    const manager = new FotoCampoSyncManager({
      store,
      transport: async ({ registro }) => {
        if (debeFallar) {
          throw new Error('Tiempo de espera agotado');
        }
        uploads += 1;
        return {
          urlRemota: `/api/field-photos/${registro.empresaId}/${registro.id}`,
          uploadedAt: '2026-11-30T14:05:00.000Z',
        };
      },
    });

    // Inicia offline: guarda en cola sin intentar subir todavía
    manager.configurarContexto({
      empresaId: 'emp-aia',
      sessionToken: 'tok-test',
      isOnline: false,
    });
    await manager.encolarFoto(makeRegistro('foto-q1', 350_000, 'pendiente'));

    let estado = await manager.obtenerEstado('emp-aia');
    expect(estado.resumen.pendientes).toBe(1);
    expect(uploads).toBe(0);

    // Pasa a online pero el servidor falla: queda en estado error con intentos = 1
    manager.configurarContexto({
      empresaId: 'emp-aia',
      sessionToken: 'tok-test',
      isOnline: true,
    });
    await manager.procesarCola();

    estado = await manager.obtenerEstado('emp-aia');
    expect(estado.resumen.conError).toBe(1);
    expect(estado.registros[0].intentos).toBe(1);
    expect(estado.registros[0].proximoReintentoEnIso).toBeTruthy();

    // Reintento manual cuando regresa la estabilidad del servidor
    debeFallar = false;
    await manager.procesarCola({ forzarReintentoInmediato: true });

    estado = await manager.obtenerEstado('emp-aia');
    expect(uploads).toBe(1);
    expect(estado.resumen.subidas).toBe(1);
    expect(estado.resumen.conError).toBe(0);
    expect(estado.registros[0].urlRemota).toBe('/api/field-photos/emp-aia/foto-q1');

    // Purga manual libera solo copias ya respaldadas
    const purga = await manager.purgarSubidas('emp-aia');
    expect(purga.eliminadas).toBe(1);
    expect(purga.bytesLiberados).toBe(350_000);
  });

  it('registra metadatos completos (GPS, fecha, usuario, proyecto, predio) en auditoría obligatoria al guardar bitácora', async () => {
    const repo = new LocalRepositorioOperacion();
    const sesion = await repo.iniciarSesion('carlos@aiaservices.do', 'demo123');
    const mem = sesion.membresias.find((m) => m.empresaId === sesion.empresaActivaId);

    const proy = await repo.cargarSnapshotParaRol({
      empresaId: sesion.empresaActivaId,
      rol: sesion.rolActivo,
      usuarioId: sesion.usuario.id,
      personalIdMembresia: mem?.personalId,
    });
    expect(proy.rol).toBe('tecnico');
    const servicio = proy.snapshot.servicios[0];
    const ruta = proy.snapshot.rutas.find((r) => r.id === servicio.rutaId)!;
    const proyecto = proy.snapshot.proyectos.find((p) => p.id === ruta.proyectoId)!;

    const meta = makeMeta({
      id: 'foto-audit-1',
      empresaId: sesion.empresaActivaId,
      servicioId: servicio.id,
      rutaId: ruta.id,
      proyectoId: proyecto.id,
      proyectoNombre: proyecto.nombre,
      codigoContrato: proyecto.codigoContrato,
      predioNombre: ruta.nombre,
      codigoParcela: ruta.codigoParcela,
      usuarioId: sesion.usuario.id,
      usuarioNombre: sesion.usuario.nombre,
    });

    const detalleEsperado = construirDetalleAuditoriaFoto(meta);
    expect(detalleEsperado).toContain(proyecto.nombre);
    expect(detalleEsperado).toContain(ruta.nombre);
    expect(detalleEsperado).toContain(sesion.usuario.nombre);
    expect(detalleEsperado).toContain('18.48610, -69.93120');
    expect(mapEntidadAModuloAuditoria('foto_campo')).toBe('servicios');

    await repo.agregarBitacora(sesion.empresaActivaId, {
      servicioId: servicio.id,
      rutaId: ruta.id,
      autorUsuarioId: sesion.usuario.id,
      autorNombre: sesion.usuario.nombre,
      nota: 'Monumentación de vértice V-2 verificada en campo.',
      fotos: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
      fotosMeta: [meta],
    });

    const sesionAdmin = await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    const adminProy = await repo.cargarSnapshotParaRol({
      empresaId: sesion.empresaActivaId,
      rol: 'admin',
      usuarioId: sesionAdmin.usuario.id,
    });
    expect(adminProy.rol).toBe('admin');
    if (adminProy.rol !== 'tecnico') {
      const eventoFoto = adminProy.snapshot.historial.find(
        (h) => h.entidadTipo === 'foto_campo' && h.entidadId === 'foto-audit-1'
      );
      expect(eventoFoto).toBeDefined();
      expect(eventoFoto!.usuarioNombre).toBe(sesion.usuario.nombre);
      expect(eventoFoto!.detalle).toContain(proyecto.nombre);
      expect(eventoFoto!.detalle).toContain(ruta.codigoParcela);
      expect(eventoFoto!.detalle).toContain('18.48610, -69.93120');
      expect(eventoFoto!.valorNuevo).toContain(proyecto.nombre);
      expect(eventoFoto!.valorNuevo).toContain(ruta.nombre);
    }
  });

  it('valida límite máximo de fotos por entrada de bitácora y evalúa antigüedad de los datos locales', () => {
    expect(MAX_FOTOS_POR_ENTRADA_BITACORA).toBe(6);

    const sinSync = evaluarAntiguedadDatos(undefined);
    expect(sinSync.estado).toBe('sin_sincronizar');
    expect(sinSync.requiereAviso).toBe(true);
    expect(sinSync.mensajeAviso).toBeTruthy();

    const ahora = Date.parse('2026-12-03T14:00:00.000Z');

    const reciente = evaluarAntiguedadDatos('2026-12-03T13:50:00.000Z', ahora);
    expect(reciente.estado).toBe('reciente');
    expect(reciente.requiereAviso).toBe(false);
    expect(reciente.mensajeAviso).toBeNull();

    const desactualizado = evaluarAntiguedadDatos('2026-12-03T12:00:00.000Z', ahora);
    expect(desactualizado.estado).toBe('desactualizado');
    expect(desactualizado.requiereAviso).toBe(true);
    expect(desactualizado.etiquetaAntiguedad).toBe('Hace 2 h');

    const critico = evaluarAntiguedadDatos('2026-12-01T14:00:00.000Z', ahora);
    expect(critico.estado).toBe('critico');
    expect(critico.requiereAviso).toBe(true);
    expect(critico.etiquetaAntiguedad).toBe('Hace 2 días');
  });
});

