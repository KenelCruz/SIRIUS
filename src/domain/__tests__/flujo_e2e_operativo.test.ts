import { beforeEach, describe, expect, it } from 'vitest';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import {
  compararPresupuestoProyectoConSnapshot,
  crearLineasBasePresupuesto,
  obtenerAgendaSemanalTecnico,
  obtenerInicioSemanaLunes,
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

describe('Prueba punta a punta (E2E): ciclo completo de operación, presupuesto, reglas y auditoría', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('recorre cotizar → aprobar → programar → iniciar campo → bitácora → cerrar → entregar → cobrar con feriados RD, reparto de viáticos, bloqueo de recursos y trazabilidad uniforme', async () => {
    const repo = new LocalRepositorioOperacion();

    // 1. Admin crea cliente, proyectos y presupuesto aprobado
    const sesionAdmin = await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    const empresaId = sesionAdmin.empresaActivaId;

    const cliente = await repo.crearCliente(empresaId, {
      nombre: 'Inmobiliaria Horizonte E2E',
      rnc: '131-88990-1',
      contacto: 'Ing. Mateo Solís',
      telefono: '809-555-0199',
    });
    await repo.actualizarCliente(empresaId, {
      ...cliente,
      contacto: 'Ing. Mateo Solís (809-555-0199)',
    });

    const proyectoA = await repo.crearProyecto(empresaId, {
      clienteId: cliente.id,
      nombre: 'Deslinde E2E Norte',
      codigoContrato: 'E2E-001',
      presupuestoViaticosRD: 25000,
      valorContratoRD: 185000,
    });
    const proyectoB = await repo.crearProyecto(empresaId, {
      clienteId: cliente.id,
      nombre: 'Deslinde E2E Sur',
      codigoContrato: 'E2E-002',
      presupuestoViaticosRD: 15000,
      valorContratoRD: 90000,
    });

    const snapDespuesCrear = await repo.cargarSnapshotEmpresa(empresaId);
    const borradorInicialA = snapDespuesCrear.presupuestos?.find(
      (p) => p.proyectoId === proyectoA.id && p.estado === 'borrador'
    );
    expect(borradorInicialA).toBeDefined();

    await repo.editarBorradorPresupuestoProyecto({
      empresaId,
      presupuestoId: borradorInicialA!.id,
      vigenciaDesde: '2026-02-01',
      lineas: crearLineasBasePresupuesto({
        viaticos: 12000,
        rentas: 0,
        personal: 30000,
        vehiculos: 8000,
        equipos_gnss: 15000,
        otros: 2000,
      }),
      motivoCambio: 'Presupuesto inicial aprobado para flujo E2E',
    });

    await repo.transicionarPresupuestoProyecto({
      empresaId,
      presupuestoId: borradorInicialA!.id,
      nuevoEstado: 'aprobado',
      motivo: 'Aprobación de presupuesto base E2E',
    });

    // 2. Cargar ruta KMZ/GeoJSON en proyecto A y crear servicio cotizado -> aprobar
    const ruta = await repo.crearRuta(empresaId, {
      proyectoId: proyectoA.id,
      nombre: 'Parcela E2E Independencia',
      codigoParcela: 'P-E2E-01',
      provincia: 'Santiago',
      ubicacion: 'Santiago de los Caballeros',
      kmzFileName: 'parcela_e2e.kmz',
      features: [
        {
          id: 'feat-e2e-1',
          name: 'Polígono E2E',
          geometryType: 'Polygon',
          points: [
            { lat: 19.451, lon: -70.695, elev: 0, easting: 322000, northing: 2151400, zone: '19N' },
            { lat: 19.453, lon: -70.695, elev: 0, easting: 322000, northing: 2151620, zone: '19N' },
            { lat: 19.453, lon: -70.692, elev: 0, easting: 322315, northing: 2151620, zone: '19N' },
            { lat: 19.451, lon: -70.692, elev: 0, easting: 322315, northing: 2151400, zone: '19N' },
          ],
          areaM2: 65000,
          perimeterM: 1020,
        },
      ],
      centroid: { lat: 19.452, lon: -70.6935, elev: 0, easting: 322157, northing: 2151510, zone: '19N' },
      totalAreaM2: 65000,
      totalPerimeterM: 1020,
      fechaPrevista: '2027-02-26',
      routeSummary: {
        routeName: 'Autopista Duarte',
        distanceOneWayKm: 155,
        durationMin: 135,
        tollsRD: 400,
        fuelRD: 2900,
        vehicleLabel: 'Hilux 4x4',
      },
    });

    const servicioCotizado = await repo.crearServicio(empresaId, {
      rutaId: ruta.id,
      tipoServicioId: 'deslinde',
      nombre: 'Deslinde Catastral E2E',
      cotizacionRD: 185000,
      estado: 'cotizado',
      configVersion: 1,
    });
    expect(servicioCotizado.estado).toBe('cotizado');

    const servicioAprobado = await repo.transicionarServicio({
      empresaId,
      servicioId: servicioCotizado.id,
      nuevoEstado: 'aprobado',
    });
    expect(servicioAprobado.estado).toBe('aprobado');

    // 3. Programar cuadrilla del técnico Carlos (2027-02-26..2027-02-28 cruza feriado 2027-02-27 Independencia)
    const snapAntesAsig = await repo.cargarSnapshotEmpresa(empresaId);
    const carlosPersonal = snapAntesAsig.personal.find((p) => p.nombre.includes('Carlos'))!;
    const cuadrillaCarlos = snapAntesAsig.cuadrillas.find(
      (c) => c.jefeId === carlosPersonal.id || c.miembroIds.includes(carlosPersonal.id)
    )!;
    const vehiculoDisp = snapAntesAsig.vehiculos.find((v) => v.estado === 'disponible')!;
    const equipoDisp = snapAntesAsig.equipos.find((e) => e.estado === 'disponible')!;

    await repo.guardarAsignacion(empresaId, {
      rutaId: ruta.id,
      fechaInicio: '2027-02-26',
      fechaFin: '2027-02-28',
      cuadrillaId: cuadrillaCarlos.id,
      vehiculoIds: [vehiculoDisp.id],
      equipoIds: [equipoDisp.id],
    });

    const servicioProgramado = await repo.transicionarServicio({
      empresaId,
      servicioId: servicioAprobado.id,
      nuevoEstado: 'programado',
    });
    expect(servicioProgramado.estado).toBe('programado');

    // Reglas de recursos deben bloquear baja del técnico Carlos y mantenimiento de su vehículo mientras tenga esta asignación futura
    await expect(
      repo.guardarPersonal(empresaId, { ...carlosPersonal, activo: false })
    ).rejects.toThrow(/asignación/);
    await expect(
      repo.guardarVehiculo(empresaId, { ...vehiculoDisp, estado: 'en_mantenimiento' })
    ).rejects.toThrow(/en mantenimiento/);

    // 4. Técnico inicia sesión, verifica su agenda (excluye feriado 2027-02-27), inicia campo, registra bitácora + foto y cierra a procesando
    const sesionTec = await repo.iniciarSesion('carlos@aiaservices.do', 'demo123');
    const memTec = sesionTec.membresias.find((m) => m.empresaId === empresaId);
    const proyTec = await repo.cargarSnapshotParaRol({
      empresaId,
      rol: 'tecnico',
      usuarioId: sesionTec.usuario.id,
      personalIdMembresia: memTec?.personalId,
    });
    expect(proyTec.rol).toBe('tecnico');
    if (proyTec.rol === 'tecnico') {
      const agendaSemana = obtenerAgendaSemanalTecnico(
        proyTec.snapshot,
        obtenerInicioSemanaLunes('2027-02-26')
      );
      const dia26 = agendaSemana.find((d) => d.fechaIso === '2027-02-26');
      const dia27 = agendaSemana.find((d) => d.fechaIso === '2027-02-27');
      const dia28 = agendaSemana.find((d) => d.fechaIso === '2027-02-28');
      expect(dia26?.items.some((i) => i.ruta.id === ruta.id)).toBe(true);
      expect(dia27?.feriado?.nombre).toContain('Independencia');
      expect(dia27?.items).toHaveLength(0);
      expect(dia28?.items.some((i) => i.ruta.id === ruta.id)).toBe(true);
    }

    const servicioEnCampo = await repo.transicionarServicio({
      empresaId,
      servicioId: servicioProgramado.id,
      nuevoEstado: 'en_campo',
      payload: { fechaRealInicio: '2027-02-26' },
    });
    expect(servicioEnCampo.estado).toBe('en_campo');

    // No puede cerrar sin bitácora
    await expect(
      repo.transicionarServicio({
        empresaId,
        servicioId: servicioEnCampo.id,
        nuevoEstado: 'procesando',
        payload: { fechaRealFin: '2027-02-28' },
      })
    ).rejects.toThrow(/bitácora/);

    await repo.agregarBitacora(empresaId, {
      servicioId: servicioEnCampo.id,
      rutaId: ruta.id,
      autorUsuarioId: sesionTec.usuario.id,
      autorNombre: sesionTec.usuario.nombre,
      nota: 'Levantamiento RTK completo en lindero norte y monumento central.',
      fotos: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
      fotosMeta: [
        {
          id: 'foto-e2e-1',
          empresaId,
          servicioId: servicioEnCampo.id,
          rutaId: ruta.id,
          proyectoId: proyectoA.id,
          codigoContrato: proyectoA.codigoContrato,
          proyectoNombre: proyectoA.nombre,
          predioNombre: ruta.nombre,
          codigoParcela: ruta.codigoParcela,
          usuarioId: sesionTec.usuario.id,
          usuarioNombre: sesionTec.usuario.nombre,
          capturadaEnIso: '2027-02-26T15:30:00.000Z',
          fechaAST: '26/02/2027 11:30 AM',
          gps: {
            lat: 19.452,
            lon: -70.6935,
            easting: 322200,
            northing: 2151500,
            zone: '19N',
            precisionM: 3.5,
            fuente: 'gps_dispositivo',
          },
          anchoPx: 1600,
          altoPx: 1200,
          tamanoOriginalBytes: 3800000,
          tamanoComprimidoBytes: 390000,
          mimeType: 'image/jpeg',
        },
      ],
    });

    const servicioCerrado = await repo.transicionarServicio({
      empresaId,
      servicioId: servicioEnCampo.id,
      nuevoEstado: 'procesando',
      payload: { fechaRealFin: '2027-02-28' },
    });
    expect(servicioCerrado.estado).toBe('procesando');

    // Técnico registra viático repartido en 2 proyectos
    const viatico = await repo.registrarViatico(empresaId, {
      fechaIso: '2027-02-26',
      timestampAST: '26/02/2027 12:10 PM',
      categoria: 'Combustible',
      comercio: 'Estación Texaco Duarte E2E',
      ncf: 'B0100009911',
      montoRD: 4000,
      itbisRD: 610.17,
      metodo: 'Manual',
      creadoPorUsuarioId: sesionTec.usuario.id,
      creadoPorNombre: sesionTec.usuario.nombre,
      rutaId: ruta.id,
      repartos: [
        { proyectoId: proyectoA.id, montoRD: 2500 },
        { proyectoId: proyectoB.id, montoRD: 1500 },
      ],
      syncStatus: 'pending',
    });

    // 5. Coordinador entrega, cobra, ajusta reparto y aprueba viático
    await repo.iniciarSesion('coordinador@aiaservices.do', 'demo123');

    const servicioEntregado = await repo.transicionarServicio({
      empresaId,
      servicioId: servicioCerrado.id,
      nuevoEstado: 'entregado',
    });
    expect(servicioEntregado.estado).toBe('entregado');

    const servicioCobrado = await repo.transicionarServicio({
      empresaId,
      servicioId: servicioEntregado.id,
      nuevoEstado: 'cobrado',
      payload: { montoCobradoRD: 185000, fechaPago: '2027-03-02' },
    });
    expect(servicioCobrado.estado).toBe('cobrado');
    expect(servicioCobrado.montoCobradoRD).toBe(185000);

    const viaticoRepartido = await repo.actualizarRepartoViatico(empresaId, viatico.id, [
      { proyectoId: proyectoA.id, montoRD: 3000 },
      { proyectoId: proyectoB.id, montoRD: 1000 },
    ]);
    expect(viaticoRepartido.repartos[0].montoRD).toBe(3000);

    const viaticoAprobado = await repo.decidirViatico({
      empresaId,
      viaticoId: viatico.id,
      nuevoEstado: 'aprobado',
      motivoDecision: 'Comprobante válido E2E',
    });
    expect(viaticoAprobado.estadoAprobacion).toBe('aprobado');

    // 6. Verificar presupuesto vs ejecutado real (días operativos excluyen 2027-02-27 -> 2 días) y trazabilidad uniforme
    const snapFinal = await repo.cargarSnapshotEmpresa(empresaId);
    const comparacion = compararPresupuestoProyectoConSnapshot({
      proyectoId: proyectoA.id,
      snapshot: snapFinal,
    });
    expect(comparacion.diasCampoAsignados).toBe(2);
    expect(comparacion.filas.find((f) => f.categoria === 'viaticos')?.ejecutadoRD).toBe(3000);

    // Trazabilidad uniforme: todos los eventos de historial generados durante la prueba tienen usuario, fecha y valor anterior/nuevo
    const eventosRecientes = snapFinal.historial.filter((h) =>
      [
        cliente.id,
        proyectoA.id,
        ruta.id,
        servicioCobrado.id,
        viatico.id,
        'foto-e2e-1',
      ].includes(h.entidadId)
    );
    expect(eventosRecientes.length).toBeGreaterThanOrEqual(8);
    for (const ev of eventosRecientes) {
      expect(ev.usuarioId).toBeTruthy();
      expect(ev.usuarioNombre).toBeTruthy();
      expect(ev.fechaAST).toBeTruthy();
      expect(ev.valorAnterior).toBeDefined();
      expect(ev.valorNuevo).toBeDefined();
    }
  });
});
