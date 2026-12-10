import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CATEGORIAS_VIATICO,
  consolidarViaticosMensual,
  generarResumenCorreoViaticos,
  type ConsolidadoViaticosMensual,
  type ResumenCorreoViaticos,
} from '../domain';
import type {
  CargoConfig,
  CategoriaViatico,
  EstadoAprobacionViatico,
  FirmaDigitalViatico,
  Mision,
  Proyecto,
  Viatico,
} from '../types/domain';
import { formatRD, formatSantoDomingoAST } from './geodesy';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY?: number;
  };
};

export type ModoImpresionPdf = 'corporativo' | 'ahorro_tinta';

export type PlantillaPdfViaticos =
  | 'ejecutiva_corporativa'
  | 'resumen_por_proyecto'
  | 'auditoria_contable'
  | 'impresion_economica';

export interface DefinicionPlantillaPdf {
  id: PlantillaPdfViaticos;
  nombre: string;
  subtitulo: string;
  etiquetaCorta: string;
  modoImpresion: ModoImpresionPdf;
  acentoHex: string;
  secundarioHex: string;
  priorizaProyectos: boolean;
}

export const PLANTILLAS_PDF_VIATICOS: readonly DefinicionPlantillaPdf[] = [
  {
    id: 'ejecutiva_corporativa',
    nombre: 'Ejecutiva Corporativa',
    subtitulo: 'Portada institucional, KPIs financieros, totales por proyecto y detalle completo.',
    etiquetaCorta: 'Gerencia',
    modoImpresion: 'corporativo',
    acentoHex: '#0F2942',
    secundarioHex: '#0284C7',
    priorizaProyectos: false,
  },
  {
    id: 'resumen_por_proyecto',
    nombre: 'Rendición por Proyecto',
    subtitulo: 'Enfocada en presupuesto, ejecutado, saldo y desglose por categoría de cada proyecto.',
    etiquetaCorta: 'Proyectos',
    modoImpresion: 'corporativo',
    acentoHex: '#0369A1',
    secundarioHex: '#0F2942',
    priorizaProyectos: true,
  },
  {
    id: 'auditoria_contable',
    nombre: 'Auditoría Contable y Fiscal',
    subtitulo: 'Cuadre contable, NCF, ITBIS, control de recibos adjuntos y triple firma de revisión.',
    etiquetaCorta: 'Contabilidad',
    modoImpresion: 'corporativo',
    acentoHex: '#1E293B',
    secundarioHex: '#334155',
    priorizaProyectos: false,
  },
  {
    id: 'impresion_economica',
    nombre: 'Impresión Económica B/N',
    subtitulo: 'Fondo blanco de alto contraste y trazos finos para impresoras láser sin gasto de tóner.',
    etiquetaCorta: 'Láser B/N',
    modoImpresion: 'ahorro_tinta',
    acentoHex: '#334155',
    secundarioHex: '#64748B',
    priorizaProyectos: false,
  },
] as const;

export interface GenerarPdfViaticosParams {
  viaticos: Viatico[];
  proyectos: Array<
    Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre'> & {
      presupuestoViaticosRD?: number;
    }
  >;
  misiones?: Array<Pick<Mision, 'id' | 'nombre' | 'zona' | 'provincia'>>;
  cargos?: CargoConfig[];
  mesIso: string;
  fechaDesde?: string;
  fechaHasta?: string;
  proyectoIdFiltro?: string;
  filtroCategoria?: CategoriaViatico | 'ALL';
  filtroEstado?: EstadoAprobacionViatico | 'ALL';
  empresaNombre: string;
  empresaRnc?: string;
  moneda?: string;
  fechaEmisionAST?: string;
  descargar?: boolean;
  plantilla?: PlantillaPdfViaticos;
  modoImpresion?: ModoImpresionPdf;
  incluirCategorias?: boolean;
  incluirProyectos?: boolean;
  incluirDesgloseProyectoCategoria?: boolean;
  incluirColaboradores?: boolean;
  incluirMisiones?: boolean;
  incluirDetalle?: boolean;
  incluirObservaciones?: boolean;
  incluirFirmas?: boolean;
  firmaTecnico?: FirmaDigitalViatico | null;
  firmaSupervisor?: FirmaDigitalViatico | null;
  tituloDocumento?: string;
  subtituloAlcance?: string;
  destinatarioCorreo?: string;
  autoPrint?: boolean;
}

export interface ResultadoPdfViaticos {
  doc: jsPDF;
  fileName: string;
  plantilla: PlantillaPdfViaticos;
  consolidado: ConsolidadoViaticosMensual;
  emailSummary: ResumenCorreoViaticos;
}

