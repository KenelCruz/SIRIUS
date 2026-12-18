import { describe, expect, it } from 'vitest';
import type { EstadoEmpresaSnapshot, Mision, ParadaCartaRuta } from '../../types/domain';
import { latLonToUtm19N } from '../../utils/geodesy';
import {
  actualizarPosicionCartaRuta,
  agregarComentarioCartaRuta,
  aprobarMisionCartaRuta,
  calcularCombustibleCartaRuta,
  clampMargenCombustiblePct,
  finalizarRutaCartaMision,
  iniciarRutaCartaMision,
  negarMisionCartaRuta,
  proyectarSnapshotParaRol,
  registrarLlegadaParadaCartaRuta,
  reordenarParadasCartaRuta,
} from '../index';

function buildParadasDemo(): ParadaCartaRuta[] {
  return [
    {
      id: 'par-1',
      orden: 1,
      tipo: 'origen',
      nombre: 'Base AIA Santo Domingo',
      direccion: 'Av. 27 de Febrero #340',
      lat: 18.4861,
      lon: -69.9312,
      motivo: 'Salida e inspección de vehículo',
      estado: 'pendiente',
    },
    {
      id: 'par-2',
      orden: 2,
      tipo: 'combustible',
      nombre: 'Estación Texaco Las Américas',
      direccion: 'Autopista Las Américas Km 18',
      lat: 18.4652,
      lon: -69.7285,
      motivo: 'Abastecimiento de combustible',
      estado: 'pendiente',
    },
    {
      id: 'par-3',
      orden: 3,
      tipo: 'parcela',
      nombre: 'Parcela Macorís',
      direccion: 'San Pedro de Macorís',
      lat: 18.46,
      lon: -69.3,
      motivo: 'Levantamiento topográfico',
      rutaId: 'ruta-1',
      estado: 'pendiente',
    },
  ];
}

function buildMisionPendiente(): Mision {
  return {
    id: 'mis-test-1',
    empresaId: 'emp-aia',
    codigoCarta: 'CR-2026-009',
    nombre: 'Misión Corredor Este',
    zona: 'Este',
    provincia: 'San Pedro de Macorís',
    fechaInicio: '2026-11-18',
    fechaFin: '2026-11-19',
    rutaIds: ['ruta-1'],
    estadoAprobacion: 'pendiente_aprobacion',
    estadoRuta: 'por_iniciar',
    choferPersonalId: 'per-4',
    choferUsuarioId: 'usr-chofer',
    choferNombre: 'Mateo Jiménez',
    choferTelefono: '809-555-0144',
    vehiculoId: 'veh-1',
    vehiculoEtiqueta: 'Hilux 4x4',
    vehiculoPlaca: 'L402819',
    origen: {
      nombre: 'Base AIA Santo Domingo',
      direccion: 'Av. 27 de Febrero #340',
      lat: 18.4861,
      lon: -69.9312,
    },
    paradas: buildParadasDemo(),
    distanciaTotalKm: 96,
    duracionEstimadaMin: 85,
    margenCombustiblePct: 15,
    version: 1,
    updatedAt: '2026-11-18T08:00:00Z',
    syncStatus: 'synced',
  };
}

