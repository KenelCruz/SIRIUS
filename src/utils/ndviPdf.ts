import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  interpretarNdvi,
  type VistaClienteNdviLectura,
} from '../domain';
import type { AnalisisSatelitalParcela, AreaUnit } from '../types/domain';
import {
  formatArea,
  formatPerimeter,
  formatSantoDomingoAST,
} from './geodesy';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY?: number;
  };
};

export interface ParcelaMetaPdf {
  codigoParcela?: string;
  nombre?: string;
  ubicacion?: string;
  provincia?: string;
  totalAreaM2?: number;
  totalPerimeterM?: number;
  centroid?: {
    lat?: number;
    lon?: number;
    easting?: number;
    northing?: number;
    zone?: string;
  };
}

export interface GenerarPdfReporteNdviParams {
  proyectoNombre: string;
  codigoContrato: string;
  clienteNombre?: string;
  clienteRnc?: string;
  empresaNombre: string;
  empresaRnc?: string;
  empresaTelefono?: string;
  parcela?: ParcelaMetaPdf;
  areaUnit?: AreaUnit;
  analisisActual: AnalisisSatelitalParcela | VistaClienteNdviLectura;
  historial: Array<AnalisisSatelitalParcela | VistaClienteNdviLectura>;
  tendenciaResumen?: string;
  deltaNdvi?: number | null;
  descargar?: boolean;
}

function sanitizeFileSegment(raw: string): string {
  return (raw || 'parcela')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'parcela';
}