const COLOR_NAVY: [number, number, number] = [15, 41, 66];
const COLOR_COBALT: [number, number, number] = [3, 105, 161];
const COLOR_BLUE: [number, number, number] = [2, 132, 199];
const COLOR_CHARCOAL: [number, number, number] = [30, 41, 59];
const COLOR_SLATE: [number, number, number] = [71, 85, 105];
const COLOR_DARK: [number, number, number] = [13, 28, 47];
const COLOR_BORDER: [number, number, number] = [203, 213, 225];
const COLOR_BG_SOFT: [number, number, number] = [248, 250, 252];
const COLOR_BG_PROJECT: [number, number, number] = [240, 249, 255];
const COLOR_BG_ECO_HEAD: [number, number, number] = [241, 245, 249];
const COLOR_GREEN: [number, number, number] = [21, 128, 61];
const COLOR_AMBER: [number, number, number] = [180, 83, 9];
const COLOR_RED: [number, number, number] = [220, 38, 38];

const ETIQUETA_ESTADO: Record<EstadoAprobacionViatico, string> = {
  aprobado: 'Aprobado',
  pendiente: 'Pendiente',
  rechazado: 'Rechazado',
};

const ETIQUETA_CATEGORIA_CORTA: Record<CategoriaViatico, string> = {
  Combustible: 'Comb.',
  Dieta: 'Dieta',
  Hospedaje: 'Hosp.',
  Peaje: 'Peaje',
  Materiales: 'Mater.',
  Otro: 'Otro',
};

function getLastY(doc: jsPDF, fallback: number): number {
  const finalY = (doc as JsPdfWithAutoTable).lastAutoTable?.finalY;
  return typeof finalY === 'number' ? finalY : fallback;
}

function ensureSpace(doc: jsPDF, currentY: number, requiredHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + requiredHeight > pageHeight - 18) {
    doc.addPage();
    return 16;
  }
  return currentY;
}

function drawSectionHeading(
  doc: jsPDF,
  title: string,
  y: number,
  accentColor: [number, number, number] = COLOR_NAVY
): number {
  const nextY = ensureSpace(doc, y, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(...accentColor);
  doc.text(title, 14, nextY);
  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.35);
  doc.line(14, nextY + 2, doc.internal.pageSize.getWidth() - 14, nextY + 2);
  return nextY + 5.5;
}

function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function resolverPlantillaPdfViaticos(
  plantilla?: PlantillaPdfViaticos,
  modoImpresion?: ModoImpresionPdf
): PlantillaPdfViaticos {
  if (plantilla) return plantilla;
  return modoImpresion === 'ahorro_tinta' ? 'impresion_economica' : 'ejecutiva_corporativa';
}

