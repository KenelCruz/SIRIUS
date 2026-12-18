import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import {
  calcularEstadoProyecto,
  calcularProgresoProyecto,
  detectarConflictosAsignacion,
  MENSAJE_SERVICIO_YA_INICIO,
  obtenerRutasAsignadasAUsuario,
  validarCancelacionServicio,
  validarTransicionServicio,
} from '../index';
import type { EstadoServicio } from '../../types/domain';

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

describe('Parte 1 — Cancelación de servicios, rutas y proyectos', () => {
  let repo: LocalRepositorioOperacion;
  let seq = 0;

  beforeEach(async () => {
    installMemoryLocalStorage();
    seq = 0;
    repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
  });

  async function crearProyectoConRutaYServicios(estados: EstadoServicio[]) {
    seq += 1;
    const baseDia = new Date('2026-06-15T12:00:00Z');
    baseDia.setUTCDate(baseDia.getUTCDate() + (seq - 1) * 5);
    const fechaIni = baseDia.toISOString().slice(0, 10);
    baseDia.setUTCDate(baseDia.getUTCDate() + 1);
    const fechaFin = baseDia.toISOString().slice(0, 10);

    const cli = await repo.crearCliente('emp-aia', {
      nombre: 'Cliente Cancelación SRL',
      rnc: '1-31-12345-6',
      contacto: 'Ana Pérez',
      telefono: '809-555-0101',
    });
    const proy = await repo.crearProyecto('emp-aia', {
      clienteId: cli.id,
      nombre: 'Proyecto Prueba Cancelación',
      codigoContrato: `CAN-${Date.now()}-${seq}`,
      presupuestoViaticosRD: 20000,
      valorContratoRD: 150000,
    });
    const puntoBase = {
      lat: 19.22,
      lon: -70.52,
      elev: 100,
      easting: 340000,
      northing: 2125000,
      zone: '19N',
    };
    const ruta = await repo.crearRuta('emp-aia', {
      proyectoId: proy.id,
      nombre: 'Ruta Norte Prueba',
      codigoParcela: `DC-CAN-${Date.now()}-${seq}`,
      ubicacion: 'La Vega',
      provincia: 'La Vega',
      fechaPrevista: fechaIni,
      kmzFileName: 'prueba.kmz',
      features: [
        {
          id: `feat-can-${seq}`,
          name: 'Parcela Cancelación',
          geometryType: 'Polygon',
          points: [
            puntoBase,
            { ...puntoBase, lat: 19.221, lon: -70.52 },
            { ...puntoBase, lat: 19.221, lon: -70.519 },
            puntoBase,
          ],
          areaM2: 12000,
          perimeterM: 450,
        },
      ],
      centroid: puntoBase,
      totalAreaM2: 12000,
      totalPerimeterM: 450,
    });
    const asig = await repo.guardarAsignacion('emp-aia', {
      rutaId: ruta.id,
      fechaInicio: fechaIni,
      fechaFin,
      cuadrillaId: 'cua-1',
      vehiculoIds: ['veh-1'],
      equipoIds: ['eq-1'],
    });

    const servicios = [];
    for (let i = 0; i < estados.length; i += 1) {
      const targetEstado = estados[i];
      const srv = await repo.crearServicio('emp-aia', {
        rutaId: ruta.id,
        tipoServicioId: 'deslinde',
        nombre: `Servicio ${i + 1}`,
        cotizacionRD: 50000,
        estado: 'cotizado',
      });
      if (targetEstado !== 'cotizado') {
        await repo.transicionarServicio({
          empresaId: 'emp-aia',
          servicioId: srv.id,
          nuevoEstado: 'aprobado',
        });
      }
      if (
        targetEstado === 'programado' ||
        targetEstado === 'en_campo' ||
        targetEstado === 'procesando' ||
        targetEstado === 'entregado' ||
        targetEstado === 'cobrado'
      ) {
        await repo.transicionarServicio({
          empresaId: 'emp-aia',
          servicioId: srv.id,
          nuevoEstado: 'programado',
        });
      }
      if (
        targetEstado === 'en_campo' ||
        targetEstado === 'procesando' ||
        targetEstado === 'entregado' ||
        targetEstado === 'cobrado'
      ) {
        await repo.transicionarServicio({
          empresaId: 'emp-aia',
          servicioId: srv.id,
          nuevoEstado: 'en_campo',
          payload: { fechaRealInicio: '2026-06-15' },
        });
      }
      if (
        targetEstado === 'procesando' ||
        targetEstado === 'entregado' ||
        targetEstado === 'cobrado'
      ) {
        await repo.agregarBitacora('emp-aia', {
          servicioId: srv.id,
          rutaId: ruta.id,
          autorUsuarioId: 'usr-coord',
          autorNombre: 'Coord',
          nota: 'Avance de campo completado.',
          fotos: [],
        });
        await repo.transicionarServicio({
          empresaId: 'emp-aia',
          servicioId: srv.id,
          nuevoEstado: 'procesando',
          payload: { fechaRealFin: '2026-06-15' },
        });
      }
      if (targetEstado === 'entregado' || targetEstado === 'cobrado') {
        await repo.transicionarServicio({
          empresaId: 'emp-aia',
          servicioId: srv.id,
          nuevoEstado: 'entregado',
        });
      }
      if (targetEstado === 'cobrado') {
        await repo.transicionarServicio({
          empresaId: 'emp-aia',
          servicioId: srv.id,
          nuevoEstado: 'cobrado',
          payload: { montoCobradoRD: 50000, fechaPago: '2026-06-16' },
        });
      }
      const snap = await repo.cargarSnapshotEmpresa('emp-aia');
      servicios.push(snap.servicios.find((s) => s.id === srv.id)!);
    }

    return { proy, ruta, asig, servicios };
  }

  it('permite cancelar servicios desde cotizado, aprobado y programado y es terminal', async () => {
    const estadosPermitidos: EstadoServicio[] = ['cotizado', 'aprobado', 'programado'];

    for (const est of estadosPermitidos) {
      const { servicios } = await crearProyectoConRutaYServicios([est]);
      const srv = servicios[0];
      const cancelado = await repo.cancelarServicio({
        empresaId: 'emp-aia',
        servicioId: srv.id,
        motivo: 'Cliente suspendió el alcance antes del inicio.',
      });
      expect(cancelado.estado).toBe('cancelado');
      expect(cancelado.motivoCancelacion).toBe('Cliente suspendió el alcance antes del inicio.');

      const checkReabrir = validarTransicionServicio({
        rol: 'admin',
        servicio: cancelado,
        nuevoEstado: 'aprobado',
        rutasAsignadasIds: new Set([cancelado.rutaId]),
      });
      expect(checkReabrir.valido).toBe(false);
    }
  });

  it('bloquea cancelar desde en_campo, procesando, entregado y cobrado con mensaje exacto', async () => {
    const bloqueados: EstadoServicio[] = ['en_campo', 'procesando', 'entregado', 'cobrado'];

    for (const est of bloqueados) {
      const { servicios } = await crearProyectoConRutaYServicios([est]);
      const srv = servicios[0];

      const validacionPura = validarCancelacionServicio({
        rol: 'admin',
        servicio: srv,
        motivo: 'Motivo de prueba válido',
        usuarioId: 'usr-admin',
        usuarioNombre: 'Admin',
      });
      expect(validacionPura.valido).toBe(false);
      expect(validacionPura.error).toBe(MENSAJE_SERVICIO_YA_INICIO);

      await expect(
        repo.cancelarServicio({
          empresaId: 'emp-aia',
          servicioId: srv.id,
          motivo: 'Motivo de prueba válido',
        })
      ).rejects.toThrowError('Este servicio ya inició. Ciérralo con su estado correspondiente.');
    }
  });

  it('exige motivo de al menos 5 caracteres para cancelar servicio, ruta o proyecto', async () => {
    const { proy, ruta, servicios } = await crearProyectoConRutaYServicios(['cotizado']);
    await expect(
      repo.cancelarServicio({
        empresaId: 'emp-aia',
        servicioId: servicios[0].id,
        motivo: 'abc',
      })
    ).rejects.toThrowError(/5 caracteres/);

    await expect(
      repo.cancelarRuta({
        empresaId: 'emp-aia',
        rutaId: ruta.id,
        motivo: '  12 ',
      })
    ).rejects.toThrowError(/5 caracteres/);

    await expect(
      repo.cancelarProyecto({
        empresaId: 'emp-aia',
        proyectoId: proy.id,
        motivo: 'no',
      })
    ).rejects.toThrowError(/5 caracteres/);
  });

  it('libera asignaciones al cancelar el último servicio activo y conserva asignación si quedan servicios activos', async () => {
    const { proy, ruta, asig, servicios } = await crearProyectoConRutaYServicios([
      'programado',
      'aprobado',
    ]);

    // Viático aprobado y viático pendiente en esta ruta
    const viaticoAprob = await repo.registrarViatico('emp-aia', {
      creadoPorUsuarioId: 'usr-tec1',
      creadoPorNombre: 'Carlos Méndez',
      rutaId: ruta.id,
      fechaIso: '2026-06-15',
      timestampAST: '2026-06-15T10:00:00-04:00',
      categoria: 'Dieta',
      comercio: 'Comedor Ruta',
      montoRD: 1200,
      itbisRD: 0,
      metodo: 'Manual',
      repartos: [{ proyectoId: proy.id, montoRD: 1200 }],
      syncStatus: 'pending',
    });
    await repo.decidirViatico({
      empresaId: 'emp-aia',
      viaticoId: viaticoAprob.id,
      nuevoEstado: 'aprobado',
    });

    const viaticoPend = await repo.registrarViatico('emp-aia', {
      creadoPorUsuarioId: 'usr-tec1',
      creadoPorNombre: 'Carlos Méndez',
      rutaId: ruta.id,
      fechaIso: '2026-06-15',
      timestampAST: '2026-06-15T11:00:00-04:00',
      categoria: 'Peaje',
      comercio: 'Peaje Duarte',
      montoRD: 200,
      itbisRD: 0,
      metodo: 'Manual',
      repartos: [{ proyectoId: proy.id, montoRD: 200 }],
      syncStatus: 'pending',
    });

    // Al cancelar solo el primero, la asignación sigue activa
    await repo.cancelarServicio({
      empresaId: 'emp-aia',
      servicioId: servicios[0].id,
      motivo: 'Primer servicio cancelado por ajuste',
    });
    let snap = await repo.cargarSnapshotEmpresa('emp-aia');
    expect(snap.asignaciones.find((a) => a.id === asig.id)?.estado).toBe('activa');

    // Al cancelar el último servicio activo, la asignación pasa a cancelada y libera recursos
    await repo.cancelarServicio({
      empresaId: 'emp-aia',
      servicioId: servicios[1].id,
      motivo: 'Segundo servicio también cancelado',
    });
    snap = await repo.cargarSnapshotEmpresa('emp-aia');
    expect(snap.asignaciones.find((a) => a.id === asig.id)?.estado).toBe('cancelada');

    // Los viáticos aprobados quedan intactos y los pendientes pasan a revisarPorCancelacion
    const vApPost = snap.viaticos.find((v) => v.id === viaticoAprob.id)!;
    const vPendPost = snap.viaticos.find((v) => v.id === viaticoPend.id)!;
    expect(vApPost.estadoAprobacion).toBe('aprobado');
    expect(vApPost.revisarPorCancelacion).toBeFalsy();
    expect(vPendPost.estadoAprobacion).toBe('pendiente');
    expect(vPendPost.revisarPorCancelacion).toBe(true);

    // No genera conflictos de recursos ni aparece en rutas asignadas del técnico
    const conflictos = detectarConflictosAsignacion({
      candidata: {
        id: 'cand-libre',
        rutaId: 'rut-1',
        fechaInicio: '2026-06-15',
        fechaFin: '2026-06-16',
        cuadrillaId: 'cua-1',
        vehiculoIds: ['veh-1'],
        equipoIds: ['eq-1'],
      },
      asignacionesExistentes: snap.asignaciones,
      rutas: snap.rutas,
      cuadrillas: snap.cuadrillas,
      personal: snap.personal,
      vehiculos: snap.vehiculos,
      equipos: snap.equipos,
    });
    expect(conflictos).toHaveLength(0);

    const rutasTec = obtenerRutasAsignadasAUsuario({
      usuarioId: 'usr-tec1',
      personalIdMembresia: 'per-1',
      personal: snap.personal,
      cuadrillas: snap.cuadrillas,
      asignaciones: snap.asignaciones,
    });
    expect(rutasTec.has(ruta.id)).toBe(false);
  });

  it('cancelar proyecto guarda estado cancelado explícito, bloquea nuevas asignaciones/viáticos y rechaza si hay servicios en campo', async () => {
    const { proy: proyCampo } = await crearProyectoConRutaYServicios(['en_campo']);
    await expect(
      repo.cancelarProyecto({
        empresaId: 'emp-aia',
        proyectoId: proyCampo.id,
        motivo: 'Intento cancelar con campo abierto',
      })
    ).rejects.toThrowError('Este servicio ya inició. Ciérralo con su estado correspondiente.');

    const { proy, ruta } = await crearProyectoConRutaYServicios(['cotizado']);
    const proyCancelado = await repo.cancelarProyecto({
      empresaId: 'emp-aia',
      proyectoId: proy.id,
      motivo: 'Contrato terminado de mutuo acuerdo',
    });
    expect(proyCancelado.estado).toBe('cancelado');
    expect(proyCancelado.progresoPct).toBe(0);

    const snap = await repo.cargarSnapshotEmpresa('emp-aia');
    const srvs = snap.servicios.filter((s) => s.rutaId === ruta.id);
    expect(calcularEstadoProyecto(srvs, proyCancelado.estado)).toBe('cancelado');
    expect(calcularProgresoProyecto(srvs, proyCancelado)).toBe(0);

    await expect(
      repo.guardarAsignacion('emp-aia', {
        rutaId: ruta.id,
        fechaInicio: '2026-06-20',
        fechaFin: '2026-06-21',
        cuadrillaId: 'cua-1',
        vehiculoIds: [],
        equipoIds: [],
      })
    ).rejects.toThrowError(/cancelad/);

    await expect(
      repo.registrarViatico('emp-aia', {
        creadoPorUsuarioId: 'usr-coord',
        creadoPorNombre: 'Coord',
        rutaId: ruta.id,
        fechaIso: '2026-06-20',
        timestampAST: '2026-06-20T09:00:00-04:00',
        categoria: 'Dieta',
        comercio: 'Comedor',
        montoRD: 500,
        itbisRD: 0,
        metodo: 'Manual',
        repartos: [{ proyectoId: proy.id, montoRD: 500 }],
        syncStatus: 'pending',
      })
    ).rejects.toThrowError(/cancelad/);
  });
});
