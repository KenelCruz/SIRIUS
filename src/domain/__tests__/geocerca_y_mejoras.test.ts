import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import {
  localResolutorEnlace,
  registrarRespuestaClienteEnDatabase,
  resolverEnlaceEnDatabase,
  type DatabaseConSnapshots,
} from '../../data/ResolutorEnlace';
import {
  agregarAnalisisAHistorialSatelital,
  calcularTendenciaNdvi,
  estaPuntoEnPoligonoWgs84,
  evaluarGeocercaParcela,
  generarGeoJsonParcelas,
  generarKmlParcelas,
  MAX_HISTORIAL_SATELITAL,
  proyectarVistaCliente,
  validarRespuestaClientePortal,
  validarTransicionServicio,
} from '../index';
import type {
  AnalisisSatelitalParcela,
  Asignacion,
  BitacoraEntrada,
  Ruta,
  Servicio,
} from '../../types/domain';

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

const RUTA_GEOCERCA: Pick<Ruta, 'centroid' | 'features'> = {
  centroid: {
    lat: 18.485,
    lon: -69.935,
    easting: 401200,
    northing: 2044200,
    elev: 25,
    zone: '19Q',
  },
  features: [
    {
      id: 'poly-test-1',
      name: 'Parcela Demostración',
      geometryType: 'Polygon',
      points: [
        { lat: 18.48, lon: -69.94, easting: 0, northing: 0, elev: 25, zone: '19Q' },
        { lat: 18.48, lon: -69.93, easting: 0, northing: 0, elev: 25, zone: '19Q' },
        { lat: 18.49, lon: -69.93, easting: 0, northing: 0, elev: 25, zone: '19Q' },
        { lat: 18.49, lon: -69.94, easting: 0, northing: 0, elev: 25, zone: '19Q' },
      ],
      areaM2: 1170000,
      perimeterM: 4340,
    },
  ],
};

function makeNdvi(
  parcelaId: string,
  fechaImagen: string,
  ndviPromedio: number,
  fechaCalculoIso = `${fechaImagen}T14:00:00Z`
): AnalisisSatelitalParcela {
  return {
    parcelaId,
    parcelaCodigo: 'PARC-001',
    parcelaNombre: 'Finca Demo',
    fechaInicio: '2026-10-01',
    fechaFin: fechaImagen,
    fechaImagen,
    fechaCalculoIso,
    ndviPromedio,
    ndviMinimo: Number(Math.max(-0.2, ndviPromedio - 0.18).toFixed(3)),
    ndviMaximo: Number(Math.min(0.95, ndviPromedio + 0.19).toFixed(3)),
    porcentajeNubes: 4.5,
    clasificacion:
      ndviPromedio < 0.2
        ? 'suelo_desnudo'
        : ndviPromedio <= 0.5
        ? 'vegetacion_escasa'
        : 'vegetacion_densa',
    etiquetaClasificacion:
      ndviPromedio < 0.2
        ? 'Suelo desnudo'
        : ndviPromedio <= 0.5
        ? 'Vegetación escasa'
        : 'Vegetación densa',
    configVersion: 1,
  };
}