export function generarPdfReporteViaticosMensual(
  params: GenerarPdfViaticosParams
): ResultadoPdfViaticos {
  const {
    viaticos,
    proyectos,
    misiones = [],
    cargos = [],
    mesIso,
    fechaDesde,
    fechaHasta,
    proyectoIdFiltro = 'ALL',
    filtroCategoria = 'ALL',
    filtroEstado = 'ALL',
    empresaNombre,
    empresaRnc,
    moneda = 'RD$',
    fechaEmisionAST = formatSantoDomingoAST(new Date()),
    descargar = true,
    plantilla,
    modoImpresion,
    incluirCategorias = true,
    incluirProyectos = true,
    incluirDesgloseProyectoCategoria,
    incluirColaboradores = true,
    incluirMisiones = true,
    incluirDetalle = true,
    incluirObservaciones = true,
    incluirFirmas = true,
    firmaTecnico = null,
    firmaSupervisor = null,
    tituloDocumento,
    subtituloAlcance,
    destinatarioCorreo,
    autoPrint = false,
  } = params;

  const nombreEmpresaLimpio = (empresaNombre ?? '').trim();
  if (!nombreEmpresaLimpio) {
    throw new Error('Se requiere el nombre de la empresa emisora para generar el reporte PDF.');
  }

  const plantillaEfectiva = resolverPlantillaPdfViaticos(plantilla, modoImpresion);
  const defPlantilla =
    PLANTILLAS_PDF_VIATICOS.find((p) => p.id === plantillaEfectiva) ?? PLANTILLAS_PDF_VIATICOS[0];
  const esAhorroTinta = plantillaEfectiva === 'impresion_economica';
  const esPlantillaProyecto = plantillaEfectiva === 'resumen_por_proyecto';
  const esPlantillaAuditoria = plantillaEfectiva === 'auditoria_contable';
  const mostrarDesgloseProyCat =
    incluirDesgloseProyectoCategoria ?? esPlantillaProyecto;

  const consolidado = consolidarViaticosMensual({
    viaticos,
    proyectos,
    misiones,
    cargos,
    mesIso,
    fechaDesde,
    fechaHasta,
    proyectoIdFiltro,
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const proyectoSeleccionado =
    proyectoIdFiltro && proyectoIdFiltro !== 'ALL'
      ? proyectoIdFiltro === 'sin_asignar'
        ? { codigoContrato: 'SIN ASIGNAR', nombre: 'Gastos sin asignar a proyecto' }
        : proyectos.find((p) => p.id === proyectoIdFiltro)
      : undefined;

  const tituloEfectivo =
    tituloDocumento ||
    (esPlantillaProyecto
      ? 'REPORTE DE VIÁTICOS POR PROYECTO'
      : esPlantillaAuditoria
        ? 'AUDITORÍA CONTABLE DE VIÁTICOS'
        : 'RESUMEN DETALLADO DE VIÁTICOS');

  const textoFiltros = [
    `Cat.: ${filtroCategoria === 'ALL' ? 'Todas' : filtroCategoria}`,
    `Estado: ${filtroEstado === 'ALL' ? 'Todos' : ETIQUETA_ESTADO[filtroEstado]}`,
    proyectoSeleccionado ? `Proy.: ${proyectoSeleccionado.codigoContrato}` : 'Proy.: Todos',
  ].join(' · ');

  const subtituloEmpresa = empresaRnc
    ? `${nombreEmpresaLimpio} · RNC ${empresaRnc}`
    : nombreEmpresaLimpio;
  const alcanceBase = proyectoSeleccionado
    ? `${proyectoSeleccionado.codigoContrato} — ${proyectoSeleccionado.nombre}`
    : subtituloAlcance || `Plantilla: ${defPlantilla.nombre}`;
  const subtituloLinea2 = `${alcanceBase} · Período: ${consolidado.etiquetaPeriodo}`;

  const colorPrimario: [number, number, number] = esPlantillaProyecto
    ? COLOR_COBALT
    : esPlantillaAuditoria
      ? COLOR_CHARCOAL
      : COLOR_NAVY;
  const colorSecundario: [number, number, number] = esPlantillaProyecto
    ? COLOR_NAVY
    : esPlantillaAuditoria
      ? COLOR_SLATE
      : COLOR_BLUE;

  // ============================================================================
  // ENCABEZADO SEGÚN PLANTILLA PROFESIONAL
  // ============================================================================
  if (esAhorroTinta) {
    doc.setFillColor(255, 255, 255);
    doc.rect(marginX, 10, contentWidth, 21, 'F');
    doc.setDrawColor(...COLOR_NAVY);
    doc.setLineWidth(0.75);
    doc.line(marginX, 32, pageWidth - marginX, 32);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.25);
    doc.line(marginX, 33.2, pageWidth - marginX, 33.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(tituloEfectivo, marginX, 15.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLOR_DARK);
    doc.text(subtituloEmpresa, marginX, 21.5);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(subtituloLinea2, marginX, 26.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(`Emitido: ${fechaEmisionAST}`, pageWidth - marginX, 15.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(textoFiltros, pageWidth - marginX, 21.5, { align: 'right' });
    doc.text(
      `Comprobantes: ${consolidado.resumen.cantidadRegistros}`,
      pageWidth - marginX,
      26.8,
      { align: 'right' }
    );
  } else if (esPlantillaAuditoria) {
    doc.setFillColor(...COLOR_BG_SOFT);
    doc.setDrawColor(...COLOR_CHARCOAL);
    doc.setLineWidth(0.5);
    doc.rect(marginX, 10, contentWidth, 23, 'FD');
    doc.setFillColor(...COLOR_CHARCOAL);
    doc.rect(marginX, 10, 3, 23, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...COLOR_CHARCOAL);
    doc.text(tituloEfectivo, marginX + 6, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(...COLOR_DARK);
    doc.text(subtituloEmpresa, marginX + 6, 21.8);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(subtituloLinea2, marginX + 6, 27.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_CHARCOAL);
    doc.text(`Fecha emisión: ${fechaEmisionAST}`, pageWidth - marginX - 3, 16, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(textoFiltros, pageWidth - marginX - 3, 21.8, { align: 'right' });
    doc.text(
      `Registros auditados: ${consolidado.resumen.cantidadRegistros}`,
      pageWidth - marginX - 3,
      27.2,
      { align: 'right' }
    );
  } else {
    // Ejecutiva Corporativa o Rendición por Proyecto
    doc.setFillColor(...colorPrimario);
    doc.rect(0, 0, pageWidth, 29, 'F');
    doc.setFillColor(...colorSecundario);
    doc.rect(0, 29, pageWidth, 1.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(255, 255, 255);
    doc.text(tituloEfectivo, marginX, 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(226, 232, 240);
    doc.text(subtituloEmpresa, marginX, 17.5);
    doc.text(subtituloLinea2, marginX, 23);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(255, 255, 255);
    doc.text(`Emitido: ${fechaEmisionAST}`, pageWidth - marginX, 11.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(203, 213, 225);
    doc.text(textoFiltros, pageWidth - marginX, 17.5, { align: 'right' });
    doc.text(
      `Comprobantes: ${consolidado.resumen.cantidadRegistros} · Proyectos: ${consolidado.resumenProyectos.cantidadProyectos}`,
      pageWidth - marginX,
      23,
      { align: 'right' }
    );
  }

  // ============================================================================
  // TARJETAS KPI EJECUTIVAS / DE PROYECTO
  // ============================================================================
  let cursorY = esAhorroTinta || esPlantillaAuditoria ? 38 : 36;
  const cardGap = 3.5;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 19;

  const saldoLabel =
    consolidado.resumenProyectos.presupuestoTotalRD > 0
      ? `Saldo: ${formatRD(consolidado.resumenProyectos.saldoTotalRD, moneda)}`
      : `${consolidado.resumenProyectos.cantidadProyectos} proyecto(s) activo(s)`;

  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    color: [number, number, number];
  }> = esPlantillaProyecto
    ? [
        {
          label: 'Total imputado proyectos',
          value: formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda),
          sub: `${consolidado.resumenProyectos.cantidadProyectos} proyecto(s) · excl. rech.`,
          color: COLOR_COBALT,
        },
        {
          label: 'Presupuesto asignado',
          value: formatRD(consolidado.resumenProyectos.presupuestoTotalRD, moneda),
          sub: `${consolidado.resumenProyectos.proyectosExcedidos} excedido(s)`,
          color: COLOR_NAVY,
        },
        {
          label: 'Aprobado vs. pendiente',
          value: formatRD(consolidado.resumenProyectos.aprobadoTotalRD, moneda),
          sub: `Pend: ${formatRD(consolidado.resumenProyectos.pendienteTotalRD, moneda)}`,
          color: COLOR_GREEN,
        },
        {
          label: 'Saldo disponible neto',
          value: formatRD(consolidado.resumenProyectos.saldoTotalRD, moneda),
          sub:
            consolidado.resumenProyectos.saldoTotalRD < 0
              ? 'Excedido sobre presupuesto'
              : 'Dentro de presupuesto',
          color: consolidado.resumenProyectos.saldoTotalRD < 0 ? COLOR_RED : COLOR_GREEN,
        },
      ]
    : [
        {
          label: 'Aprobado empresa',
          value: formatRD(consolidado.resumen.aprobadoEmpresaRD, moneda),
          sub: `${consolidado.resumen.cantidadAprobados} aprob. · neto empresa`,
          color: esAhorroTinta ? COLOR_DARK : COLOR_GREEN,
        },
        {
          label: 'Pendiente revisión',
          value: formatRD(consolidado.resumen.pendienteRD, moneda),
          sub: `${consolidado.resumen.cantidadPendientes} comprobante(s)`,
          color: esAhorroTinta ? COLOR_DARK : COLOR_AMBER,
        },
        {
          label: 'Imputado a proyectos',
          value: formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda),
          sub: saldoLabel,
          color: esAhorroTinta ? COLOR_DARK : COLOR_COBALT,
        },
        {
          label: 'Total bruto + ITBIS',
          value: formatRD(consolidado.resumen.montoTotalRD, moneda),
          sub: `ITBIS: ${formatRD(consolidado.resumen.itbisTotalRD, moneda)}`,
          color: colorPrimario,
        },
      ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    if (esAhorroTinta) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...COLOR_SLATE);
    } else if (esPlantillaProyecto && idx === 0) {
      doc.setFillColor(...COLOR_BG_PROJECT);
      doc.setDrawColor(...COLOR_COBALT);
    } else {
      doc.setFillColor(...COLOR_BG_SOFT);
      doc.setDrawColor(...COLOR_BORDER);
    }
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cursorY, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(kpi.label, x + 2.6, cursorY + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.1);
    doc.setTextColor(...kpi.color);
    doc.text(kpi.value, x + 2.6, cursorY + 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(kpi.sub, x + 2.6, cursorY + 15.8);
  });

  cursorY += cardH + 8;

  const headStyles = esAhorroTinta
    ? {
        fillColor: COLOR_BG_ECO_HEAD,
        textColor: COLOR_NAVY,
        fontStyle: 'bold' as const,
        fontSize: 7.6,
        lineColor: COLOR_SLATE,
        lineWidth: 0.25,
      }
    : {
        fillColor: colorPrimario,
        textColor: [255, 255, 255] as [number, number, number],
        fontStyle: 'bold' as const,
        fontSize: 7.6,
      };

  const footStyles = {
    fillColor: esAhorroTinta ? ([255, 255, 255] as [number, number, number]) : COLOR_BG_SOFT,
    textColor: colorPrimario,
    fontStyle: 'bold' as const,
    fontSize: 7.8,
  };

  let sectionIndex = 1;

  // Helpers de render de secciones
  const renderTablaProyectos = () => {
    if (!incluirProyectos || consolidado.porProyecto.length === 0) return;

    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Totales e imputación por proyecto (excluye rechazados)`,
      cursorY,
      colorPrimario
    );
    sectionIndex += 1;

    const hayPresupuestos = consolidado.porProyecto.some((p) => p.presupuestoRD > 0);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 16, bottom: 18 },
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: 2.1,
        textColor: COLOR_DARK,
        lineColor: COLOR_BORDER,
        lineWidth: 0.2,
      },
      headStyles,
      footStyles,
      columnStyles: hayPresupuestos
        ? {
            0: { halign: 'left', cellWidth: 23 },
            1: { halign: 'left' },
            2: { halign: 'right', cellWidth: 11 },
            3: { halign: 'right', cellWidth: 24 },
            4: { halign: 'right', cellWidth: 23 },
            5: { halign: 'right', cellWidth: 22 },
            6: { halign: 'right', cellWidth: 24 },
            7: { halign: 'right', cellWidth: 14 },
            8: { halign: 'right', cellWidth: 24 },
          }
        : {
            0: { halign: 'left', cellWidth: 26 },
            1: { halign: 'left' },
            2: { halign: 'right', cellWidth: 14 },
            3: { halign: 'right', cellWidth: 28 },
            4: { halign: 'right', cellWidth: 28 },
            5: { halign: 'right', cellWidth: 30 },
          },
      head: hayPresupuestos
        ? [
            [
              'Contrato',
              'Proyecto',
              'Comp.',
              'Presupuesto',
              'Aprobado',
              'Pendiente',
              'Total imputado',
              '% Ejec.',
              'Saldo disp.',
            ],
          ]
        : [['Contrato', 'Proyecto', 'Comp.', 'Aprobado', 'Pendiente', 'Total imputado']],
      body: consolidado.porProyecto.map((p) =>
        hayPresupuestos
          ? [
              p.codigoContrato,
              p.nombre,
              String(p.cantidadComprobantes),
              p.proyectoId === 'sin_asignar' ? '—' : formatRD(p.presupuestoRD, moneda),
              formatRD(p.aprobadoEmpresaRD, moneda),
              formatRD(p.pendienteRD, moneda),
              formatRD(p.totalImputadoRD, moneda),
              p.porcentajeEjecucionPct !== null ? `${p.porcentajeEjecucionPct.toFixed(0)}%` : '—',
              p.proyectoId === 'sin_asignar'
                ? 'Sin asignar'
                : `${formatRD(p.saldoRD, moneda)}${p.excedido ? ' (!)' : ''}`,
            ]
          : [
              p.codigoContrato,
              p.nombre,
              String(p.cantidadComprobantes),
              formatRD(p.aprobadoEmpresaRD, moneda),
              formatRD(p.pendienteRD, moneda),
              formatRD(p.totalImputadoRD, moneda),
            ]
      ),
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hayPresupuestos && hookData.column.index === 8) {
          const item = consolidado.porProyecto[hookData.row.index];
          if (item && item.excedido && !esAhorroTinta) {
            hookData.cell.styles.textColor = COLOR_RED;
            hookData.cell.styles.fontStyle = 'bold';
          } else if (item && item.proyectoId !== 'sin_asignar' && item.presupuestoRD > 0 && !esAhorroTinta) {
            hookData.cell.styles.textColor = COLOR_GREEN;
            hookData.cell.styles.fontStyle = 'bold';
          }
        }
      },
      foot: [
        hayPresupuestos
          ? [
              'Total',
              `${consolidado.porProyecto.length} partida(s)`,
              String(
                consolidado.resumen.cantidadAprobados + consolidado.resumen.cantidadPendientes
              ),
              formatRD(consolidado.resumenProyectos.presupuestoTotalRD, moneda),
              formatRD(consolidado.resumenProyectos.aprobadoTotalRD, moneda),
              formatRD(consolidado.resumenProyectos.pendienteTotalRD, moneda),
              formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda),
              consolidado.resumenProyectos.presupuestoTotalRD > 0
                ? `${((consolidado.resumenProyectos.totalImputadoRD / consolidado.resumenProyectos.presupuestoTotalRD) * 100).toFixed(0)}%`
                : '—',
              formatRD(consolidado.resumenProyectos.saldoTotalRD, moneda),
            ]
          : [
              'Total',
              `${consolidado.porProyecto.length} partida(s)`,
              String(
                consolidado.resumen.cantidadAprobados + consolidado.resumen.cantidadPendientes
              ),
              formatRD(consolidado.resumenProyectos.aprobadoTotalRD, moneda),
              formatRD(consolidado.resumenProyectos.pendienteTotalRD, moneda),
              formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda),
            ],
      ],
    });
    cursorY = getLastY(doc, cursorY + 25) + 8;

    // Matriz secundaria por proyecto x categoría (cuando aplica)
    if (mostrarDesgloseProyCat && consolidado.porProyecto.length > 0) {
      cursorY = drawSectionHeading(
        doc,
        `${sectionIndex}. Distribución de gasto por categoría en cada proyecto`,
        cursorY,
        colorPrimario
      );
      sectionIndex += 1;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 16, bottom: 18 },
        theme: 'grid',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        styles: {
          font: 'helvetica',
          fontSize: 7.3,
          cellPadding: 1.9,
          textColor: COLOR_DARK,
          lineColor: COLOR_BORDER,
          lineWidth: 0.18,
        },
        headStyles,
        footStyles,
        columnStyles: {
          0: { halign: 'left', cellWidth: 24 },
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right', fontStyle: 'bold' },
        },
        head: [
          [
            'Contrato',
            ...CATEGORIAS_VIATICO.map((cat) => ETIQUETA_CATEGORIA_CORTA[cat]),
            'Total Proy.',
          ],
        ],
        body: consolidado.porProyecto.map((p) => [
          p.codigoContrato,
          ...CATEGORIAS_VIATICO.map((cat) => {
            const val = p.porCategoria[cat] ?? 0;
            return val > 0 ? formatRD(val, moneda) : '—';
          }),
          formatRD(p.totalImputadoRD, moneda),
        ]),
        foot: [
          [
            'Totales',
            ...CATEGORIAS_VIATICO.map((cat) => {
              const sum = consolidado.porProyecto.reduce(
                (acc, p) => acc + (p.porCategoria[cat] ?? 0),
                0
              );
              return sum > 0 ? formatRD(sum, moneda) : '—';
            }),
            formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda),
          ],
        ],
      });
      cursorY = getLastY(doc, cursorY + 25) + 8;
    }
  };

  const renderTablaCategorias = () => {
    if (!incluirCategorias || consolidado.porCategoria.length === 0) return;

    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Consolidado por categoría de gasto`,
      cursorY,
      colorPrimario
    );
    sectionIndex += 1;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 16, bottom: 18 },
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: COLOR_DARK,
        lineColor: COLOR_BORDER,
        lineWidth: 0.2,
      },
      headStyles,
      footStyles,
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
      head: [['Categoría', 'Reg.', 'ITBIS', 'Aprob. empresa', 'Pendiente', 'Rechazado', 'Total bruto']],
      body: consolidado.porCategoria.map((c) => [
        c.categoria,
        String(c.cantidad),
        formatRD(c.itbisRD, moneda),
        formatRD(c.aprobadoEmpresaRD, moneda),
        formatRD(c.pendienteRD, moneda),
        formatRD(c.rechazadoRD, moneda),
        formatRD(c.montoTotalRD, moneda),
      ]),
      foot: [
        [
          'Total general',
          String(consolidado.resumen.cantidadRegistros),
          formatRD(consolidado.resumen.itbisTotalRD, moneda),
          formatRD(consolidado.resumen.aprobadoEmpresaRD, moneda),
          formatRD(consolidado.resumen.pendienteRD, moneda),
          formatRD(consolidado.resumen.rechazadoRD, moneda),
          formatRD(consolidado.resumen.montoTotalRD, moneda),
        ],
      ],
    });
    cursorY = getLastY(doc, cursorY + 25) + 8;
  };

  const renderCuadreAuditoria = () => {
    if (!esPlantillaAuditoria) return;
    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Cuadre contable y control de conciliación`,
      cursorY,
      colorPrimario
    );
    sectionIndex += 1;

    const sinComprobante = consolidado.detalle.filter((d) => !d.tieneComprobante).length;
    const conNcf = consolidado.detalle.filter((d) => d.ncf !== '—').length;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 16, bottom: 18 },
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.1,
        textColor: COLOR_DARK,
        lineColor: COLOR_BORDER,
        lineWidth: 0.2,
      },
      headStyles,
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'right', cellWidth: 42, fontStyle: 'bold' },
        2: { halign: 'left', cellWidth: 68 },
      },
      head: [['Concepto de control contable', 'Monto / Conteo', 'Observación de auditoría']],
      body: [
        [
          'Total bruto reportado (todos los comprobantes)',
          formatRD(consolidado.resumen.montoTotalRD, moneda),
          `${consolidado.resumen.cantidadRegistros} registro(s) en el período`,
        ],
        [
          'Menos: comprobantes rechazados',
          formatRD(consolidado.resumen.rechazadoRD, moneda),
          `${consolidado.resumen.cantidadRechazados} excluido(s) de imputación a proyectos`,
        ],
        [
          'Menos: cargo al colaborador por excedentes',
          formatRD(consolidado.resumen.cargoColaboradorRD, moneda),
          'Descontado o no reembolsable por tope de misión',
        ],
        [
          'Total imputado a proyectos (aprobado + pendiente)',
          formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda),
          `Distribuido en ${consolidado.porProyecto.length} partida(s) de proyecto`,
        ],
        [
          'ITBIS fiscal acumulado / Comprobantes con NCF',
          `${formatRD(consolidado.resumen.itbisTotalRD, moneda)} (${conNcf})`,
          `${sinComprobante} comprobante(s) sin imagen adjunta`,
        ],
      ],
    });
    cursorY = getLastY(doc, cursorY + 25) + 8;
  };

  // Orden de secciones según plantilla:
  // "Rendición por Proyecto" y "Ejecutiva Corporativa" priorizan Totales por Proyecto arriba;
  // "Auditoría Contable" muestra Cuadre -> Totales por Proyecto -> Categorías.
  if (esPlantillaAuditoria) {
    renderCuadreAuditoria();
    renderTablaProyectos();
    renderTablaCategorias();
  } else if (esPlantillaProyecto) {
    renderTablaProyectos();
    renderTablaCategorias();
  } else {
    renderTablaProyectos();
    renderTablaCategorias();
  }

  // Rendición por colaborador
  if (incluirColaboradores && consolidado.porColaborador.length > 0) {
    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Rendición por colaborador`,
      cursorY,
      colorPrimario
    );
    sectionIndex += 1;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 16, bottom: 18 },
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: COLOR_DARK,
        lineColor: COLOR_BORDER,
        lineWidth: 0.2,
      },
      headStyles,
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'left' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
      head: [
        [
          'Colaborador',
          'Cargo',
          'Reg.',
          'Aprob. empresa',
          'Cargo colab.',
          'Pendiente',
          'Total reportado',
        ],
      ],
      body: consolidado.porColaborador.map((col) => [
        col.nombre,
        col.cargoEtiqueta,
        String(col.cantidad),
        formatRD(col.aprobadoEmpresaRD, moneda),
        formatRD(col.cargoColaboradorRD, moneda),
        formatRD(col.pendienteRD, moneda),
        formatRD(col.totalSolicitadoRD, moneda),
      ]),
    });
    cursorY = getLastY(doc, cursorY + 25) + 8;
  }

  // Desglose por misión (cuando existan misiones vinculadas)
  if (incluirMisiones && consolidado.porMision.length > 0) {
    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Desglose por misión operativa`,
      cursorY,
      colorPrimario
    );
    sectionIndex += 1;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 16, bottom: 18 },
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: COLOR_DARK,
        lineColor: COLOR_BORDER,
        lineWidth: 0.2,
      },
      headStyles,
      columnStyles: {
        0: { halign: 'left' },
        1: { halign: 'left' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
      head: [['Misión', 'Zona / Prov.', 'Reg.', 'Aprob. emp.', 'Cargo colab.', 'Pendiente', 'Total']],
      body: consolidado.porMision.map((m) => [
        m.nombre,
        m.zona !== '—' ? `${m.zona} · ${m.provincia}` : '—',
        String(m.cantidad),
        formatRD(m.aprobadoEmpresaRD, moneda),
        formatRD(m.cargoColaboradorRD, moneda),
        formatRD(m.pendienteRD, moneda),
        formatRD(m.totalSolicitadoRD, moneda),
      ]),
    });
    cursorY = getLastY(doc, cursorY + 25) + 8;
  }

  // Detalle cronológico de comprobantes
  if (incluirDetalle) {
    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Detalle cronológico de comprobantes (${consolidado.detalle.length})`,
      cursorY,
      colorPrimario
    );

    const detalleBody = consolidado.detalle.map((d) => {
      const comercioLineas = [d.comercio];
      if (d.ncf !== '—') comercioLineas.push(`NCF: ${d.ncf}`);
      comercioLineas.push(d.tieneComprobante ? 'Recibo: Adjunto' : 'Recibo: Sin foto');

      const catLineas = [d.categoria, d.metodo];
      if (typeof d.distanceKm === 'number') catLineas.push(`${d.distanceKm} km`);
      if (typeof d.galonesCargados === 'number') catLineas.push(`${d.galonesCargados} gal`);

      const proyLineas = [d.proyectosResumen];
      if (d.misionNombre) proyLineas.push(`Misión: ${d.misionNombre}`);
      if (incluirObservaciones && d.motivo && d.motivo !== '—') {
        proyLineas.push(`Obs: ${d.motivo}`);
      }
      if (
        incluirObservaciones &&
        typeof d.excedenteRD === 'number' &&
        d.excedenteRD > 0
      ) {
        proyLineas.push(
          `Excedente: ${formatRD(d.excedenteRD, moneda)}${
            d.decisionExcedente === 'cargo_colaborador' ? ' (Cargo colab.)' : ' (Cubre emp.)'
          }`
        );
      }

      let montoCol = formatRD(d.montoRD, moneda);
      if (typeof d.montoOriginalRD === 'number') {
        montoCol = `${formatRD(d.montoRD, moneda)}\n(de ${formatRD(d.montoOriginalRD, moneda)})`;
      } else if (d.estadoAprobacion === 'aprobado' && d.montoCargoColaboradorRD > 0) {
        montoCol = `${formatRD(d.montoRD, moneda)}\nEmp: ${formatRD(d.montoAprobadoEmpresaRD, moneda)}`;
      }

      return [
        `${d.fechaIso}\n${d.timestampAST.split(' ')[1] || ''}`.trim(),
        `${d.creadoPorNombre}\n(${d.cargoEtiqueta})`,
        comercioLineas.join('\n'),
        catLineas.join('\n'),
        proyLineas.join('\n'),
        formatRD(d.itbisRD, moneda),
        montoCol,
        ETIQUETA_ESTADO[d.estadoAprobacion],
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 16, bottom: 18 },
      theme: esAhorroTinta ? 'grid' : 'striped',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: {
        font: 'helvetica',
        fontSize: 7,
        cellPadding: 1.9,
        textColor: COLOR_DARK,
        lineColor: COLOR_BORDER,
        lineWidth: 0.18,
        overflow: 'linebreak',
      },
      headStyles: {
        ...headStyles,
        fontSize: 7.2,
      },
      alternateRowStyles: esAhorroTinta
        ? { fillColor: [255, 255, 255] }
        : { fillColor: COLOR_BG_SOFT },
      columnStyles: {
        0: { cellWidth: 18 },
        1: { cellWidth: 25 },
        2: { cellWidth: 32 },
        3: { cellWidth: 21 },
        4: { cellWidth: 'auto' },
        5: { halign: 'right', cellWidth: 17 },
        6: { halign: 'right', cellWidth: 21 },
        7: { cellWidth: 16 },
      },
      head: [['Fecha', 'Colaborador', 'Comercio / NCF', 'Categoría', 'Proyectos / Obs.', 'ITBIS', 'Monto', 'Estado']],
      body: detalleBody,
    });
    cursorY = getLastY(doc, cursorY + 30) + 12;
  }

  // Bloque de firmas de rendición administrativa (2 firmas estándar o 3 firmas en Auditoría Contable)
  if (incluirFirmas) {
    const tieneFirmasDigitales = Boolean(firmaTecnico?.imagenDataUrl || firmaSupervisor?.imagenDataUrl);
    cursorY = ensureSpace(doc, cursorY, tieneFirmasDigitales ? 34 : 26);
    const baseLineY = cursorY + (tieneFirmasDigitales ? 16 : 10);

    const drawFirmaBox = (
      x: number,
      width: number,
      titulo: string,
      subtituloDefault: string,
      firma?: FirmaDigitalViatico | null
    ) => {
      if (firma?.imagenDataUrl) {
        try {
          const imgW = Math.min(width - 6, 42);
          const imgH = 13.5;
          doc.addImage(firma.imagenDataUrl, 'PNG', x + 2, baseLineY - imgH - 1.5, imgW, imgH);
        } catch {
          // Mantener línea y texto si el runtime no decodifica la imagen
        }
      }
      doc.setDrawColor(...COLOR_SLATE);
      doc.setLineWidth(0.3);
      doc.line(x, baseLineY, x + width, baseLineY);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...colorPrimario);
      doc.text(titulo, x, baseLineY + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...COLOR_SLATE);
      const subText = firma?.firmanteNombre
        ? `${firma.firmanteNombre} · ${firma.firmadoEnAST}`
        : subtituloDefault;
      doc.text(subText, x, baseLineY + 8.3, { maxWidth: width });
    };

    if (esPlantillaAuditoria) {
      const gap = 8;
      const sigWidth = (contentWidth - gap * 2) / 3;
      const cargosFirma = [
        { titulo: 'Elaborado por', sub: 'Coordinación de Campo', firma: firmaTecnico },
        { titulo: 'Revisado contabilidad', sub: 'Auditoría Fiscal / NCF', firma: null },
        {
          titulo: 'Aprobado gerencia',
          sub: 'Dirección Administrativa',
          firma: firmaSupervisor,
        },
      ];
      cargosFirma.forEach((f, idx) => {
        const x = marginX + idx * (sigWidth + gap);
        drawFirmaBox(x, sigWidth, f.titulo, f.sub, f.firma);
      });
    } else {
      const sigWidth = (contentWidth - 16) / 2;
      drawFirmaBox(
        marginX,
        sigWidth,
        'Elaborado / Rendido por',
        'Coordinación Operativa / Campo',
        firmaTecnico
      );
      drawFirmaBox(
        marginX + sigWidth + 16,
        sigWidth,
        'Revisado y aprobado por',
        'Administración y Contabilidad',
        firmaSupervisor
      );
    }
  }

  // Numeración de páginas en pie de página
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(
      `${nombreEmpresaLimpio} · ${defPlantilla.nombre} (${consolidado.etiquetaPeriodo})`,
      marginX,
      pageHeight - 8
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  const desdeLimpia = (fechaDesde ?? '').trim();
  const hastaLimpia = (fechaHasta ?? '').trim();
  const slugMes =
    desdeLimpia || hastaLimpia
      ? `${desdeLimpia || 'inicio'}_a_${hastaLimpia || 'hoy'}`
      : mesIso && mesIso !== 'ALL'
        ? mesIso
        : 'todos_los_meses';
  const fileName = proyectoSeleccionado
    ? `reporte_viaticos_proyecto_${sanitizeSlug(proyectoSeleccionado.codigoContrato)}_${slugMes}.pdf`
    : `reporte_consolidado_viaticos_${slugMes}.pdf`;

  const alcanceFiltroLabel = [
    proyectoSeleccionado ? `Proyecto: ${proyectoSeleccionado.codigoContrato}` : '',
    subtituloAlcance || '',
    textoFiltros,
  ]
    .filter(Boolean)
    .join(' · ');

  const emailSummary = generarResumenCorreoViaticos({
    consolidado,
    empresaNombre: nombreEmpresaLimpio,
    empresaRnc,
    moneda,
    fileName,
    destinatario: destinatarioCorreo,
    filtrosEtiqueta: alcanceFiltroLabel,
  });

  if (autoPrint) {
    doc.autoPrint();
  }

  if (descargar) {
    doc.save(fileName);
  }

  return { doc, fileName, plantilla: plantillaEfectiva, consolidado, emailSummary };
}