function buildSnapshotConChofer(): EstadoEmpresaSnapshot {
  return {
    empresa: {
      id: 'emp-aia',
      nombre: 'AIA Services',
      rnc: '1-31-84920-4',
      direccionBase: 'Av. 27 de Febrero #340',
      baseLat: 18.4861,
      baseLon: -69.9312,
      planMensualRD: 14500,
      estadoSuscripcion: 'activa',
      zonaHoraria: 'America/Santo_Domingo',
      moneda: 'RD$',
      fechaAlta: '2026-01-15',
    },
    membresias: [
      { id: 'mem-1', usuarioId: 'usr-admin', empresaId: 'emp-aia', rol: 'admin', activo: true },
      {
        id: 'mem-chofer',
        usuarioId: 'usr-chofer',
        empresaId: 'emp-aia',
        rol: 'tecnico',
        personalId: 'per-4',
        activo: true,
      },
    ],
    usuarios: [
      { id: 'usr-admin', email: 'admin@aiaservices.do', nombre: 'Admin', activo: true },
      { id: 'usr-chofer', email: 'mateo@aiaservices.do', nombre: 'Mateo Jiménez', activo: true },
    ],
    personal: [
      {
        id: 'per-4',
        empresaId: 'emp-aia',
        usuarioId: 'usr-chofer',
        nombre: 'Mateo Jiménez',
        cargo: 'chofer',
        telefono: '809-555-0144',
        activo: true,
      },
    ],
    vehiculos: [
      {
        id: 'veh-1',
        empresaId: 'emp-aia',
        etiqueta: 'Hilux 4x4',
        placa: 'L402819',
        tipoCombustible: 'Diésel',
        precioGalonRD: 239.1,
        kmPorGal: 32,
        mantenimientoPorKmRD: 15,
        estado: 'disponible',
      },
    ],
    equipos: [],
    cuadrillas: [],
    clientes: [
      { id: 'cli-1', empresaId: 'emp-aia', nombre: 'Cliente Este', rnc: '1-01-11111-1', contacto: 'Miguel' },
    ],
    proyectos: [
      {
        id: 'proy-1',
        empresaId: 'emp-aia',
        clienteId: 'cli-1',
        nombre: 'Proyecto Este',
        codigoContrato: 'AIA-2026-001',
        presupuestoViaticosRD: 25000,
        valorContratoRD: 350000,
        estado: 'en_campo',
        fechaCreacion: '2026-11-10',
        version: 1,
        updatedAt: '2026-11-18T10:00:00Z',
        syncStatus: 'synced',
      },
    ],
    rutas: [
      {
        id: 'ruta-1',
        empresaId: 'emp-aia',
        proyectoId: 'proy-1',
        nombre: 'Parcela Macorís',
        codigoParcela: 'DC-04-001',
        ubicacion: 'San Pedro',
        provincia: 'San Pedro de Macorís',
        fechaPrevista: '2026-11-18',
        kmzFileName: 'macoris.kmz',
        features: [],
        centroid: latLonToUtm19N(18.46, -69.3, 15),
        totalAreaM2: 10000,
        totalPerimeterM: 400,
        version: 1,
        updatedAt: '2026-11-18T10:00:00Z',
        syncStatus: 'synced',
      },
    ],
    servicios: [],
    bitacoras: [],
    asignaciones: [],
    viaticos: [],
    historial: [],
    misiones: [
      {
        ...buildMisionPendiente(),
        estadoAprobacion: 'aprobada',
        combustibleBaseGal: 3,
        margenCombustiblePct: 25,
        combustibleMargenGal: 0.75,
        combustibleTotalAutorizadoGal: 3.75,
        combustibleBaseRD: 717,
        combustibleMargenRD: 179,
        combustibleTotalAutorizadoRD: 896,
      },
    ],
    rentas: [],
  };
}

