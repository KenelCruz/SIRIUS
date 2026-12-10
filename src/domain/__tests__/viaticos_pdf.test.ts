import { describe, expect, it } from 'vitest';
import type { CargoConfig, Mision, Proyecto, Viatico } from '../../types/domain';
import {
  PLANTILLAS_PDF_VIATICOS,
  generarPdfReporteViaticosMensual,
  type PlantillaPdfViaticos,
} from '../../utils/viaticosPdf';
import {
  calcularDistribucionCategoriaEstado,
  consolidarViaticosMensual,
  extraerMesesDisponiblesViaticos,
  filtrarViaticosConCriterios,
  filtrarViaticosPorMes,
  filtrarViaticosPorRangoFechas,
  formatearMesIso,
  formatearRangoFechasEtiqueta,
  validarFirmaDigitalViatico,
  validarRangoFechasViaticos,
} from '../viaticos';

const proyectos: Array<Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre'>> = [
  { id: 'proy-1', codigoContrato: 'CTR-001', nombre: 'Deslinde Bávaro' },
  { id: 'proy-2', codigoContrato: 'CTR-002', nombre: 'Subdivisión Santiago' },
];

const misiones: Mision[] = [
  {
    id: 'mis-1',
    empresaId: 'emp-1',
    nombre: 'Misión Este Noviembre',
    zona: 'Este',
    provincia: 'La Altagracia',
    fechaInicio: '2026-11-10',
    fechaFin: '2026-11-12',
    rutaIds: [],
    version: 1,
    updatedAt: '2026-11-10T08:00:00.000Z',
    syncStatus: 'synced',
  },
];

const cargos: CargoConfig[] = [
  { codigo: 'jefe_brigada', etiqueta: 'Jefe de Brigada', esBase: true, activo: true },
  { codigo: 'tecnico', etiqueta: 'Técnico de Campo', esBase: true, activo: true },
];

const viaticos: Viatico[] = [
  {
    id: 'via-nov-1',
    empresaId: 'emp-1',
    creadoPorUsuarioId: 'usr-1',
    creadoPorNombre: 'Carlos Méndez',
    personalId: 'per-1',
    cargoUsado: 'jefe_brigada',
    misionId: 'mis-1',
    fechaIso: '2026-11-10',
    timestampAST: '10/11/2026 08:30:00 AST',
    categoria: 'Combustible',
    comercio: 'Estación Texaco Este',
    montoRD: 4500,
    itbisRD: 0,
    ncf: 'B0100000101',
    metodo: 'GPS Ruta',
    estadoAprobacion: 'aprobado',
    repartos: [
      { proyectoId: 'proy-1', montoRD: 3000 },
      { proyectoId: 'proy-2', montoRD: 1500 },
    ],
    version: 1,
    updatedAt: '2026-11-10T12:30:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'via-nov-2',
    empresaId: 'emp-1',
    creadoPorUsuarioId: 'usr-2',
    creadoPorNombre: 'Laura Ramírez',
    personalId: 'per-2',
    cargoUsado: 'tecnico',
    misionId: 'mis-1',
    fechaIso: '2026-11-11',
    timestampAST: '11/11/2026 14:15:00 AST',
    categoria: 'Dieta',
    comercio: 'Comedor El Paso',
    montoRD: 2500,
    itbisRD: 381.36,
    ncf: 'B0100000202',
    metodo: 'OCR Móvil',
    estadoAprobacion: 'aprobado',
    decisionExcedente: 'cargo_colaborador',
    excedenteRD: 500,
    montoAprobadoEmpresaRD: 2000,
    montoCargoColaboradorRD: 500,
    repartos: [{ proyectoId: 'proy-1', montoRD: 2000 }],
    version: 1,
    updatedAt: '2026-11-11T18:15:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'via-nov-3',
    empresaId: 'emp-1',
    creadoPorUsuarioId: 'usr-2',
    creadoPorNombre: 'Laura Ramírez',
    personalId: 'per-2',
    cargoUsado: 'tecnico',
    fechaIso: '2026-11-15',
    timestampAST: '15/11/2026 09:00:00 AST',
    categoria: 'Peaje',
    comercio: 'Peaje Coral',
    montoRD: 600,
    itbisRD: 0,
    metodo: 'Manual',
    estadoAprobacion: 'pendiente',
    repartos: [{ proyectoId: 'sin_asignar', montoRD: 600 }],
    version: 1,
    updatedAt: '2026-11-15T13:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'via-nov-4',
    empresaId: 'emp-1',
    creadoPorUsuarioId: 'usr-1',
    creadoPorNombre: 'Carlos Méndez',
    personalId: 'per-1',
    cargoUsado: 'jefe_brigada',
    fechaIso: '2026-11-18',
    timestampAST: '18/11/2026 16:00:00 AST',
    categoria: 'Otro',
    comercio: 'Gasto Duplicado',
    montoRD: 1200,
    itbisRD: 183.05,
    metodo: 'Manual',
    estadoAprobacion: 'rechazado',
    motivoRechazo: 'Comprobante duplicado en registro previo',
    repartos: [{ proyectoId: 'proy-2', montoRD: 1200 }],
    version: 1,
    updatedAt: '2026-11-18T20:00:00.000Z',
    syncStatus: 'synced',
  },
  {
    id: 'via-oct-1',
    empresaId: 'emp-1',
    creadoPorUsuarioId: 'usr-1',
    creadoPorNombre: 'Carlos Méndez',
    personalId: 'per-1',
    cargoUsado: 'jefe_brigada',
    fechaIso: '2026-10-22',
    timestampAST: '22/10/2026 11:00:00 AST',
    categoria: 'Hospedaje',
    comercio: 'Hotel Norte',
    montoRD: 5000,
    itbisRD: 762.71,
    metodo: 'Manual',
    estadoAprobacion: 'aprobado',
    repartos: [{ proyectoId: 'proy-2', montoRD: 5000 }],
    version: 1,
    updatedAt: '2026-10-22T15:00:00.000Z',
    syncStatus: 'synced',
  },
];