describe('Mejora 2 — Geocerca de parcela y Check-in/Check-out GPS en campo', () => {
  let repo: LocalRepositorioOperacion;

  beforeEach(async () => {
    installMemoryLocalStorage();
    repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('carlos@aiaservices.do', 'demo123');
  });

  it('estaPuntoEnPoligonoWgs84 y evaluarGeocercaParcela clasifican dentro, lindero, cerca y fuera de rango', () => {
    const ring = RUTA_GEOCERCA.features[0].points;
    expect(estaPuntoEnPoligonoWgs84(18.485, -69.935, ring)).toBe(true);
    expect(estaPuntoEnPoligonoWgs84(18.51, -69.935, ring)).toBe(false);

    const dentro = evaluarGeocercaParcela({
      lat: 18.485,
      lon: -69.935,
      precisionM: 6,
      ruta: RUTA_GEOCERCA,
      capturadoEnIso: '2026-12-10T12:00:00Z',
    });
    expect(dentro.dentroPoligono).toBe(true);
    expect(dentro.distanciaBordeM).toBe(0);
    expect(dentro.estadoGeocerca).toBe('en_parcela');
    expect(dentro.utm.easting).toBeGreaterThan(300000);
    expect(dentro.utm.northing).toBeGreaterThan(2000000);

    // ~80 m al norte del borde (lat 18.49072) => en tolerancia <= 150 m
    const lindero = evaluarGeocercaParcela({
      lat: 18.49072,
      lon: -69.935,
      ruta: RUTA_GEOCERCA,
      capturadoEnIso: '2026-12-10T12:00:00Z',
    });
    expect(lindero.dentroPoligono).toBe(false);
    expect(lindero.distanciaBordeM).toBeLessThanOrEqual(150);
    expect(lindero.estadoGeocerca).toBe('en_parcela');

    // ~500 m al norte del borde => cerca_parcela (<= 1000 m)
    const cerca = evaluarGeocercaParcela({
      lat: 18.4945,
      lon: -69.935,
      ruta: RUTA_GEOCERCA,
      capturadoEnIso: '2026-12-10T12:00:00Z',
    });
    expect(cerca.estadoGeocerca).toBe('cerca_parcela');
    expect(cerca.distanciaBordeM).toBeGreaterThan(150);
    expect(cerca.distanciaBordeM).toBeLessThanOrEqual(1000);

    // ~3 km al norte => fuera_rango
    const fuera = evaluarGeocercaParcela({
      lat: 18.52,
      lon: -69.935,
      ruta: RUTA_GEOCERCA,
      capturadoEnIso: '2026-12-10T12:00:00Z',
    });
    expect(fuera.estadoGeocerca).toBe('fuera_rango');
    expect(fuera.distanciaBordeM).toBeGreaterThan(1000);
  });

  it('validarTransicionServicio persiste checkInCampo en en_campo y checkOutCampo en procesando', () => {
    const evalIn = evaluarGeocercaParcela({
      lat: 18.485,
      lon: -69.935,
      ruta: RUTA_GEOCERCA,
      capturadoEnIso: '2026-12-10T13:00:00Z',
    });
    const evalOut = evaluarGeocercaParcela({
      lat: 18.4945,
      lon: -69.935,
      ruta: RUTA_GEOCERCA,
      capturadoEnIso: '2026-12-10T17:30:00Z',
    });

    const srvBase: Servicio = {
      id: 'srv-geo-1',
      empresaId: 'emp-aia',
      rutaId: 'ruta-1',
      tipoServicioId: 'deslinde',
      nombre: 'Deslinde Geocerca',
      cotizacionRD: 50000,
      estado: 'programado',
      version: 1,
      updatedAt: '2026-12-10T10:00:00Z',
      syncStatus: 'synced',
    };
    const asigs: Asignacion[] = [
      {
        id: 'asig-geo-1',
        empresaId: 'emp-aia',
        rutaId: 'ruta-1',
        fechaInicio: '2026-12-09',
        fechaFin: '2026-12-12',
        cuadrillaId: 'cua-1',
        vehiculoIds: ['veh-1'],
        equipoIds: ['eq-1'],
        version: 1,
        updatedAt: '2026-12-09T09:00:00Z',
        syncStatus: 'synced',
      },
    ];

    const resInicio = validarTransicionServicio({
      rol: 'tecnico',
      servicio: srvBase,
      nuevoEstado: 'en_campo',
      rutasAsignadasIds: new Set(['ruta-1']),
      asignaciones: asigs,
      cuadrillasUsuarioIds: new Set(['cua-1']),
      payload: {
        fechaRealInicio: '2026-12-10',
        checkInCampo: evalIn.registro,
      },
      ahoraIso: '2026-12-10T13:00:00Z',
    });
    expect(resInicio.valido).toBe(true);
    expect(resInicio.servicioActualizado?.checkInCampo?.estadoGeocerca).toBe('en_parcela');

    const bitacoras: BitacoraEntrada[] = [
      {
        id: 'bit-geo-1',
        empresaId: 'emp-aia',
        servicioId: srvBase.id,
        rutaId: 'ruta-1',
        autorUsuarioId: 'usr-tec1',
        autorNombre: 'Ing. Carlos Méndez',
        fechaAST: '10/12/2026 15:00:00 AST',
        nota: 'Hitos replanteados.',
        fotos: [],
        gpsUbicacion: evalIn.registro,
        syncStatus: 'synced',
      },
    ];

    const resCierre = validarTransicionServicio({
      rol: 'tecnico',
      servicio: resInicio.servicioActualizado!,
      nuevoEstado: 'procesando',
      rutasAsignadasIds: new Set(['ruta-1']),
      bitacoras,
      payload: {
        fechaRealFin: '2026-12-10',
        checkOutCampo: evalOut.registro,
      },
      ahoraIso: '2026-12-10T17:30:00Z',
    });
    expect(resCierre.valido).toBe(true);
    expect(resCierre.servicioActualizado?.checkOutCampo?.estadoGeocerca).toBe('cerca_parcela');
  });

  it('LocalRepositorioOperacion registra GPS y geocerca en transicionarServicio y agregarBitacora', async () => {
    const snapInicial = await repo.cargarSnapshotEmpresa('emp-aia');
    const srv2 = snapInicial.servicios.find((s) => s.id === 'srv-2')!;
    const evalRuta = evaluarGeocercaParcela({
      lat: 18.613,
      lon: -68.423,
      precisionM: 8,
      ruta: snapInicial.rutas.find((r) => r.id === srv2.rutaId),
      capturadoEnIso: '2026-12-10T14:00:00Z',
    });

    const iniciado = await repo.transicionarServicio({
      empresaId: 'emp-aia',
      servicioId: 'srv-2',
      nuevoEstado: 'en_campo',
      payload: {
        checkInCampo: evalRuta.registro,
      },
    });
    expect(iniciado.checkInCampo?.easting).toBe(evalRuta.utm.easting);

    const bit = await repo.agregarBitacora('emp-aia', {
      servicioId: 'srv-2',
      rutaId: 'ruta-1',
      autorUsuarioId: 'usr-tec1',
      autorNombre: 'Ing. Carlos Méndez',
      nota: 'Lectura de vértices en lindero norte con GPS verificado.',
      fotos: [],
      gpsUbicacion: evalRuta.registro,
    });
    expect(bit.gpsUbicacion?.estadoGeocerca).toBe(evalRuta.estadoGeocerca);

    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    const snapAdmin = await repo.cargarSnapshotEmpresa('emp-aia');
    const historialText = JSON.stringify(snapAdmin.historial.slice(0, 5));
    expect(historialText).toContain('GPS');
  });
});

