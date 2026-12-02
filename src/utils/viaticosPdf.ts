import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  consolidarViaticosMensual,
  generarResumenCorreoViaticos,
  type ConsolidadoViaticosMensual,
  type ResumenCorreoViaticos,
} from '../domain';
import type {
  CargoConfig,
  CategoriaViatico,
  EstadoAprobacionViatico,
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

export interface GenerarPdfViaticosParams {
  viaticos: Viatico[];
  proyectos: Array<Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre'>>;
  misiones?: Array<Pick<Mision, 'id' | 'nombre' | 'zona' | 'provincia'>>;
  cargos?: CargoConfig[];
  mesIso: string;
  filtroCategoria?: CategoriaViatico | 'ALL';
  filtroEstado?: EstadoAprobacionViatico | 'ALL';
  empresaNombre: string;
  empresaRnc?: string;
  moneda?: string;
  fechaEmisionAST?: string;
  descargar?: boolean;
  modoImpresion?: ModoImpresionPdf;
  incluirCategorias?: boolean;
  incluirProyectos?: boolean;
  incluirColaboradores?: boolean;
  incluirMisiones?: boolean;
  incluirDetalle?: boolean;
  incluirObservaciones?: boolean;
  incluirFirmas?: boolean;
  tituloDocumento?: string;
  subtituloAlcance?: string;
  destinatarioCorreo?: string;
  autoPrint?: boolean;
}

export interface ResultadoPdfViaticos {
  doc: jsPDF;
  fileName: string;
  consolidado: ConsolidadoViaticosMensual;
  emailSummary: ResumenCorreoViaticos;
}

const COLOR_NAVY: [number, number, number] = [15, 41, 66];
const COLOR_BLUE: [number, number, number] = [2, 132, 199];
const COLOR_SLATE: [number, number, number] = [71, 85, 105];
const COLOR_DARK: [number, number, number] = [13, 28, 47];
const COLOR_BORDER: [number, number, number] = [203, 213, 225];
const COLOR_BG_SOFT: [number, number, number] = [248, 250, 252];
const COLOR_BG_ECO_HEAD: [number, number, number] = [241, 245, 249];
const COLOR_GREEN: [number, number, number] = [21, 128, 61];
const COLOR_RED: [number, number, number] = [220, 38, 38];

const ETIQUETA_ESTADO: Record<EstadoAprobacionViatico, string> = {
  aprobado: 'Aprobado',
  pendiente: 'Pendiente',
  rechazado: 'Rechazado',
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

function drawSectionHeading(doc: jsPDF, title: string, y: number): number {
  const nextY = ensureSpace(doc, y, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLOR_NAVY);
  doc.text(title, 14, nextY);
  doc.setDrawColor(...COLOR_BORDER);
  doc.setLineWidth(0.35);
  doc.line(14, nextY + 2, doc.internal.pageSize.getWidth() - 14, nextY + 2);
  return nextY + 5.5;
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
    filtroCategoria = 'ALL',
    filtroEstado = 'ALL',
    empresaNombre,
    empresaRnc,
    moneda = 'RD$',
    fechaEmisionAST = formatSantoDomingoAST(new Date()),
    descargar = true,
    modoImpresion = 'corporativo',
    incluirCategorias = true,
    incluirProyectos = true,
    incluirColaboradores = true,
    incluirMisiones = true,
    incluirDetalle = true,
    incluirObservaciones = true,
    incluirFirmas = true,
    tituloDocumento = 'RESUMEN DETALLADO DE VIÁTICOS',
    subtituloAlcance,
    destinatarioCorreo,
    autoPrint = false,
  } = params;

  const nombreEmpresaLimpio = (empresaNombre ?? '').trim();
  if (!nombreEmpresaLimpio) {
    throw new Error('Se requiere el nombre de la empresa emisora para generar el reporte PDF.');
  }

  const esAhorroTinta = modoImpresion === 'ahorro_tinta';

  const consolidado = consolidarViaticosMensual({
    viaticos,
    proyectos,
    misiones,
    cargos,
    mesIso,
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

  const textoFiltros = [
    `Categoría: ${filtroCategoria === 'ALL' ? 'Todas' : filtroCategoria}`,
    `Estado: ${filtroEstado === 'ALL' ? 'Todos' : ETIQUETA_ESTADO[filtroEstado]}`,
  ].join(' · ');

  const subtituloEmpresa = empresaRnc
    ? `${nombreEmpresaLimpio} · RNC ${empresaRnc}`
    : nombreEmpresaLimpio;
  const subtituloLinea2 = subtituloAlcance
    ? `${subtituloAlcance} · Período: ${consolidado.etiquetaPeriodo}`
    : `Rendición administrativa · Período: ${consolidado.etiquetaPeriodo}`;

  // Encabezado (Corporativo o Económico para impresión B/N)
  if (esAhorroTinta) {
    doc.setFillColor(255, 255, 255);
    doc.rect(marginX, 10, contentWidth, 20, 'F');
    doc.setDrawColor(...COLOR_NAVY);
    doc.setLineWidth(0.7);
    doc.line(marginX, 31, pageWidth - marginX, 31);
    doc.setDrawColor(...COLOR_BORDER);
    doc.setLineWidth(0.25);
    doc.line(marginX, 32.2, pageWidth - marginX, 32.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(tituloDocumento, marginX, 15.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLOR_DARK);
    doc.text(subtituloEmpresa, marginX, 21.5);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(subtituloLinea2, marginX, 26.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...COLOR_NAVY);
    doc.text(`Emitido: ${fechaEmisionAST}`, pageWidth - marginX, 15.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(textoFiltros, pageWidth - marginX, 21.5, { align: 'right' });
    doc.text(
      `Comprobantes: ${consolidado.resumen.cantidadRegistros}`,
      pageWidth - marginX,
      26.5,
      { align: 'right' }
    );
  } else {
    doc.setFillColor(...COLOR_NAVY);
    doc.rect(0, 0, pageWidth, 28, 'F');
    doc.setFillColor(...COLOR_BLUE);
    doc.rect(0, 28, pageWidth, 1.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(255, 255, 255);
    doc.text(tituloDocumento, marginX, 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(226, 232, 240);
    doc.text(subtituloEmpresa, marginX, 17.5);
    doc.text(subtituloLinea2, marginX, 22.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`Emitido: ${fechaEmisionAST}`, pageWidth - marginX, 11.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(textoFiltros, pageWidth - marginX, 17.5, { align: 'right' });
    doc.text(
      `Comprobantes incluidos: ${consolidado.resumen.cantidadRegistros}`,
      pageWidth - marginX,
      22.5,
      { align: 'right' }
    );
  }

  // Tarjetas resumen ejecutivas
  let cursorY = esAhorroTinta ? 37 : 35;
  const cardGap = 3.5;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 18.5;

  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    color: [number, number, number];
  }> = [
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
      color: esAhorroTinta ? COLOR_DARK : COLOR_BLUE,
    },
    {
      label: 'Cargo colab. / Rech.',
      value: formatRD(
        consolidado.resumen.cargoColaboradorRD + consolidado.resumen.rechazadoRD,
        moneda
      ),
      sub: `Colab: ${formatRD(consolidado.resumen.cargoColaboradorRD, moneda)} · ${consolidado.resumen.cantidadRechazados} rech.`,
      color: esAhorroTinta ? COLOR_DARK : COLOR_RED,
    },
    {
      label: 'Total bruto + ITBIS',
      value: formatRD(consolidado.resumen.montoTotalRD, moneda),
      sub: `ITBIS: ${formatRD(consolidado.resumen.itbisTotalRD, moneda)}`,
      color: COLOR_NAVY,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    if (esAhorroTinta) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...COLOR_SLATE);
    } else {
      doc.setFillColor(...COLOR_BG_SOFT);
      doc.setDrawColor(...COLOR_BORDER);
    }
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cursorY, cardW, cardH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(kpi.label, x + 2.8, cursorY + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...kpi.color);
    doc.text(kpi.value, x + 2.8, cursorY + 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(kpi.sub, x + 2.8, cursorY + 15.6);
  });

  cursorY += cardH + 8;

  const headStyles = esAhorroTinta
    ? {
        fillColor: COLOR_BG_ECO_HEAD,
        textColor: COLOR_NAVY,
        fontStyle: 'bold' as const,
        fontSize: 7.8,
        lineColor: COLOR_SLATE,
        lineWidth: 0.25,
      }
    : {
        fillColor: COLOR_NAVY,
        textColor: [255, 255, 255] as [number, number, number],
        fontStyle: 'bold' as const,
        fontSize: 7.8,
      };

  const footStyles = {
    fillColor: esAhorroTinta ? [255, 255, 255] as [number, number, number] : COLOR_BG_SOFT,
    textColor: COLOR_NAVY,
    fontStyle: 'bold' as const,
    fontSize: 8,
  };

  let sectionIndex = 1;

  // 1. Resumen por categoría
  if (incluirCategorias && consolidado.porCategoria.length > 0) {
    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Consolidado por categoría de gasto`,
      cursorY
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
  }

  // 2. Imputación por proyecto
  if (incluirProyectos && consolidado.porProyecto.length > 0) {
    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Imputación consolidada por proyecto (excluye rechazados)`,
      cursorY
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
        0: { halign: 'left', cellWidth: 28 },
        1: { halign: 'left' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      head: [['Contrato', 'Proyecto', 'Aprobado', 'Pendiente', 'Total imputado']],
      body: consolidado.porProyecto.map((p) => [
        p.codigoContrato,
        p.nombre,
        formatRD(p.aprobadoEmpresaRD, moneda),
        formatRD(p.pendienteRD, moneda),
        formatRD(p.totalImputadoRD, moneda),
      ]),
      foot: [
        [
          'Total',
          `${consolidado.porProyecto.length} proyecto(s) / partida(s)`,
          formatRD(
            consolidado.porProyecto.reduce((s, p) => s + p.aprobadoEmpresaRD, 0),
            moneda
          ),
          formatRD(
            consolidado.porProyecto.reduce((s, p) => s + p.pendienteRD, 0),
            moneda
          ),
          formatRD(
            consolidado.porProyecto.reduce((s, p) => s + p.totalImputadoRD, 0),
            moneda
          ),
        ],
      ],
    });
    cursorY = getLastY(doc, cursorY + 25) + 8;
  }

  // 3. Rendición por colaborador
  if (incluirColaboradores && consolidado.porColaborador.length > 0) {
    cursorY = drawSectionHeading(doc, `${sectionIndex}. Rendición por colaborador`, cursorY);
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

  // 4. Desglose por misión (cuando existan misiones vinculadas)
  if (incluirMisiones && consolidado.porMision.length > 0) {
    cursorY = drawSectionHeading(doc, `${sectionIndex}. Desglose por misión operativa`, cursorY);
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

  // 5. Detalle cronológico de comprobantes
  if (incluirDetalle) {
    cursorY = drawSectionHeading(
      doc,
      `${sectionIndex}. Detalle cronológico de comprobantes (${consolidado.detalle.length})`,
      cursorY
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

      const montoCol =
        d.estadoAprobacion === 'aprobado' && d.montoCargoColaboradorRD > 0
          ? `${formatRD(d.montoRD, moneda)}\nEmp: ${formatRD(d.montoAprobadoEmpresaRD, moneda)}`
          : formatRD(d.montoRD, moneda);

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

  // Bloque de firmas de rendición administrativa
  if (incluirFirmas) {
    cursorY = ensureSpace(doc, cursorY, 26);
    const sigWidth = (contentWidth - 16) / 2;
    doc.setDrawColor(...COLOR_SLATE);
    doc.setLineWidth(0.3);
    doc.line(marginX, cursorY + 10, marginX + sigWidth, cursorY + 10);
    doc.line(marginX + sigWidth + 16, cursorY + 10, pageWidth - marginX, cursorY + 10);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_NAVY);
    doc.text('Elaborado / Rendido por', marginX, cursorY + 14.5);
    doc.text('Revisado y aprobado por', marginX + sigWidth + 16, cursorY + 14.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...COLOR_SLATE);
    doc.text('Coordinación Operativa / Campo', marginX, cursorY + 18.5);
    doc.text('Administración y Contabilidad', marginX + sigWidth + 16, cursorY + 18.5);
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
      `${nombreEmpresaLimpio} · Resumen de viáticos (${consolidado.etiquetaPeriodo})`,
      marginX,
      pageHeight - 8
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  const slugMes = mesIso && mesIso !== 'ALL' ? mesIso : 'todos_los_meses';
  const fileName = `reporte_consolidado_viaticos_${slugMes}.pdf`;

  const emailSummary = generarResumenCorreoViaticos({
    consolidado,
    empresaNombre: nombreEmpresaLimpio,
    empresaRnc,
    moneda,
    fileName,
    destinatario: destinatarioCorreo,
    filtrosEtiqueta: subtituloAlcance ? `${subtituloAlcance} · ${textoFiltros}` : textoFiltros,
  });

  if (autoPrint) {
    doc.autoPrint();
  }

  if (descargar) {
    doc.save(fileName);
  }

  return { doc, fileName, consolidado, emailSummary };
}