describe('Consolidado mensual y generación PDF de viáticos', () => {
  it('extrae meses ordenados descendentemente y formatea etiquetas en español', () => {
    expect(extraerMesesDisponiblesViaticos(viaticos)).toEqual(['2026-11', '2026-10']);
    expect(formatearMesIso('2026-11')).toBe('Noviembre 2026');
    expect(formatearMesIso('ALL')).toBe('Todos los meses');
    expect(filtrarViaticosPorMes(viaticos, '2026-10')).toHaveLength(1);
  });

  it('consolida montos mensuales separando aprobado empresa, cargo colaborador, pendientes y rechazados', () => {
    const consolidado = consolidarViaticosMensual({
      viaticos,
      proyectos,
      misiones,
      cargos,
      mesIso: '2026-11',
    });

    expect(consolidado.etiquetaPeriodo).toBe('Noviembre 2026');
    expect(consolidado.resumen).toEqual({
      cantidadRegistros: 4,
      cantidadAprobados: 2,
      cantidadPendientes: 1,
      cantidadRechazados: 1,
      montoTotalRD: 8800,
      itbisTotalRD: 564.41,
      aprobadoEmpresaRD: 6500,
      cargoColaboradorRD: 500,
      pendienteRD: 600,
      rechazadoRD: 1200,
    });

    // Imputación a proyectos excluye el viático rechazado de proy-2 (1200) y octubre (5000)
    const proy1 = consolidado.porProyecto.find((p) => p.proyectoId === 'proy-1');
    const proy2 = consolidado.porProyecto.find((p) => p.proyectoId === 'proy-2');
    const sinAsignar = consolidado.porProyecto.find((p) => p.proyectoId === 'sin_asignar');

    expect(proy1?.aprobadoEmpresaRD).toBe(5000);
    expect(proy2?.aprobadoEmpresaRD).toBe(1500);
    expect(sinAsignar?.pendienteRD).toBe(600);

    const laura = consolidado.porColaborador.find((c) => c.nombre === 'Laura Ramírez');
    expect(laura).toMatchObject({
      cargoEtiqueta: 'Técnico de Campo',
      cantidad: 2,
      aprobadoEmpresaRD: 2000,
      cargoColaboradorRD: 500,
      pendienteRD: 600,
      totalSolicitadoRD: 3100,
    });
  });

  it('genera un documento PDF binario válido para el mes filtrado y resumen para correo con el nombre de la empresa emisora', () => {
    const { doc, fileName, consolidado, emailSummary } = generarPdfReporteViaticosMensual({
      viaticos,
      proyectos,
      misiones,
      cargos,
      mesIso: '2026-11',
      empresaNombre: 'AIA Services',
      empresaRnc: '1-31-99999-1',
      destinatarioCorreo: 'contabilidad@aiaservices.do',
      descargar: false,
    });

    expect(fileName).toBe('reporte_consolidado_viaticos_2026-11.pdf');
    expect(consolidado.resumen.cantidadRegistros).toBe(4);
    expect(consolidado.porMision.some((m) => m.misionId === 'mis-1')).toBe(true);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    const buffer = doc.output('arraybuffer');
    const header = new TextDecoder().decode(new Uint8Array(buffer.slice(0, 5)));
    expect(header).toBe('%PDF-');
    expect(buffer.byteLength).toBeGreaterThan(2000);

    expect(emailSummary.asunto).toContain('AIA Services');
    expect(emailSummary.asunto).toContain('Noviembre 2026');
    expect(emailSummary.asunto).not.toContain('Sirius Agrimensura');
    expect(emailSummary.cuerpo).toContain('para AIA Services (RNC 1-31-99999-1)');
    expect(emailSummary.cuerpo).not.toContain('Sirius Agrimensura');
    expect(emailSummary.cuerpo).toContain('RESUMEN EJECUTIVO');
    expect(emailSummary.cuerpo).toContain('reporte_consolidado_viaticos_2026-11.pdf');
    expect(emailSummary.mailtoHref).toContain('mailto:contabilidad%40aiaservices.do');
  });

  it('soporta modo de impresión económica B/N (ahorro_tinta) y secciones configurables', () => {
    const { doc, fileName, emailSummary } = generarPdfReporteViaticosMensual({
      viaticos,
      proyectos,
      misiones,
      cargos,
      mesIso: 'ALL',
      empresaNombre: 'Geodesia Caribe SRL',
      modoImpresion: 'ahorro_tinta',
      incluirObservaciones: true,
      incluirMisiones: true,
      incluirFirmas: true,
      descargar: false,
    });

    expect(fileName).toBe('reporte_consolidado_viaticos_todos_los_meses.pdf');
    expect(emailSummary.asunto).toContain('Geodesia Caribe SRL');
    const buffer = doc.output('arraybuffer');
    const header = new TextDecoder().decode(new Uint8Array(buffer.slice(0, 5)));
    expect(header).toBe('%PDF-');
    expect(buffer.byteLength).toBeGreaterThan(2000);
  });

  it('calcula totales por proyecto con presupuesto, saldo, ejecución y desglose por categoría', () => {
    const proyectosConPresupuesto = [
      { id: 'proy-1', codigoContrato: 'CTR-001', nombre: 'Deslinde Bávaro', presupuestoViaticosRD: 4000 },
      { id: 'proy-2', codigoContrato: 'CTR-002', nombre: 'Subdivisión Santiago', presupuestoViaticosRD: 10000 },
      { id: 'proy-3', codigoContrato: 'CTR-003', nombre: 'Levantamiento Norte', presupuestoViaticosRD: 5000 },
    ];

    const consolidado = consolidarViaticosMensual({
      viaticos,
      proyectos: proyectosConPresupuesto,
      misiones,
      cargos,
      mesIso: '2026-11',
      incluirProyectosSinMovimientos: true,
    });

    const proy1 = consolidado.porProyecto.find((p) => p.proyectoId === 'proy-1');
    const proy2 = consolidado.porProyecto.find((p) => p.proyectoId === 'proy-2');
    const proy3 = consolidado.porProyecto.find((p) => p.proyectoId === 'proy-3');

    expect(proy1).toMatchObject({
      presupuestoRD: 4000,
      aprobadoEmpresaRD: 5000,
      pendienteRD: 0,
      totalImputadoRD: 5000,
      saldoRD: -1000,
      porcentajeEjecucionPct: 125,
      excedido: true,
      cantidadComprobantes: 2,
    });
    expect(proy1?.porCategoria).toEqual({
      Combustible: 3000,
      Dieta: 2000,
    });

    expect(proy2).toMatchObject({
      presupuestoRD: 10000,
      aprobadoEmpresaRD: 1500,
      totalImputadoRD: 1500,
      saldoRD: 8500,
      porcentajeEjecucionPct: 15,
      excedido: false,
      cantidadComprobantes: 1,
    });

    expect(proy3).toMatchObject({
      presupuestoRD: 5000,
      totalImputadoRD: 0,
      saldoRD: 5000,
      porcentajeEjecucionPct: 0,
      excedido: false,
      cantidadComprobantes: 0,
    });

    expect(consolidado.resumenProyectos).toEqual({
      cantidadProyectos: 3,
      presupuestoTotalRD: 19000,
      aprobadoTotalRD: 6500,
      pendienteTotalRD: 600,
      totalImputadoRD: 7100,
      saldoTotalRD: 11900,
      proyectosExcedidos: 1,
    });
  });

  it('filtra por un proyecto específico prorrateando viáticos compartidos y generando nombre de archivo por proyecto', () => {
    const proyectosConPresupuesto = [
      { id: 'proy-1', codigoContrato: 'CTR-001', nombre: 'Deslinde Bávaro', presupuestoViaticosRD: 8000 },
      { id: 'proy-2', codigoContrato: 'CTR-002', nombre: 'Subdivisión Santiago', presupuestoViaticosRD: 10000 },
    ];

    const { doc, fileName, consolidado, emailSummary, plantilla } = generarPdfReporteViaticosMensual({
      viaticos,
      proyectos: proyectosConPresupuesto,
      misiones,
      cargos,
      mesIso: '2026-11',
      proyectoIdFiltro: 'proy-1',
      plantilla: 'resumen_por_proyecto',
      empresaNombre: 'Sirius Agrimensura SRL',
      incluirDesgloseProyectoCategoria: true,
      descargar: false,
    });

    expect(plantilla).toBe('resumen_por_proyecto');
    expect(fileName).toBe('reporte_viaticos_proyecto_ctr-001_2026-11.pdf');
    expect(consolidado.proyectoIdFiltro).toBe('proy-1');
    expect(consolidado.resumen.cantidadRegistros).toBe(2);
    expect(consolidado.resumen.aprobadoEmpresaRD).toBe(5000);
    expect(consolidado.resumen.cargoColaboradorRD).toBe(500);

    const detalleCompartido = consolidado.detalle.find((d) => d.id === 'via-nov-1');
    expect(detalleCompartido?.montoRD).toBe(3000);
    expect(detalleCompartido?.montoOriginalRD).toBe(4500);

    expect(emailSummary.cuerpo).toContain('CTR-001');
    expect(emailSummary.cuerpo).toContain('Presup: RD$ 8,000.00');

    const buffer = doc.output('arraybuffer');
    const header = new TextDecoder().decode(new Uint8Array(buffer.slice(0, 5)));
    expect(header).toBe('%PDF-');
    expect(buffer.byteLength).toBeGreaterThan(2000);
  });

  it('genera PDFs válidos para todas las plantillas profesionales registradas', () => {
    const proyectosConPresupuesto = [
      { id: 'proy-1', codigoContrato: 'CTR-001', nombre: 'Deslinde Bávaro', presupuestoViaticosRD: 4000 },
      { id: 'proy-2', codigoContrato: 'CTR-002', nombre: 'Subdivisión Santiago', presupuestoViaticosRD: 10000 },
    ];

    const ids: PlantillaPdfViaticos[] = [
      'ejecutiva_corporativa',
      'resumen_por_proyecto',
      'auditoria_contable',
      'impresion_economica',
    ];
    expect(PLANTILLAS_PDF_VIATICOS.map((p) => p.id)).toEqual(ids);

    for (const idPlantilla of ids) {
      const resultado = generarPdfReporteViaticosMensual({
        viaticos,
        proyectos: proyectosConPresupuesto,
        misiones,
        cargos,
        mesIso: '2026-11',
        empresaNombre: 'Sirius Agrimensura SRL',
        empresaRnc: '1-30-12345-6',
        plantilla: idPlantilla,
        incluirDesgloseProyectoCategoria: true,
        incluirProyectos: true,
        incluirCategorias: true,
        incluirColaboradores: true,
        incluirMisiones: true,
        incluirDetalle: true,
        incluirObservaciones: true,
        incluirFirmas: true,
        descargar: false,
      });

      expect(resultado.plantilla).toBe(idPlantilla);
      const buffer = resultado.doc.output('arraybuffer');
      const header = new TextDecoder().decode(new Uint8Array(buffer.slice(0, 5)));
      expect(header).toBe('%PDF-');
      expect(buffer.byteLength).toBeGreaterThan(2500);
    }
  });

  it('valida y filtra viáticos por rango de fechas personalizado, estado y categoría', () => {
    expect(validarRangoFechasViaticos('2026-11-01', '2026-11-15')).toEqual({ valido: true });
    expect(validarRangoFechasViaticos('2026-11-20', '2026-11-10').valido).toBe(false);

    expect(formatearRangoFechasEtiqueta('2026-11-10', '2026-11-15')).toBe(
      '10/11/2026 – 15/11/2026'
    );
    expect(formatearRangoFechasEtiqueta('2026-11-10', '2026-11-10')).toBe('10/11/2026');
    expect(formatearRangoFechasEtiqueta('2026-11-10', undefined)).toBe('Desde 10/11/2026');

    const enRango = filtrarViaticosPorRangoFechas(viaticos, '2026-11-10', '2026-11-15');
    expect(enRango.map((v) => v.id)).toEqual(['via-nov-1', 'via-nov-2', 'via-nov-3']);

    // Rango invertido devuelve vacío de forma segura
    expect(filtrarViaticosPorRangoFechas(viaticos, '2026-11-20', '2026-11-05')).toEqual([]);

    // Combinación de rango + estado + categoría
    const soloDietaAprobada = filtrarViaticosConCriterios(viaticos, {
      fechaDesde: '2026-11-01',
      fechaHasta: '2026-11-30',
      categoria: 'Dieta',
      estado: 'aprobado',
    });
    expect(soloDietaAprobada.map((v) => v.id)).toEqual(['via-nov-2']);

    // Consolidado y PDF respetan rango personalizado en etiqueta y nombre de archivo
    const pdfRango = generarPdfReporteViaticosMensual({
      viaticos,
      proyectos,
      misiones,
      cargos,
      mesIso: 'ALL',
      fechaDesde: '2026-11-10',
      fechaHasta: '2026-11-15',
      empresaNombre: 'Sirius Agrimensura SRL',
      descargar: false,
    });
    expect(pdfRango.consolidado.etiquetaPeriodo).toBe('10/11/2026 – 15/11/2026');
    expect(pdfRango.consolidado.resumen.cantidadRegistros).toBe(3);
    expect(pdfRango.fileName).toBe(
      'reporte_consolidado_viaticos_2026-11-10_a_2026-11-15.pdf'
    );
  });

  it('calcula distribución por categoría y estado de aprobación con porcentajes y estado vacío', () => {
    const dist = calcularDistribucionCategoriaEstado(viaticos);

    expect(dist.porCategoria).toHaveLength(6);
    expect(dist.totales.cantidadTotal).toBe(5);
    expect(dist.totales.montoTotalRD).toBe(13800);

    const combustible = dist.porCategoria.find((c) => c.categoria === 'Combustible');
    expect(combustible).toMatchObject({
      montoAprobadoRD: 4500,
      cantidadAprobados: 1,
      montoPendienteRD: 0,
      cantidadPendientes: 0,
      montoRechazadoRD: 0,
      cantidadRechazados: 0,
      montoTotalRD: 4500,
      cantidadTotal: 1,
    });

    const dieta = dist.porCategoria.find((c) => c.categoria === 'Dieta');
    expect(dieta).toMatchObject({
      montoAprobadoRD: 2500,
      cantidadAprobados: 1,
      montoPendienteRD: 0,
      cantidadPendientes: 0,
      montoRechazadoRD: 0,
      cantidadRechazados: 0,
      montoTotalRD: 2500,
      cantidadTotal: 1,
    });

    const hospedaje = dist.porCategoria.find((c) => c.categoria === 'Hospedaje');
    expect(hospedaje).toMatchObject({
      montoAprobadoRD: 5000,
      cantidadAprobados: 1,
      montoPendienteRD: 0,
      cantidadPendientes: 0,
      montoRechazadoRD: 0,
      cantidadRechazados: 0,
      montoTotalRD: 5000,
      cantidadTotal: 1,
    });

    const peaje = dist.porCategoria.find((c) => c.categoria === 'Peaje');
    expect(peaje).toMatchObject({
      montoAprobadoRD: 0,
      cantidadAprobados: 0,
      montoPendienteRD: 600,
      cantidadPendientes: 1,
      montoRechazadoRD: 0,
      cantidadRechazados: 0,
      montoTotalRD: 600,
      cantidadTotal: 1,
    });

    const materiales = dist.porCategoria.find((c) => c.categoria === 'Materiales');
    expect(materiales?.montoTotalRD).toBe(0);
    expect(materiales?.cantidadTotal).toBe(0);

    const otro = dist.porCategoria.find((c) => c.categoria === 'Otro');
    expect(otro).toMatchObject({
      montoAprobadoRD: 0,
      cantidadAprobados: 0,
      montoPendienteRD: 0,
      cantidadPendientes: 0,
      montoRechazadoRD: 1200,
      cantidadRechazados: 1,
      montoTotalRD: 1200,
      cantidadTotal: 1,
    });

    const aprobado = dist.porEstado.find((e) => e.estado === 'aprobado');
    const pendiente = dist.porEstado.find((e) => e.estado === 'pendiente');
    const rechazado = dist.porEstado.find((e) => e.estado === 'rechazado');

    expect(aprobado).toMatchObject({
      cantidad: 3,
      montoRD: 12000,
      porcentajeCantidadPct: 60,
    });
    expect(aprobado?.porcentajeMontoPct).toBeCloseTo((12000 / 13800) * 100, 1);

    expect(pendiente).toMatchObject({
      cantidad: 1,
      montoRD: 600,
      porcentajeCantidadPct: 20,
    });
    expect(rechazado).toMatchObject({
      cantidad: 1,
      montoRD: 1200,
      porcentajeCantidadPct: 20,
    });

    const vacio = calcularDistribucionCategoriaEstado([]);
    expect(vacio.totales).toEqual({ montoTotalRD: 0, cantidadTotal: 0 });
    expect(
      vacio.porEstado.every((e) => e.porcentajeMontoPct === 0 && e.porcentajeCantidadPct === 0)
    ).toBe(true);
  });

  it('valida firma digital del supervisor o técnico y la estampa en el PDF del reporte', () => {
    const pngValido =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    expect(validarFirmaDigitalViatico(null).valido).toBe(false);
    expect(
      validarFirmaDigitalViatico({
        imagenDataUrl: 'data:image/png;base64,abc',
        firmanteNombre: 'Ing. Marcos Peña',
        rolFirmante: 'supervisor',
      }).valido
    ).toBe(false);
    expect(
      validarFirmaDigitalViatico({
        imagenDataUrl: pngValido,
        firmanteNombre: 'A',
        rolFirmante: 'tecnico',
      }).valido
    ).toBe(false);

    const firmaSup = {
      imagenDataUrl: pngValido,
      firmanteNombre: 'Ing. Patricia Vargas',
      rolFirmante: 'supervisor' as const,
      firmadoEnAST: '09/12/2026 09:30:00 AST',
      firmadoEnIso: '2026-12-09T13:30:00.000Z',
    };
    const firmaTec = {
      imagenDataUrl: pngValido,
      firmanteNombre: 'Carlos Méndez',
      rolFirmante: 'tecnico' as const,
      firmadoEnAST: '09/12/2026 09:20:00 AST',
      firmadoEnIso: '2026-12-09T13:20:00.000Z',
    };

    expect(validarFirmaDigitalViatico(firmaSup).valido).toBe(true);
    expect(validarFirmaDigitalViatico(firmaTec).valido).toBe(true);

    const res = generarPdfReporteViaticosMensual({
      viaticos,
      proyectos,
      misiones,
      cargos,
      mesIso: '2026-11',
      empresaNombre: 'Sirius Agrimensura SRL',
      incluirFirmas: true,
      firmaSupervisor: firmaSup,
      firmaTecnico: firmaTec,
      descargar: false,
    });
    const bytes = new Uint8Array(res.doc.output('arraybuffer'));
    expect(bytes.byteLength).toBeGreaterThan(1500);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('%PDF');
  });
});
