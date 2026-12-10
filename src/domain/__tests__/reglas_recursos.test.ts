import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import {
  obtenerFechaHoyAST,
  sumarDiasIso,
  validarBajaCuadrillaConAsignaciones,
  validarBajaPersonalConAsignaciones,
  validarCambioEstadoEquipoConAsignaciones,
  validarCambioEstadoVehiculoConAsignaciones,
} from '../index';
import type { Asignacion, Cuadrilla, EquipoGNSS, Ruta, Vehiculo } from '../../types/domain';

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

describe('Reglas de recursos: bloqueo de baja/mantenimiento con asignaciones vigentes o futuras', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('1. Validadores puros bloquean baja de personal/cuadrilla y mantenimiento de vehículo/GNSS con asignaciones futuras activas', () => {
    const rutas: Ruta[] = [
      {
        id: 'r-fut',
        empresaId: 'emp-aia',
        proyectoId: 'p-fut',
        nombre: 'Parcela Futura',
        codigoParcela: 'P-FUT',
        provincia: 'Santiago',
        ubicacion: 'Santiago',
        kmzFileName: 'fut.kmz',
        features: [],
        centroid: { lat: 19.45, lon: -70.69, elev: 0, easting: 0, northing: 0, zone: '19N' },
        totalAreaM2: 10000,
        totalPerimeterM: 400,
        fechaPrevista: '2027-03-10',
        estado: 'activa',
        version: 1,
        updatedAt: '2026-12-01T10:00:00Z',
        syncStatus: 'synced',
      },
    ];
    const cuadrillas: Cuadrilla[] = [
      {
        id: 'cua-1',
        empresaId: 'emp-aia',
        nombre: 'Brigada Alpha',
        jefeId: 'per-jefe',
        miembroIds: ['per-jefe', 'per-aux'],
        activa: true,
      },
    ];
    const vehiculo: Vehiculo = {
      id: 'veh-1',
      empresaId: 'emp-aia',
      etiqueta: 'Toyota Hilux 01',
      placa: 'L400001',
      tipoCombustible: 'Gasoil',
      kmPorGal: 30,
      precioGalonRD: 290,
      mantenimientoPorKmRD: 5,
      estado: 'disponible',
    };
    const equipo: EquipoGNSS = {
      id: 'eq-1',
      empresaId: 'emp-aia',
      nombre: 'Trimble R12i',
      serial: 'TRM-900',
      estado: 'disponible',
    };
    const asignacionFutura: Asignacion = {
      id: 'asig-fut',
      empresaId: 'emp-aia',
      rutaId: 'r-fut',
      fechaInicio: '2027-03-10',
      fechaFin: '2027-03-12',
      cuadrillaId: 'cua-1',
      vehiculoIds: ['veh-1'],
      equipoIds: ['eq-1'],
      estado: 'activa',
      version: 1,
      updatedAt: '2026-12-01T10:00:00Z',
      syncStatus: 'synced',
    };
    const asignacionPasada: Asignacion = {
      ...asignacionFutura,
      id: 'asig-pas',
      fechaInicio: '2026-01-05',
      fechaFin: '2026-01-06',
    };

    const hoyIso = '2026-12-03';

    // Con asignación futura activa debe bloquear los 4 casos
    expect(
      validarBajaPersonalConAsignaciones({
        personalId: 'per-aux',
        personalNombre: 'Agrim. Juan',
        nuevoActivo: false,
        cuadrillas,
        asignaciones: [asignacionFutura, asignacionPasada],
        rutas,
        hoyIso,
      }).valido
    ).toBe(false);

    expect(
      validarCambioEstadoVehiculoConAsignaciones({
        vehiculo,
        nuevoEstado: 'en_mantenimiento',
        asignaciones: [asignacionFutura],
        rutas,
        hoyIso,
      }).valido
    ).toBe(false);

    expect(
      validarCambioEstadoEquipoConAsignaciones({
        equipo,
        nuevoEstado: 'fuera_servicio',
        asignaciones: [asignacionFutura],
        rutas,
        hoyIso,
      }).valido
    ).toBe(false);

    expect(
      validarBajaCuadrillaConAsignaciones({
        cuadrilla: cuadrillas[0],
        nuevoActivo: false,
        asignaciones: [asignacionFutura],
        rutas,
        hoyIso,
      }).valido
    ).toBe(false);

    // Con asignación cancelada o únicamente pasada debe permitir
    const cancelada: Asignacion = { ...asignacionFutura, estado: 'cancelada' };
    expect(
      validarBajaPersonalConAsignaciones({
        personalId: 'per-aux',
        personalNombre: 'Agrim. Juan',
        nuevoActivo: false,
        cuadrillas,
        asignaciones: [asignacionPasada, cancelada],
        rutas,
        hoyIso,
      }).valido
    ).toBe(true);
    expect(
      validarCambioEstadoVehiculoConAsignaciones({
        vehiculo,
        nuevoEstado: 'en_mantenimiento',
        asignaciones: [asignacionPasada, cancelada],
        rutas,
        hoyIso,
      }).valido
    ).toBe(true);
  });

  it('2. LocalRepositorioOperacion bloquea baja de personal/cuadrilla y mantenimiento de vehículo/GNSS asignados y permite al liberar la asignación', async () => {
    const repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    const snap = await repo.cargarSnapshotEmpresa('emp-aia');

    const persona = await repo.guardarPersonal('emp-aia', {
      nombre: 'Ing. Prueba Recurso',
      cargo: 'tecnico',
      activo: true,
    });
    const vehiculo = await repo.guardarVehiculo('emp-aia', {
      etiqueta: 'Camioneta Test Hilux SR',
      placa: 'L998877',
      tipoCombustible: 'Gasoil',
      kmPorGal: 32,
      precioGalonRD: 290,
      mantenimientoPorKmRD: 4.5,
      estado: 'disponible',
    });
    const equipo = await repo.guardarEquipo('emp-aia', {
      nombre: 'GNSS Test Stonex S900',
      serial: 'SN-TEST-01',
      estado: 'disponible',
    });
    const cuadrilla = await repo.guardarCuadrilla('emp-aia', {
      nombre: 'Brigada Test Recurso',
      jefeId: persona.id,
      miembroIds: [persona.id],
      activa: true,
    });

    const ruta = snap.rutas.find((r) => r.estado !== 'cancelada')!;
    const hoyAst = obtenerFechaHoyAST();
    const inicioFuturo = sumarDiasIso(hoyAst, 2);
    const finFuturo = sumarDiasIso(hoyAst, 4);

    const asignacion = await repo.guardarAsignacion('emp-aia', {
      rutaId: ruta.id,
      fechaInicio: inicioFuturo,
      fechaFin: finFuturo,
      cuadrillaId: cuadrilla.id,
      vehiculoIds: [vehiculo.id],
      equipoIds: [equipo.id],
    });

    // Intentar dar de baja al personal debe fallar
    await expect(
      repo.guardarPersonal('emp-aia', { ...persona, activo: false })
    ).rejects.toThrow(/asignación\(es\) vigente\(s\) o futura\(s\)/);

    // Intentar enviar vehículo a mantenimiento debe fallar
    await expect(
      repo.guardarVehiculo('emp-aia', { ...vehiculo, estado: 'en_mantenimiento' })
    ).rejects.toThrow(/en mantenimiento/);

    // Intentar enviar GNSS a mantenimiento debe fallar
    await expect(
      repo.guardarEquipo('emp-aia', { ...equipo, estado: 'en_mantenimiento' })
    ).rejects.toThrow(/en mantenimiento/);

    // Intentar desactivar cuadrilla debe fallar
    await expect(
      repo.guardarCuadrilla('emp-aia', { ...cuadrilla, activa: false })
    ).rejects.toThrow(/asignación\(es\) vigente\(s\) o futura\(s\)/);

    // Al liberar/eliminar la asignación, todas las operaciones quedan permitidas
    await repo.eliminarAsignacion('emp-aia', asignacion.id);

    const vehMant = await repo.guardarVehiculo('emp-aia', {
      ...vehiculo,
      estado: 'en_mantenimiento',
    });
    expect(vehMant.estado).toBe('en_mantenimiento');

    const eqMant = await repo.guardarEquipo('emp-aia', {
      ...equipo,
      estado: 'en_mantenimiento',
    });
    expect(eqMant.estado).toBe('en_mantenimiento');

    const cuadBaja = await repo.guardarCuadrilla('emp-aia', { ...cuadrilla, activa: false });
    expect(cuadBaja.activa).toBe(false);

    const perBaja = await repo.guardarPersonal('emp-aia', { ...persona, activo: false });
    expect(perBaja.activo).toBe(false);
  });
});
