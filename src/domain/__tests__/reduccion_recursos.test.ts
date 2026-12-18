import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import { detectarConflictosAsignacion } from '../index';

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

describe('Parte 2 — Reducción de recursos y cuadrillas temporales', () => {
  let repo: LocalRepositorioOperacion;
  let seq = 0;

  beforeEach(async () => {
    installMemoryLocalStorage();
    seq = 0;
    repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
  });

  async function prepararAsignacionBase(tipoCuadrilla: 'fija' | 'temporal' = 'temporal') {
    seq += 1;
    const base = new Date('2026-07-10T12:00:00Z');
    base.setUTCDate(base.getUTCDate() + (seq - 1) * 10);
    const fechaIni = base.toISOString().slice(0, 10);
    base.setUTCDate(base.getUTCDate() + 5);
    const fechaFin = base.toISOString().slice(0, 10);

    const cli = await repo.crearCliente('emp-aia', {
      nombre: 'Constructora Norte SRL',
      rnc: '1-30-77788-9',
      contacto: 'Ing. Ruiz',
      telefono: '809-555-0202',
    });
    const proy = await repo.crearProyecto('emp-aia', {
      clienteId: cli.id,
      nombre: 'Parcela Reducción',
      codigoContrato: `RED-${Date.now()}-${seq}`,
      presupuestoViaticosRD: 15000,
      valorContratoRD: 120000,
    });
    const puntoBase = {
      lat: 19.45,
      lon: -70.7,
      elev: 150,
      easting: 321000,
      northing: 2151000,
      zone: '19N',
    };
    const ruta = await repo.crearRuta('emp-aia', {
      proyectoId: proy.id,
      nombre: 'Frente Oeste',
      codigoParcela: `DC-RED-${Date.now()}-${seq}`,
      ubicacion: 'Santiago',
      provincia: 'Santiago',
      fechaPrevista: fechaIni,
      kmzFileName: 'oeste.kmz',
      features: [
        {
          id: `feat-red-${seq}`,
          name: 'Parcela Reducción',
          geometryType: 'Polygon',
          points: [
            puntoBase,
            { ...puntoBase, lat: 19.451, lon: -70.7 },
            { ...puntoBase, lat: 19.451, lon: -70.699 },
            puntoBase,
          ],
          areaM2: 8000,
          perimeterM: 360,
        },
      ],
      centroid: puntoBase,
      totalAreaM2: 8000,
      totalPerimeterM: 360,
    });
    const srv = await repo.crearServicio('emp-aia', {
      rutaId: ruta.id,
      tipoServicioId: 'deslinde',
      nombre: 'Deslinde Oeste',
      cotizacionRD: 60000,
      estado: 'programado',
    });
    const cuadrilla = await repo.guardarCuadrilla('emp-aia', {
      nombre: tipoCuadrilla === 'temporal' ? 'Brigada Temporal Sur' : 'Brigada Fija Prueba',
      jefeId: 'per-1',
      miembroIds: ['per-1', 'per-2'],
      activa: true,
      tipo: tipoCuadrilla,
      ...(tipoCuadrilla === 'temporal'
        ? { rutaId: ruta.id, fechaInicio: fechaIni, fechaFin }
        : {}),
    });
    const asig = await repo.guardarAsignacion('emp-aia', {
      rutaId: ruta.id,
      fechaInicio: fechaIni,
      fechaFin,
      cuadrillaId: cuadrilla.id,
      vehiculoIds: ['veh-1'],
      equipoIds: ['eq-1'],
    });
    const viaticoAprob = await repo.registrarViatico('emp-aia', {
      creadoPorUsuarioId: 'usr-tec1',
      creadoPorNombre: 'Carlos Méndez',
      rutaId: ruta.id,
      fechaIso: '2026-07-10',
      timestampAST: '2026-07-10T09:00:00-04:00',
      categoria: 'Combustible',
      comercio: 'Estación Texaco',
      montoRD: 2500,
      itbisRD: 381.36,
      metodo: 'Manual',
      repartos: [{ proyectoId: proy.id, montoRD: 2500 }],
      syncStatus: 'pending',
    });
    await repo.decidirViatico({
      empresaId: 'emp-aia',
      viaticoId: viaticoAprob.id,
      nuevoEstado: 'aprobado',
    });

    return { proy, ruta, srv, cuadrilla, asig, viaticoAprob };
  }

  it('permite quitar vehículo o equipo con motivo y conserva servicios activos y viáticos aprobados', async () => {
    const { asig, srv, viaticoAprob } = await prepararAsignacionBase('fija');

    await expect(
      repo.reducirAsignacion({
        empresaId: 'emp-aia',
        asignacionId: asig.id,
        removerVehiculoIds: ['veh-1'],
        motivo: 'abc',
      })
    ).rejects.toThrowError(/5 caracteres/);

    const actualizada = await repo.reducirAsignacion({
      empresaId: 'emp-aia',
      asignacionId: asig.id,
      removerVehiculoIds: ['veh-1'],
      motivo: 'Vehículo enviado a mantenimiento preventivo.',
    });

    expect(actualizada.vehiculoIds).toEqual([]);
    expect(actualizada.equipoIds).toEqual(['eq-1']);
    expect(actualizada.estado).toBe('activa');

    const snap = await repo.cargarSnapshotEmpresa('emp-aia');
    expect(snap.servicios.find((s) => s.id === srv.id)?.estado).toBe('programado');
    expect(snap.viaticos.find((v) => v.id === viaticoAprob.id)?.estadoAprobacion).toBe('aprobado');
    expect(snap.historial.some((h) => h.entidadId === asig.id && h.accion.includes('Reducción'))).toBe(true);
  });

  it('da de baja cuadrilla temporal al quitarla conservando historial, pero NO desactiva cuadrilla fija', async () => {
    const temp = await prepararAsignacionBase('temporal');
    await repo.reducirAsignacion({
      empresaId: 'emp-aia',
      asignacionId: temp.asig.id,
      removerCuadrilla: true,
      motivo: 'Cierre de brigada temporal por ajuste de alcance.',
    });
    let snap = await repo.cargarSnapshotEmpresa('emp-aia');
    const cuadTemp = snap.cuadrillas.find((c) => c.id === temp.cuadrilla.id)!;
    expect(cuadTemp.activa).toBe(false);

    const fija = await prepararAsignacionBase('fija');
    await repo.reducirAsignacion({
      empresaId: 'emp-aia',
      asignacionId: fija.asig.id,
      removerCuadrilla: true,
      motivo: 'Liberando brigada fija temporalmente.',
    });
    snap = await repo.cargarSnapshotEmpresa('emp-aia');
    const cuadFija = snap.cuadrillas.find((c) => c.id === fija.cuadrilla.id)!;
    expect(cuadFija.activa).toBe(true);
  });

  it('si se quitan todos los recursos la asignación pasa a cancelada y libera conflictos', async () => {
    const { asig } = await prepararAsignacionBase('temporal');
    const res = await repo.reducirAsignacion({
      empresaId: 'emp-aia',
      asignacionId: asig.id,
      removerCuadrilla: true,
      removerVehiculoIds: ['veh-1'],
      removerEquipoIds: ['eq-1'],
      motivo: 'Retiro total de recursos de la asignación.',
    });
    expect(res.estado).toBe('cancelada');

    const snap = await repo.cargarSnapshotEmpresa('emp-aia');
    const conflictos = detectarConflictosAsignacion({
      candidata: {
        id: 'otra-asig',
        rutaId: 'rut-1',
        fechaInicio: '2026-07-10',
        fechaFin: '2026-07-15',
        cuadrillaId: res.cuadrillaId || 'cua-1',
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
  });

  it('permite acortar fechaFin válida, bloquea fechaFin < fechaInicio y bloquea fechaFin pasada si hay servicio en_campo', async () => {
    const { asig, srv } = await prepararAsignacionBase('fija');

    await expect(
      repo.reducirAsignacion({
        empresaId: 'emp-aia',
        asignacionId: asig.id,
        nuevaFechaFin: '2026-07-09',
        motivo: 'Fecha fin inválida antes de inicio.',
      })
    ).rejects.toThrowError(/fecha de inicio/i);

    const acortada = await repo.reducirAsignacion({
      empresaId: 'emp-aia',
      asignacionId: asig.id,
      nuevaFechaFin: '2026-07-13',
      motivo: 'Rendimiento adelantó cierre a julio 13.',
    });
    expect(acortada.fechaFin).toBe('2026-07-13');

    // Ahora ponemos el servicio en_campo con una asignación que abarca una fecha pasada respecto a hoy
    await repo.transicionarServicio({
      empresaId: 'emp-aia',
      servicioId: srv.id,
      nuevoEstado: 'en_campo',
      payload: { fechaRealInicio: '2026-01-10' },
    });
    const asigPasada = await repo.guardarAsignacion('emp-aia', {
      rutaId: asig.rutaId,
      fechaInicio: '2020-01-01',
      fechaFin: '2099-12-31',
      cuadrillaId: 'cua-1',
      vehiculoIds: ['veh-2'],
      equipoIds: ['eq-2'],
      overrideConflicto: {
        motivo: 'Prueba de campo en curso',
        usuarioId: 'usr-coord',
        usuarioNombre: 'Coord',
        fecha: '2026-01-01',
      },
    });
    await expect(
      repo.reducirAsignacion({
        empresaId: 'emp-aia',
        asignacionId: asigPasada.id,
        nuevaFechaFin: '2020-01-05',
        motivo: 'Intento acortar por debajo de fecha pasada con servicio en campo.',
      })
    ).rejects.toThrowError(/en campo/i);
  });
});
