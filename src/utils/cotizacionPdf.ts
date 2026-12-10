import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { VistaClienteCotizacion } from '../domain';
import { formatRD, formatSantoDomingoAST } from './geodesy';
import { descargarPdfBytes } from './ndviPdf';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY?: number;
  };
};

export function generarPdfCotizacionCliente(
  vista: VistaClienteCotizacion,
  descargar: boolean = true
): { bytes: Uint8Array; fileName: string } {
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

  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, pageW, 27, 'F');
  doc.setFillColor(2, 132, 199);
  doc.rect(0, 27, pageW, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('COTIZACIÓN DE SERVICIOS', marginX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(186, 230, 253);
  doc.text(
    `${vista.empresa.nombre} · RNC ${vista.empresa.rnc}${
      vista.empresa.telefonoContacto ? ` · Tel. ${vista.empresa.telefonoContacto}` : ''
    }`,
    marginX,
    18
  );
  doc.text(`Fecha de emisión: ${vista.fechaEmision} · Generado: ${ahoraAst}`, marginX, 23);

  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(vista.proyecto.codigoContrato, pageW - marginX, 12, { align: 'right' });

  let cursorY = 35;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, cursorY, contentW, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 41, 66);
  doc.text(`Proyecto: ${vista.proyecto.nombre}`, marginX + 4, cursorY + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Cliente: ${vista.cliente.nombre}${vista.cliente.rnc ? ` · RNC ${vista.cliente.rnc}` : ''}`,
    marginX + 4,
    cursorY + 13.5
  );
  doc.text(
    `Condiciones de pago: ${vista.proyecto.condicionesPago || 'Según acuerdo contractual vigente'}`,
    marginX + 4,
    cursorY + 19.5
  );

  cursorY += 30;

  const bodyRows =
    vista.servicios.length > 0
      ? vista.servicios.map((s, idx) => [String(idx + 1), s.nombre, formatRD(s.cotizacionRD)])
      : [['1', 'Resumen consolidado de servicios del proyecto', formatRD(vista.valorTotalRD)]];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['#', 'Concepto / Servicio', 'Valor Cotizado']],
    body: bodyRows,
    foot: [['', 'TOTAL COTIZADO', formatRD(vista.valorTotalRD)]],
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 41, 66],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12 },
      2: { halign: 'right', font: 'courier', fontStyle: 'bold', cellWidth: 42 },
    },
  });

  let afterTableY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 8;

  if (vista.respuestaCliente && afterTableY < pageH - 55) {
    const resp = vista.respuestaCliente;
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(marginX, afterTableY, contentW, 34, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(21, 128, 61);
    doc.text(
      resp.decision === 'aprobado'
        ? 'COTIZACIÓN APROBADA DIGITALMENTE POR EL CLIENTE'
        : 'OBSERVACIONES REGISTRADAS POR EL CLIENTE',
      marginX + 4,
      afterTableY + 6.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 41, 66);
    doc.text(
      `Firmante: ${resp.nombreFirmante}${resp.cargoORelacion ? ` (${resp.cargoORelacion})` : ''} · ${resp.fechaAST}`,
      marginX + 4,
      afterTableY + 12.5
    );
    if (resp.comentario) {
      doc.text(`Comentario: ${resp.comentario}`, marginX + 4, afterTableY + 18.5, {
        maxWidth: contentW - 58,
      });
    }
    if (resp.firmaDataUrl && resp.firmaDataUrl.startsWith('data:image/')) {
      try {
        doc.addImage(
          resp.firmaDataUrl,
          'PNG',
          marginX + contentW - 48,
          afterTableY + 5,
          42,
          22
        );
      } catch {
        // omit if image decode fails
      }
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${vista.empresa.nombre} · Cotización ${vista.proyecto.codigoContrato}`,
      marginX,
      pageH - 8
    );
    doc.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 8, {
      align: 'right',
    });
  }

  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const cleanCode = (vista.proyecto.codigoContrato || vista.proyecto.nombre)
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .slice(0, 35);
  const fileName = `Cotizacion_${cleanCode || 'Sirius'}_${vista.fechaEmision}.pdf`;

  if (descargar) {
    descargarPdfBytes(bytes, fileName);
  }

  return { bytes, fileName };
}
