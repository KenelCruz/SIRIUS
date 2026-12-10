import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import {
  FERIADOS_RD_BASE,
  calcularEjecutadoProyectoDesdeFuentes,
  contarDiasCampoSinFeriados,
  crearConfiguracionInicialEmpresa,
  crearFeriadosInicialesRD,
  diasEnRangoInclusivo,
  esFeriadoNacional,
  obtenerAgendaSemanalTecnico,
  obtenerDiasOperativosRango,
  obtenerFeriadoEnFecha,
  validarFeriadoOperativo,
} from '../index';
import type { Asignacion, Cuadrilla, Personal, Ruta, SnapshotTecnico, Vehiculo } from '../../types/domain';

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

describe('Calendario operativo y feriados nacionales RD', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('1. Incluye feriados oficiales RD (2026-2027) y distingue días hábiles vs feriados', () => {
    const feriados = crearFeriadosInicialesRD();
    expect(feriados.length).toBeGreaterThanOrEqual(FERIADOS_RD_BASE.length);

    expect(esFeriadoNacional('2026-02-27', feriados)).toBe(true);
    expect(obtenerFeriadoEnFecha('2026-02-27', feriados)?.nombre).toContain('Independencia');
    expect(esFeriadoNacional('2026-04-03', feriados)).toBe(true); // Viernes Santo
    expect(esFeriadoNacional('2026-02-26', feriados)).toBe(false);

    // Rango 2026-02-26..2026-02-28 cruza el 27 de febrero (Independencia): solo 2 días operativos
    expect(obtenerDiasOperativosRango('2026-02-26', '2026-02-28', feriados)).toEqual([
      '2026-02-26',
      '2026-02-28',
    ]);
    expect(contarDiasCampoSinFeriados('2026-02-26', '2026-02-28', feriados)).toBe(2);

    // Si un feriado se desactiva, vuelve a contarse como día de campo
    const conFeriadoDesactivado = feriados.map((f) =>
      f.fechaIso === '2026-02-27' ? { ...f, activo: false } : f
    );
    expect(contarDiasCampoSinFeriados('2026-02-26', '2026-02-28', conFeriadoDesactivado)).toBe(3);

    // Validación de feriado duplicado / inválido
    expect(
      validarFeriadoOperativo(
        { fechaIso: '2026-02-27', nombre: 'Duplicado', tipo: 'inamovible', activo: true },
        feriados
      ).valido
    ).toBe(false);
    expect(
      validarFeriadoOperativo(
        { fechaIso: '2026-10-15', nombre: 'Parada operativa', tipo: 'variable', activo: true },
        feriados
      ).valido
    ).toBe(true);
  });

  it('2. Excluye feriados RD activos del cálculo de días de campo y costos diarios en presupuesto', () => {
    const config = crearConfiguracionInicialEmpresa('emp-aia');

    // Sin feriados: 3 días (2026-02-26, 27, 28). Con feriados iniciales RD: 2 días (excluye 2026-02-27).
    expect(diasEnRangoInclusivo('2026-02-26', '2026-02-28')).toBe(3);
    expect(diasEnRangoInclusivo('2026-02-26', '2026-02-28', config.feriados)).toBe(2);

    const ruta: Ruta = {
      id: 'ruta-fer-1',
      empresaId: 'emp-aia',
      proyectoId: 'proy-fer-1',
      nombre: 'Parcela Feriado',
      codigoParcela: 'P-FER',
      provincia: 'La Vega',
      ubicacion: 'La Vega',
      kmzFileName: 'fer.kmz',
      features: [],
      centroid: { lat: 19.22, lon: -70.52, elev: 0, easting: 0, northing: 0, zone: '19N' },
      totalAreaM2: 10000,
      totalPerimeterM: 400,
      fechaPrevista: '2026-02-26',
      estado: 'activa',
      version: 1,
      updatedAt: '2026-02-20T10:00:00Z',
      syncStatus: 'synced',
    };
    const personal: Personal[] = [
      { id: 'per-1', empresaId: 'emp-aia', nombre: 'Tec 1', cargo: 'tecnico', activo: true },
    ];
    const cuadrillas: Cuadrilla[] = [
      { id: 'cua-1', empresaId: 'emp-aia', nombre: 'Brigada A', jefeId: 'per-1', miembroIds: ['per-1'], activa: true },
    ];
    const asignaciones: Asignacion[] = [
      {
        id: 'asig-fer-1',
        empresaId: 'emp-aia',
        rutaId: 'ruta-fer-1',
        fechaInicio: '2026-02-26',
        fechaFin: '2026-02-28',
        cuadrillaId: 'cua-1',
        vehiculoIds: [],
        equipoIds: ['eq-1'],
        estado: 'activa',
        version: 1,
        updatedAt: '2026-02-20T10:00:00Z',
        syncStatus: 'synced',
      },
    ];
    const vehiculos: Vehiculo[] = [];

    const ejecutadoConFeriado = calcularEjecutadoProyectoDesdeFuentes({
      proyectoId: 'proy-fer-1',
      rutas: [ruta],
      asignaciones,
      cuadrillas,
      personal,
      vehiculos,
      viaticos: [],
      rentas: [],
      configuracion: config,
    });
    expect(ejecutadoConFeriado.diasCampoAsignados).toBe(2);

    const ejecutadoSinFeriado = calcularEjecutadoProyectoDesdeFuentes({
      proyectoId: 'proy-fer-1',
      rutas: [ruta],
      asignaciones,
      cuadrillas,
      personal,
      vehiculos,
      viaticos: [],
      rentas: [],
      configuracion: { ...config, feriados: [] },
    });
    expect(ejecutadoSinFeriado.diasCampoAsignados).toBe(3);
    expect(ejecutadoConFeriado.porCategoria.personal).toBeLessThan(
      ejecutadoSinFeriado.porCategoria.personal
    );
    expect(ejecutadoConFeriado.porCategoria.equipos_gnss).toBeLessThan(
      ejecutadoSinFeriado.porCategoria.equipos_gnss
    );
  });

  it('3. Excluye feriados RD de la agenda semanal del técnico y persiste cambios desde repositorio con auditoría', async () => {
    const repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');

    const configInicial = crearConfiguracionInicialEmpresa('emp-aia');
    const feriadosActualizados = [
      ...(configInicial.feriados ?? []),
      {
        fechaIso: '2026-11-20',
        nombre: 'Feriado operativo de prueba',
        tipo: 'variable' as const,
        activo: true,
      },
    ];

    const configGuardada = await repo.guardarFeriadosOperativos({
      empresaId: 'emp-aia',
      feriados: feriadosActualizados,
      detalle: 'Inclusión de feriado de prueba 2026-11-20',
    });
    expect(esFeriadoNacional('2026-11-20', configGuardada.feriados)).toBe(true);

    // Verifica trazabilidad en historial de auditoría
    const snapAdmin = await repo.cargarSnapshotEmpresa('emp-aia');
    const eventoFeriado = snapAdmin.historial.find(
      (h) => h.entidadTipo === 'empresa' && h.entidadId === 'calendario_feriados'
    );
    expect(eventoFeriado).toBeDefined();
    expect(eventoFeriado!.usuarioId).toBeTruthy();
    expect(eventoFeriado!.usuarioNombre).toBeTruthy();
    expect(eventoFeriado!.fechaAST).toBeTruthy();
    expect(eventoFeriado!.valorAnterior).toBeTruthy();
    expect(eventoFeriado!.valorNuevo).toBeTruthy();

    // Coordinador no puede modificar feriados
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    await expect(
      repo.guardarFeriadosOperativos({
        empresaId: 'emp-aia',
        feriados: feriadosActualizados,
      })
    ).rejects.toThrow(/Administrador/);

    // Agenda semanal del técnico omite el día feriado aunque su rango lo cruce
    const snapshotTecnicoMock: SnapshotTecnico = {
      empresa: {
        id: 'emp-aia',
        nombre: 'AIA',
        rnc: '1',
        direccionBase: 'Base',
        baseLat: 18.48,
        baseLon: -69.93,
        zonaHoraria: 'America/Santo_Domingo',
        moneda: 'RD$',
      },
      personal: [],
      cargos: [],
      vehiculos: [],
      equipos: [],
      cuadrillas: [],
      clientes: [],
      proyectos: [],
      rutas: [
        {
          id: 'ruta-t',
          empresaId: 'emp-aia',
          proyectoId: 'proy-t',
          nombre: 'Predio Semana',
          codigoParcela: 'P-SEM',
          provincia: 'Santiago',
          ubicacion: 'Santiago',
          kmzFileName: 'sem.kmz',
          features: [],
          centroid: { lat: 19.45, lon: -70.69, elev: 0, easting: 0, northing: 0, zone: '19N' },
          totalAreaM2: 5000,
          totalPerimeterM: 300,
          fechaPrevista: '2026-02-26',
          estado: 'activa',
          version: 1,
          updatedAt: '2026-02-20T10:00:00Z',
          syncStatus: 'synced',
        },
      ],
      servicios: [],
      bitacoras: [],
      asignaciones: [
        {
          id: 'asig-t',
          empresaId: 'emp-aia',
          rutaId: 'ruta-t',
          fechaInicio: '2026-02-26',
          fechaFin: '2026-02-28',
          cuadrillaId: 'cua-1',
          vehiculoIds: [],
          equipoIds: [],
          estado: 'activa',
          version: 1,
          updatedAt: '2026-02-20T10:00:00Z',
          syncStatus: 'synced',
        },
      ],
      viaticos: [],
      misiones: [],
      reglasCapturaViaticos: {
        version: 1,
        vigenciaDesde: '2026-01-01',
        gpsRuta: { tarifaPorKmRD: 50, minimoKm: 5, conceptoDistancia: 'ida_vuelta' },
        presetsRapidos: [],
        categoriasViatico: ['Combustible'],
      },
      feriados: crearFeriadosInicialesRD(),
    };

    const semana = obtenerAgendaSemanalTecnico(snapshotTecnicoMock, '2026-02-23');
    const dia26 = semana.find((d) => d.fechaIso === '2026-02-26');
    const dia27 = semana.find((d) => d.fechaIso === '2026-02-27');
    const dia28 = semana.find((d) => d.fechaIso === '2026-02-28');

    expect(dia26?.items).toHaveLength(1);
    expect(dia27?.feriado?.nombre).toContain('Independencia');
    expect(dia27?.items).toHaveLength(0);
    expect(dia28?.items).toHaveLength(1);
  });
});