describe('Carta de Ruta de Misión — combustible manipulable, paradas y aprobación', () => {
  it('Calcula combustible base, margen manipulable (0%–60%) y totales en galones y RD$', () => {
    expect(clampMargenCombustiblePct(-10)).toBe(0);
    expect(clampMargenCombustiblePct(95)).toBe(60);

    const calc = calcularCombustibleCartaRuta({
      distanciaTotalKm: 96,
      kmPorGal: 32,
      precioGalonRD: 240,
      margenCombustiblePct: 25,
    });

    expect(calc.combustibleBaseGal).toBe(3);
    expect(calc.combustibleMargenGal).toBe(0.75);
    expect(calc.combustibleTotalAutorizadoGal).toBe(3.75);
    expect(calc.combustibleBaseRD).toBe(720);
    expect(calc.combustibleMargenRD).toBe(180);
    expect(calc.combustibleTotalAutorizadoRD).toBe(900);
  });

  it('Reordena paradas conservando orden secuencial 1..N', () => {
    const paradas = buildParadasDemo();
    const reordenadas = reordenarParadasCartaRuta(paradas, 2, 1);

    expect(reordenadas.map((p) => p.id)).toEqual(['par-1', 'par-3', 'par-2']);
    expect(reordenadas.map((p) => p.orden)).toEqual([1, 2, 3]);
  });

  it('Solo Admin/Coordinador pueden aprobar o negar; aprobación fija paradas y margen manipulable', () => {
    const mision = buildMisionPendiente();

    const intentoTecnico = aprobarMisionCartaRuta({
      mision,
      rol: 'tecnico',
      usuarioId: 'usr-chofer',
      usuarioNombre: 'Mateo Jiménez',
      margenCombustiblePct: 30,
    });
    expect(intentoTecnico.valido).toBe(false);

    const paradasEditadas = reordenarParadasCartaRuta(mision.paradas ?? [], 2, 1);
    const aprobacionAdmin = aprobarMisionCartaRuta({
      mision,
      rol: 'admin',
      usuarioId: 'usr-admin',
      usuarioNombre: 'Admin',
      margenCombustiblePct: 30,
      paradas: paradasEditadas,
      distanciaTotalKm: 128,
      vehiculo: {
        id: 'veh-1',
        empresaId: 'emp-aia',
        etiqueta: 'Hilux 4x4',
        placa: 'L402819',
        tipoCombustible: 'Diésel',
        precioGalonRD: 240,
        kmPorGal: 32,
        mantenimientoPorKmRD: 15,
        estado: 'disponible',
      },
    });

    expect(aprobacionAdmin.valido).toBe(true);
    expect(aprobacionAdmin.misionActualizada?.estadoAprobacion).toBe('aprobada');
    expect(aprobacionAdmin.misionActualizada?.margenCombustiblePct).toBe(30);
    expect(aprobacionAdmin.misionActualizada?.combustibleBaseGal).toBe(4);
    expect(aprobacionAdmin.misionActualizada?.combustibleMargenGal).toBe(1.2);
    expect(aprobacionAdmin.misionActualizada?.combustibleTotalAutorizadoGal).toBe(5.2);
    expect(aprobacionAdmin.misionActualizada?.paradas?.map((p) => p.id)).toEqual([
      'par-1',
      'par-3',
      'par-2',
    ]);
  });

  it('Negar solicitud requiere motivo mínimo de 5 caracteres y bloquea inicio de ruta', () => {
    const mision = buildMisionPendiente();

    const motivoCorto = negarMisionCartaRuta({
      mision,
      rol: 'coordinador',
      usuarioId: 'usr-coord',
      usuarioNombre: 'Coordinador',
      motivoNegacion: 'No',
    });
    expect(motivoCorto.valido).toBe(false);

    const negada = negarMisionCartaRuta({
      mision,
      rol: 'coordinador',
      usuarioId: 'usr-coord',
      usuarioNombre: 'Coordinador',
      motivoNegacion: 'Falta verificación de peaje y disponibilidad de camioneta.',
    });
    expect(negada.valido).toBe(true);
    expect(negada.misionActualizada?.estadoAprobacion).toBe('negada');

    const intentoIniciarNegada = iniciarRutaCartaMision({
      mision: negada.misionActualizada!,
      usuarioId: 'usr-chofer',
      usuarioNombre: 'Mateo Jiménez',
    });
    expect(intentoIniciarNegada.valido).toBe(false);
    expect(intentoIniciarNegada.error).toContain('negada');
  });
});