export function descargarPdfBytes(bytes: Uint8Array, fileName: string): void {
  const safeBuffer = new Uint8Array(bytes.byteLength);
  safeBuffer.set(bytes);
  const blob = new Blob([safeBuffer.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function generarPdfReporteNdvi(params: GenerarPdfReporteNdviParams): {
  bytes: Uint8Array;
  fileName: string;
} {
  const {
    proyectoNombre,
    codigoContrato,
    clienteNombre,
    clienteRnc,
    empresaNombre,
    empresaRnc,
    empresaTelefono,
    parcela,
    areaUnit = 'tareas',
    analisisActual,
    historial,
    tendenciaResumen,
    deltaNdvi,
    descargar = false,
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  }) as JsPdfWithAutoTable;

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const ahoraAst = formatSantoDomingoAST(new Date());

  // Encabezado corporativo
  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFillColor(2, 132, 199);
  doc.rect(0, 28, pageW, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('REPORTE TÉCNICO SATELITAL NDVI', marginX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(186, 230, 253);
  doc.text(
    `${empresaNombre}${empresaRnc ? ` · RNC ${empresaRnc}` : ''}${
      empresaTelefono ? ` · Tel. ${empresaTelefono}` : ''
    }`,
    marginX,
    18
  );
  doc.text(
    `Fuente: Sentinel-2 L2A (máscara de nubes SCL < 20%) · Emitido ${ahoraAst}`,
    marginX,
    23.5
  );

  doc.setFont('courier', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(codigoContrato || 'S/N', pageW - marginX, 12, { align: 'right' });

  let cursorY = 35;

  // Bloque de proyecto y parcela
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, cursorY, contentW, 28, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 41, 66);
  doc.text(`Proyecto: ${proyectoNombre}`, marginX + 4, cursorY + 6.5, {
    maxWidth: contentW * 0.56,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Cliente: ${clienteNombre || 'Contratante'}${clienteRnc ? ` · RNC ${clienteRnc}` : ''}`,
    marginX + 4,
    cursorY + 12.5,
    { maxWidth: contentW * 0.56 }
  );

  const parcelaDesc = parcela?.codigoParcela
    ? `${parcela.codigoParcela} — ${parcela.nombre || 'Parcela'}`
    : analisisActual.parcelaCodigo || analisisActual.parcelaNombre || analisisActual.parcelaId;
  doc.text(`Parcela: ${parcelaDesc}`, marginX + 4, cursorY + 18.2, {
    maxWidth: contentW * 0.56,
  });

  const ubicDesc = [parcela?.provincia, parcela?.ubicacion].filter(Boolean).join(' · ');
  if (ubicDesc) {
    doc.text(`Ubicación: ${ubicDesc}`, marginX + 4, cursorY + 23.8, {
      maxWidth: contentW * 0.56,
    });
  }

  // Métricas geodésicas a la derecha del bloque
  const rightColX = marginX + contentW * 0.62;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(2, 132, 199);
  doc.text('DATOS GEODÉSICOS', rightColX, cursorY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(15, 41, 66);
  const areaTxt =
    typeof parcela?.totalAreaM2 === 'number' && parcela.totalAreaM2 > 0
      ? `${formatArea(parcela.totalAreaM2, areaUnit)} (${(parcela.totalAreaM2 / 10000).toFixed(2)} ha)`
      : 'No especificada';
  doc.text(`Superficie: ${areaTxt}`, rightColX, cursorY + 12.5);

  const perimTxt =
    typeof parcela?.totalPerimeterM === 'number' && parcela.totalPerimeterM > 0
      ? formatPerimeter(parcela.totalPerimeterM)
      : 'N/D';
  doc.text(`Perímetro: ${perimTxt}`, rightColX, cursorY + 18.2);

  if (
    parcela?.centroid &&
    typeof parcela.centroid.easting === 'number' &&
    typeof parcela.centroid.northing === 'number'
  ) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.6);
    doc.text(
      `Centroide UTM ${parcela.centroid.zone || '19Q'}: ${parcela.centroid.easting.toFixed(0)}E ${parcela.centroid.northing.toFixed(0)}N`,
      rightColX,
      cursorY + 23.8
    );
  }

  cursorY += 34;

  // 4 Tarjetas KPI del último análisis NDVI
  const interp = interpretarNdvi(analisisActual.ndviPromedio);
  const kpiW = (contentW - 9) / 4;
  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    accentRgb: [number, number, number];
  }> = [
    {
      label: 'NDVI Promedio',
      value: analisisActual.ndviPromedio.toFixed(2),
      sub: interp.etiqueta,
      accentRgb:
        interp.clasificacion === 'vegetacion_densa'
          ? [21, 128, 61]
          : interp.clasificacion === 'vegetacion_escasa'
          ? [101, 163, 13]
          : [180, 83, 9],
    },
    {
      label: 'Rango Observado',
      value: `${analisisActual.ndviMinimo.toFixed(2)} – ${analisisActual.ndviMaximo.toFixed(2)}`,
      sub: 'Mínimo a máximo',
      accentRgb: [15, 41, 66],
    },
    {
      label: 'Escena Satelital',
      value: analisisActual.fechaImagen,
      sub: `${analisisActual.fechaInicio} a ${analisisActual.fechaFin}`,
      accentRgb: [2, 132, 199],
    },
    {
      label: 'Nubosidad / Variación',
      value: `${analisisActual.porcentajeNubes.toFixed(1)}% nubes`,
      sub:
        deltaNdvi !== null && deltaNdvi !== undefined
          ? `Delta: ${deltaNdvi >= 0 ? '+' : ''}${deltaNdvi.toFixed(2)} pts`
          : 'Lectura base',
      accentRgb:
        deltaNdvi !== null && deltaNdvi !== undefined && deltaNdvi < -0.03
          ? [180, 83, 9]
          : [21, 128, 61],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, cursorY, kpiW, 21, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.label.toUpperCase(), x + 3, cursorY + 5.2);

    doc.setFont('courier', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...kpi.accentRgb);
    doc.text(kpi.value, x + 3, cursorY + 12.2, { maxWidth: kpiW - 6 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub, x + 3, cursorY + 17.5, { maxWidth: kpiW - 6 });
  });

  cursorY += 27;

  // Diagnóstico agronómico y miniatura opcional
  const tieneMiniatura = Boolean(
    analisisActual.miniaturaDataUrl &&
      analisisActual.miniaturaDataUrl.startsWith('data:image/')
  );
  const diagHeight = tieneMiniatura ? 36 : 20;

  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(186, 230, 253);
  doc.roundedRect(marginX, cursorY, contentW, diagHeight, 2, 2, 'FD');

  let diagTextX = marginX + 4;
  let diagTextW = contentW - 8;

  if (tieneMiniatura && analisisActual.miniaturaDataUrl) {
    try {
      const fmt = analisisActual.miniaturaDataUrl.includes('image/png')
        ? 'PNG'
        : 'JPEG';
      doc.addImage(
        analisisActual.miniaturaDataUrl,
        fmt,
        marginX + 3.5,
        cursorY + 3,
        42,
        30
      );
      diagTextX = marginX + 49;
      diagTextW = contentW - 53;
    } catch {
      // Si falla la decodificación de imagen, mantener texto completo
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 41, 66);
  doc.text('Interpretación técnica y tendencia multitemporal', diagTextX, cursorY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const resumenTexto = [
    interp.descripcion,
    tendenciaResumen || '',
  ]
    .filter(Boolean)
    .join(' ');
  const lines = doc.splitTextToSize(resumenTexto, diagTextW);
  doc.text(lines.slice(0, 4), diagTextX, cursorY + 12);

  cursorY += diagHeight + 6;

  // Tabla histórica multitemporal
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 41, 66);
  doc.text(
    `Serie Histórica de Lecturas NDVI (${historial.length} ${
      historial.length === 1 ? 'registro' : 'registros'
    })`,
    marginX,
    cursorY
  );
  cursorY += 3;

  const serieOrdenada = [...historial].sort((a, b) =>
    a.fechaImagen.localeCompare(b.fechaImagen)
  );
  const rows = serieOrdenada.map((item, idx) => {
    const prev = idx > 0 ? serieOrdenada[idx - 1] : null;
    const diff = prev ? item.ndviPromedio - prev.ndviPromedio : null;
    return [
      item.fechaImagen,
      `${item.fechaInicio} → ${item.fechaFin}`,
      item.parcelaCodigo || item.parcelaId,
      item.ndviPromedio.toFixed(2),
      `${item.ndviMinimo.toFixed(2)} – ${item.ndviMaximo.toFixed(2)}`,
      `${item.porcentajeNubes.toFixed(1)}%`,
      item.etiquetaClasificacion,
      diff === null ? 'Base' : `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}`,
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      [
        'Fecha Imagen',
        'Ventana Analizada',
        'Parcela',
        'NDVI Prom.',
        'Rango Mín–Máx',
        'Nubes',
        'Clasificación',
        'Delta',
      ],
    ],
    body: rows.length > 0 ? rows : [
      [
        analisisActual.fechaImagen,
        `${analisisActual.fechaInicio} → ${analisisActual.fechaFin}`,
        analisisActual.parcelaCodigo || analisisActual.parcelaId,
        analisisActual.ndviPromedio.toFixed(2),
        `${analisisActual.ndviMinimo.toFixed(2)} – ${analisisActual.ndviMaximo.toFixed(2)}`,
        `${analisisActual.porcentajeNubes.toFixed(1)}%`,
        analisisActual.etiquetaClasificacion,
        'Base',
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 22 },
      3: { halign: 'right', font: 'courier', fontStyle: 'bold' },
      4: { halign: 'center', font: 'courier' },
      5: { halign: 'right', font: 'courier' },
      7: { halign: 'right', font: 'courier' },
    },
  });

  const finalY = doc.lastAutoTable?.finalY ?? cursorY + 25;
  const legendY = Math.min(pageH - 28, finalY + 7);

  // Leyenda de referencia
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, legendY, contentW, 14, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 41, 66);
  doc.text('Escala de referencia NDVI:', marginX + 3.5, legendY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    '• < 0.20: Suelo desnudo / área construida / agua   • 0.20 a 0.50: Vegetación escasa o cultivo temprano   • > 0.50: Vegetación densa y vigorosa',
    marginX + 3.5,
    legendY + 10.5
  );

  // Paginación y pie de página
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${empresaNombre} · Reporte Técnico Satelital NDVI · ${codigoContrato || proyectoNombre}`,
      marginX,
      pageH - 8
    );
    doc.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 8, {
      align: 'right',
    });
  }

  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const fileName = `Reporte_NDVI_${sanitizeFileSegment(
    codigoContrato || proyectoNombre
  )}_${analisisActual.fechaImagen}.pdf`;

  if (descargar) {
    descargarPdfBytes(bytes, fileName);
  }

  return { bytes, fileName };
}