describe('Mejora 3 — Historial multitemporal de NDVI y tendencia', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('agregarAnalisisAHistorialSatelital ordena cronológicamente, evita duplicados exactos y respeta el límite de 36 lecturas', () => {
    const l2 = makeNdvi('ruta-1', '2026-11-15', 0.41);
    const l1 = makeNdvi('ruta-1', '2026-10-15', 0.32);
    const l2Actualizado = makeNdvi('ruta-1', '2026-11-15', 0.44, '2026-11-15T18:00:00Z');

    let serie = agregarAnalisisAHistorialSatelital(undefined, l2, l1);
    expect(serie.map((s) => s.fechaImagen)).toEqual(['2026-10-15', '2026-11-15']);

    // Misma parcela + fechaImagen + rango reemplaza sin duplicar
    serie = agregarAnalisisAHistorialSatelital(serie, l2Actualizado);
    expect(serie).toHaveLength(2);
    expect(serie[1].ndviPromedio).toBe(0.44);

    // Probar tope MAX_HISTORIAL_SATELITAL
    let acumulado: AnalisisSatelitalParcela[] = [];
    for (let i = 1; i <= MAX_HISTORIAL_SATELITAL + 4; i += 1) {
      const mes = String(((i - 1) % 12) + 1).padStart(2, '0');
      const dia = String(Math.floor((i - 1) / 12) + 10).padStart(2, '0');
      acumulado = agregarAnalisisAHistorialSatelital(
        acumulado,
        makeNdvi('ruta-1', `2025-${mes}-${dia}`, 0.4 + i * 0.005)
      );
    }
    expect(acumulado).toHaveLength(MAX_HISTORIAL_SATELITAL);
  });

  it('calcularTendenciaNdvi clasifica mejora, estable, descenso, única y sin_datos', () => {
    expect(calcularTendenciaNdvi([]).tendencia).toBe('sin_datos');

    const unica = calcularTendenciaNdvi([makeNdvi('ruta-1', '2026-10-15', 0.35)]);
    expect(unica.tendencia).toBe('unica');
    expect(unica.deltaNdvi).toBeNull();

    const mejora = calcularTendenciaNdvi([
      makeNdvi('ruta-1', '2026-10-15', 0.35),
      makeNdvi('ruta-1', '2026-11-15', 0.48),
    ]);
    expect(mejora.tendencia).toBe('mejora');
    expect(mejora.deltaNdvi).toBeCloseTo(0.13, 3);

    const estable = calcularTendenciaNdvi([
      makeNdvi('ruta-1', '2026-10-15', 0.51),
      makeNdvi('ruta-1', '2026-11-15', 0.525),
    ]);
    expect(estable.tendencia).toBe('estable');

    const descenso = calcularTendenciaNdvi([
      makeNdvi('ruta-1', '2026-10-15', 0.62),
      makeNdvi('ruta-1', '2026-11-15', 0.51),
    ]);
    expect(descenso.tendencia).toBe('descenso');
    expect(descenso.deltaNdvi).toBeCloseTo(-0.11, 3);
  });

  it('LocalRepositorioOperacion acumula historialSatelital al guardar múltiples análisis', async () => {
    const repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');

    const first = await repo.guardarAnalisisSatelitalProyecto({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      analisis: makeNdvi('ruta-1', '2026-10-20', 0.38),
    });
    expect(first.historialSatelital).toHaveLength(1);

    const second = await repo.guardarAnalisisSatelitalProyecto({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      analisis: makeNdvi('ruta-1', '2026-11-22', 0.56),
    });
    expect(second.historialSatelital).toHaveLength(2);
    expect(second.analisisSatelital?.ndviPromedio).toBe(0.56);
    expect(second.historialSatelital?.map((h) => h.fechaImagen)).toEqual([
      '2026-10-20',
      '2026-11-22',
    ]);
  });
});