describe('Carta de Ruta — ejecución en vivo del chofer y aislamiento financiero', () => {
  it('Chofer no puede iniciar pendiente_aprobacion, pero sí aprobada; registra paradas, comentarios y finaliza', () => {
    const pendiente = buildMisionPendiente();
    const bloqueoPendiente = iniciarRutaCartaMision({
      mision: pendiente,
      usuarioId: 'usr-chofer',
      usuarioNombre: 'Mateo Jiménez',
    });
    expect(bloqueoPendiente.valido).toBe(false);

    const aprobadaRes = aprobarMisionCartaRuta({
      mision: pendiente,
      rol: 'admin',
      usuarioId: 'usr-admin',
      usuarioNombre: 'Admin',
      margenCombustiblePct: 20,
      distanciaTotalKm: 96,
    });
    const aprobada = aprobadaRes.misionActualizada!;

    const inicio = iniciarRutaCartaMision({
      mision: aprobada,
      usuarioId: 'usr-chofer',
      usuarioNombre: 'Mateo Jiménez',
      gpsActual: { lat: 18.4861, lon: -69.9312 },
    });
    expect(inicio.valido).toBe(true);
    const enCurso = inicio.misionActualizada!;
    expect(enCurso.estadoRuta).toBe('en_curso');
    expect(enCurso.paradas?.[0].estado).toBe('completada');
    expect(enCurso.paradas?.[1].estado).toBe('en_progreso');

    const llegadaPar2 = registrarLlegadaParadaCartaRuta({
      mision: enCurso,
      paradaId: 'par-2',
      usuarioId: 'usr-chofer',
      usuarioNombre: 'Mateo Jiménez',
      notaChofer: 'Tanque lleno sin novedad',
      gpsActual: { lat: 18.4652, lon: -69.7285 },
    });
    expect(llegadaPar2.valido).toBe(true);
    expect(llegadaPar2.misionActualizada?.paradas?.[1].estado).toBe('completada');
    expect(llegadaPar2.misionActualizada?.paradas?.[2].estado).toBe('en_progreso');
    expect(llegadaPar2.misionActualizada?.posicionActual?.lat).toBe(18.4652);

    const conComentario = agregarComentarioCartaRuta({
      mision: llegadaPar2.misionActualizada!,
      usuarioId: 'usr-chofer',
      usuarioNombre: 'Mateo Jiménez',
      mensaje: 'Tráfico fluido hacia San Pedro.',
    });
    expect(conComentario.valido).toBe(true);
    expect(conComentario.misionActualizada?.actividadesRuta?.[0].tipo).toBe('comentario');

    const fin = finalizarRutaCartaMision({
      mision: conComentario.misionActualizada!,
      usuarioId: 'usr-chofer',
      usuarioNombre: 'Mateo Jiménez',
      notaCierre: 'Brigada en parcela sin contratiempos',
    });
    expect(fin.valido).toBe(true);
    expect(fin.misionActualizada?.estadoRuta).toBe('finalizada');
    expect(fin.misionActualizada?.paradas?.every((p) => p.estado === 'completada')).toBe(true);
  });

  it('SnapshotTecnico incluye carta de ruta y vehículo asignado al chofer sin exponer montos en RD$', () => {
    const full = buildSnapshotConChofer();
    const proy = proyectarSnapshotParaRol({
      snapshot: full,
      rol: 'tecnico',
      usuarioId: 'usr-chofer',
      personalIdMembresia: 'per-4',
    });

    expect(proy.rol).toBe('tecnico');
    if (proy.rol !== 'tecnico') return;

    const snap = proy.snapshot;
    expect(snap.misiones).toHaveLength(1);
    expect(snap.misiones[0].codigoCarta).toBe('CR-2026-009');
    expect(snap.misiones[0].margenCombustiblePct).toBe(25);
    expect(snap.misiones[0].combustibleTotalAutorizadoGal).toBe(3.75);
    expect(snap.vehiculos.map((v) => v.id)).toEqual(['veh-1']);

    // Aislamiento financiero estricto: ningún campo RD$ en MisionTecnico ni VehiculoTecnico
    expect('combustibleBaseRD' in snap.misiones[0]).toBe(false);
    expect('combustibleMargenRD' in snap.misiones[0]).toBe(false);
    expect('combustibleTotalAutorizadoRD' in snap.misiones[0]).toBe(false);
    expect('precioGalonRD' in snap.vehiculos[0]).toBe(false);
  });

  it('Actualiza posición GPS en vivo solo cuando la Carta de Ruta está aprobada y en curso', () => {
    const base = buildMisionPendiente();
    const porIniciar = actualizarPosicionCartaRuta({
      mision: { ...base, estadoAprobacion: 'aprobada', estadoRuta: 'por_iniciar' },
      gpsActual: { lat: 18.47, lon: -69.8 },
    });
    expect(porIniciar.valido).toBe(false);

    const enCurso: Mision = {
      ...base,
      estadoAprobacion: 'aprobada',
      estadoRuta: 'en_curso',
    };
    const res = actualizarPosicionCartaRuta({
      mision: enCurso,
      gpsActual: { lat: 18.47123456, lon: -69.81234567 },
    });
    expect(res.valido).toBe(true);
    expect(res.misionActualizada?.posicionActual?.lat).toBe(18.471235);
    expect(res.misionActualizada?.posicionActual?.lon).toBe(-69.812346);
    expect(res.misionActualizada?.version).toBe(enCurso.version + 1);
    expect(res.misionActualizada?.syncStatus).toBe('pending');
  });
});