describe('Mejora 4 — Portal interactivo para el cliente (/compartido/:token)', () => {
  let repo: LocalRepositorioOperacion;

  beforeEach(async () => {
    installMemoryLocalStorage();
    repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
  });

  it('proyectarVistaCliente expone parcelasMapa, ndviResumen y respuestaCliente sin filtrar ninguna clave interna prohibida', async () => {
    await repo.guardarAnalisisSatelitalProyecto({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      analisis: makeNdvi('ruta-1', '2026-10-20', 0.41),
    });
    await repo.guardarAnalisisSatelitalProyecto({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      analisis: makeNdvi('ruta-1', '2026-11-25', 0.63),
    });

    const enlaceCot = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'cotizacion',
    });
    const enlaceAv = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'avance',
    });
    await repo.cerrarSesion();

    const resCot = await localResolutorEnlace.resolverEnlace(enlaceCot.token);
    expect(resCot.ok).toBe(true);
    if (resCot.ok) {
      expect(resCot.datos.parcelasMapa?.length).toBeGreaterThan(0);
      expect(resCot.datos.ndviResumen?.actual.ndviPromedio).toBe(0.63);
      expect(resCot.datos.ndviResumen?.lecturasNdvi).toHaveLength(2);
      expect(resCot.datos.ndviResumen?.deltaNdvi).toBeCloseTo(0.22, 2);

      const keys = collectAllKeysDeep(resCot.datos);
      for (const forbidden of FORBIDDEN_INTERNAL_KEYS_ALWAYS) {
        expect(keys.has(forbidden)).toBe(false);
      }

      const geoJson = JSON.parse(
        generarGeoJsonParcelas(resCot.datos.parcelasMapa!, resCot.datos.proyecto.codigoContrato)
      );
      expect(geoJson.type).toBe('FeatureCollection');
      expect(geoJson.features.length).toBeGreaterThan(0);

      const kml = generarKmlParcelas(
        resCot.datos.parcelasMapa!,
        resCot.datos.proyecto.codigoContrato
      );
      expect(kml).toContain('<kml xmlns="http://www.opengis.net/kml/2.2">');
      expect(kml).toContain('<Polygon>');
    }

    const resAv = await localResolutorEnlace.resolverEnlace(enlaceAv.token);
    expect(resAv.ok).toBe(true);
    if (resAv.ok) {
      const keysAv = collectAllKeysDeep(resAv.datos);
      for (const forbidden of [
        ...FORBIDDEN_INTERNAL_KEYS_ALWAYS,
        'cotizacionRD',
        'valorTotalRD',
        'condicionesPago',
      ]) {
        expect(keysAv.has(forbidden)).toBe(false);
      }
    }
  });

  it('validarRespuestaClientePortal exige firma para aprobar y comentario para observaciones', () => {
    const sinNombre = validarRespuestaClientePortal({
      alcance: 'cotizacion',
      decision: 'aprobado',
      nombreFirmante: 'A',
      firmaDataUrl: 'data:image/png;base64,abc',
    });
    expect(sinNombre.valido).toBe(false);

    const sinFirma = validarRespuestaClientePortal({
      alcance: 'cotizacion',
      decision: 'aprobado',
      nombreFirmante: 'Ing. Roberto Castillo',
    });
    expect(sinFirma.valido).toBe(false);

    const obsCorta = validarRespuestaClientePortal({
      alcance: 'avance',
      decision: 'observaciones',
      nombreFirmante: 'Ing. Roberto Castillo',
      comentario: 'Ok',
    });
    expect(obsCorta.valido).toBe(false);

    const aprobadoOk = validarRespuestaClientePortal({
      alcance: 'cotizacion',
      decision: 'aprobado',
      nombreFirmante: 'Ing. Roberto Castillo',
      cargoORelacion: 'Director de Proyecto',
      firmaDataUrl: 'data:image/png;base64,ZmFrZVNpZw==',
      ahoraIso: '2026-12-10T15:00:00Z',
    });
    expect(aprobadoOk.valido).toBe(true);
    expect(aprobadoOk.respuesta?.tipo).toBe('aprobacion_cotizacion');
  });

  it('registrarRespuestaCliente persiste firma del cliente en enlace y proyecto sin exponer token en auditoría', async () => {
    const enlaceCot = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'cotizacion',
    });
    const enlaceAv = await repo.crearEnlaceCompartido({
      empresaId: 'emp-aia',
      proyectoId: 'proy-1',
      alcance: 'avance',
    });
    await repo.cerrarSesion();

    const resAprob = await localResolutorEnlace.registrarRespuestaCliente(enlaceCot.token, {
      decision: 'aprobado',
      nombreFirmante: 'Lic. Mariana Peguero',
      cargoORelacion: 'Gerente Legal',
      comentario: 'Cotización aprobada para iniciar replanteo.',
      firmaDataUrl: 'data:image/png;base64,ZmFrZVNpZw==',
    });
    expect(resAprob.ok).toBe(true);
    if (resAprob.ok) {
      expect(resAprob.respuesta.tipo).toBe('aprobacion_cotizacion');
      expect(resAprob.datos.respuestaCliente?.nombreFirmante).toBe('Lic. Mariana Peguero');
    }

    const resActa = await localResolutorEnlace.registrarRespuestaCliente(enlaceAv.token, {
      decision: 'aprobado',
      nombreFirmante: 'Ing. Ernesto Mejía',
      cargoORelacion: 'Supervisor de Obra',
      firmaDataUrl: 'data:image/png;base64,ZmFrZUFjdGE=',
    });
    expect(resActa.ok).toBe(true);
    if (resActa.ok) {
      expect(resActa.respuesta.tipo).toBe('acta_entrega');
    }

    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');
    const snap = await repo.cargarSnapshotEmpresa('emp-aia');
    const proy1 = snap.proyectos.find((p) => p.id === 'proy-1');
    expect(proy1?.aprobacionClienteCotizacion?.nombreFirmante).toBe('Lic. Mariana Peguero');
    expect(proy1?.conformidadClienteEntrega?.nombreFirmante).toBe('Ing. Ernesto Mejía');

    const enlaceGuardado = snap.enlacesCompartidos?.find((e) => e.id === enlaceCot.id);
    expect(enlaceGuardado?.respuestaCliente?.decision).toBe('aprobado');

    const historialConcat = JSON.stringify(snap.historial);
    expect(historialConcat).not.toContain(enlaceCot.token);
    expect(historialConcat).not.toContain(enlaceAv.token);
    expect(historialConcat).toContain('Cotización aprobada por cliente');

    // Verificar resolución directa pura sobre base de datos
    const dbMock: DatabaseConSnapshots = {
      snapshotsPorEmpresa: { 'emp-aia': snap },
    };
    const rObs = registrarRespuestaClienteEnDatabase(
      dbMock,
      enlaceAv.token,
      {
        decision: 'observaciones',
        nombreFirmante: 'Ing. Ernesto Mejía',
        comentario: 'Favor revisar coordenada del vértice 4.',
      },
      '2026-12-10T16:00:00Z'
    );
    expect(rObs.modificado).toBe(true);
    expect(rObs.resultado.ok).toBe(true);

    const rResol = resolverEnlaceEnDatabase(dbMock, enlaceAv.token, '2026-12-10T16:05:00Z');
    expect(rResol.resultado.ok).toBe(true);
    if (rResol.resultado.ok) {
      expect(rResol.resultado.datos.respuestaCliente?.decision).toBe('observaciones');
    }
    const vistaNull = proyectarVistaCliente(snap, 'proyecto-inexistente', 'avance');
    expect(vistaNull).toBeNull();
  });
});
