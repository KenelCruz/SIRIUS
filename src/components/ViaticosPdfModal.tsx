import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Mail,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type {
  CargoConfig,
  CategoriaViatico,
  EstadoAprobacionViatico,
  Mision,
  Proyecto,
  Viatico,
} from '../types/domain';
import { formatRD, formatSantoDomingoAST } from '../utils/geodesy';
import {
  generarPdfReporteViaticosMensual,
  type ModoImpresionPdf,
} from '../utils/viaticosPdf';

interface ViaticosPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  viaticosFiltrados: Viatico[];
  viaticosTodos: Viatico[];
  proyectos: Array<Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre'>>;
  misiones?: Array<Pick<Mision, 'id' | 'nombre' | 'zona' | 'provincia'>>;
  cargos?: CargoConfig[];
  mesIsoInicial?: string;
  filtroCategoriaInicial?: CategoriaViatico | 'ALL';
  filtroEstadoInicial?: EstadoAprobacionViatico | 'ALL';
  empresaNombre?: string;
  empresaRnc?: string;
  moneda?: string;
  alcanceTecnico?: boolean;
  usuarioNombre?: string;
  onExportSuccess?: (mensaje: string) => void;
}

const ETIQUETA_ESTADO_SIMPLE: Record<EstadoAprobacionViatico, string> = {
  aprobado: 'Aprobado',
  pendiente: 'Pendiente',
  rechazado: 'Rechazado',
};

export const ViaticosPdfModal: React.FC<ViaticosPdfModalProps> = ({
  isOpen,
  onClose,
  viaticosFiltrados,
  viaticosTodos,
  proyectos,
  misiones = [],
  cargos = [],
  mesIsoInicial = 'ALL',
  filtroCategoriaInicial = 'ALL',
  filtroEstadoInicial = 'ALL',
  empresaNombre = 'Sirius Agrimensura & Topografía',
  empresaRnc,
  moneda = 'RD$',
  alcanceTecnico = false,
  usuarioNombre,
  onExportSuccess,
}) => {
  const hayFiltrosDiferentes = viaticosFiltrados.length !== viaticosTodos.length;
  const [alcance, setAlcance] = useState<'filtrados' | 'todos'>(
    viaticosFiltrados.length > 0 ? 'filtrados' : 'todos'
  );
  const [modoImpresion, setModoImpresion] = useState<ModoImpresionPdf>('corporativo');
  const [incluirCategorias, setIncluirCategorias] = useState(true);
  const [incluirProyectos, setIncluirProyectos] = useState(true);
  const [incluirColaboradores, setIncluirColaboradores] = useState(!alcanceTecnico);
  const [incluirMisiones, setIncluirMisiones] = useState(true);
  const [incluirDetalle, setIncluirDetalle] = useState(true);
  const [incluirObservaciones, setIncluirObservaciones] = useState(true);
  const [incluirFirmas, setIncluirFirmas] = useState(true);
  const [destinatarioCorreo, setDestinatarioCorreo] = useState('');
  const [vistaPreview, setVistaPreview] = useState<'pdf' | 'resumen'>('pdf');
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'error'; mensaje: string } | null>(null);
  const [copiado, setCopiado] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAlcance(viaticosFiltrados.length > 0 ? 'filtrados' : 'todos');
    setFeedback(null);
    setCopiado(false);
  }, [isOpen, viaticosFiltrados.length]);

  const viaticosObjetivo = useMemo(
    () => (alcance === 'filtrados' ? viaticosFiltrados : viaticosTodos),
    [alcance, viaticosFiltrados, viaticosTodos]
  );

  const mesIsoEfectivo = alcance === 'filtrados' ? mesIsoInicial : 'ALL';
  const catEfectiva = alcance === 'filtrados' ? filtroCategoriaInicial : 'ALL';
  const estadoEfectivo = alcance === 'filtrados' ? filtroEstadoInicial : 'ALL';

  const fechaEmisionAST = useMemo(
    () => (isOpen ? formatSantoDomingoAST(new Date()) : ''),
    [isOpen]
  );

  const resultadoPdf = useMemo(() => {
    if (!isOpen || viaticosObjetivo.length === 0) return null;
    try {
      return generarPdfReporteViaticosMensual({
        viaticos: viaticosObjetivo,
        proyectos,
        misiones,
        cargos,
        mesIso: mesIsoEfectivo,
        filtroCategoria: catEfectiva,
        filtroEstado: estadoEfectivo,
        empresaNombre,
        empresaRnc,
        moneda,
        fechaEmisionAST,
        descargar: false,
        modoImpresion,
        incluirCategorias,
        incluirProyectos,
        incluirColaboradores,
        incluirMisiones,
        incluirDetalle,
        incluirObservaciones,
        incluirFirmas,
        tituloDocumento: alcanceTecnico
          ? 'RESUMEN PERSONAL DE VIÁTICOS'
          : 'RESUMEN DETALLADO DE VIÁTICOS',
        subtituloAlcance: alcanceTecnico
          ? `Colaborador: ${usuarioNombre || 'Técnico de Campo'}`
          : undefined,
        destinatarioCorreo,
      });
    } catch {
      return null;
    }
  }, [
    isOpen,
    viaticosObjetivo,
    proyectos,
    misiones,
    cargos,
    mesIsoEfectivo,
    catEfectiva,
    estadoEfectivo,
    empresaNombre,
    empresaRnc,
    moneda,
    fechaEmisionAST,
    modoImpresion,
    incluirCategorias,
    incluirProyectos,
    incluirColaboradores,
    incluirMisiones,
    incluirDetalle,
    incluirObservaciones,
    incluirFirmas,
    alcanceTecnico,
    usuarioNombre,
    destinatarioCorreo,
  ]);

  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!resultadoPdf) {
      setPdfBlobUrl(null);
      return;
    }
    const blob = resultadoPdf.doc.output('blob');
    const url = URL.createObjectURL(blob);
    setPdfBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [resultadoPdf]);

  useEffect(() => {
    return () => {
      document.body.classList.remove('sirius-printing-summary');
    };
  }, []);

  if (!isOpen) return null;

  const canNativeSharePdf = (() => {
    if (typeof navigator === 'undefined' || !navigator.canShare || !resultadoPdf) return false;
    try {
      const blob = resultadoPdf.doc.output('blob');
      const file = new File([blob], resultadoPdf.fileName, { type: 'application/pdf' });
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  })();

  const handleDescargarPdf = () => {
    if (!resultadoPdf) return;
    resultadoPdf.doc.save(resultadoPdf.fileName);
    const msg = `PDF descargado: ${resultadoPdf.fileName} (${resultadoPdf.consolidado.resumen.cantidadRegistros} comprobantes).`;
    setFeedback({ tipo: 'ok', mensaje: msg });
    onExportSuccess?.(msg);
  };

  const handleImprimir = () => {
    if (!resultadoPdf) return;
    setFeedback(null);

    // 1) Intentar impresión directa sobre el visor HTML optimizado para impresión (@media print)
    //    que garantiza paginación limpia en todos los navegadores e iframes sin usar window.open.
    document.body.classList.add('sirius-printing-summary');

    const cleanup = () => {
      document.body.classList.remove('sirius-printing-summary');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    try {
      window.print();
      setTimeout(cleanup, 1200);
      setFeedback({
        tipo: 'ok',
        mensaje: 'Diálogo de impresión abierto con formato optimizado de páginas.',
      });
    } catch {
      cleanup();
      try {
        iframeRef.current?.contentWindow?.focus();
        iframeRef.current?.contentWindow?.print();
      } catch {
        // Fallback: descargar PDF con etiqueta de auto-impresión
        const autoDoc = generarPdfReporteViaticosMensual({
          viaticos: viaticosObjetivo,
          proyectos,
          misiones,
          cargos,
          mesIso: mesIsoEfectivo,
          filtroCategoria: catEfectiva,
          filtroEstado: estadoEfectivo,
          empresaNombre,
          empresaRnc,
          moneda,
          fechaEmisionAST,
          descargar: true,
          autoPrint: true,
          modoImpresion,
          incluirCategorias,
          incluirProyectos,
          incluirColaboradores,
          incluirMisiones,
          incluirDetalle,
          incluirObservaciones,
          incluirFirmas,
        });
        setFeedback({
          tipo: 'ok',
          mensaje: `PDF listo para imprimir descargado: ${autoDoc.fileName}.`,
        });
      }
    }
  };

  const handleEnviarCorreo = async () => {
    if (!resultadoPdf) return;
    setFeedback(null);
    const { doc, fileName, emailSummary } = resultadoPdf;

    // 1) Si el navegador/dispositivo soporta Web Share con archivos (iOS/Android/ChromeOS/Edge),
    //    adjunta el PDF directamente al cliente de correo.
    if (canNativeSharePdf && navigator.share) {
      try {
        const blob = doc.output('blob');
        const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
        await navigator.share({
          files: [pdfFile],
          title: emailSummary.asunto,
          text: emailSummary.cuerpo,
        });
        const msg = `Resumen y PDF (${fileName}) compartidos para envío por correo.`;
        setFeedback({ tipo: 'ok', mensaje: msg });
        onExportSuccess?.(msg);
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // 2) Flujo estándar en escritorio: descarga el PDF ligero y abre mailto: con asunto + cuerpo ejecutivo
    doc.save(fileName);
    const link = document.createElement('a');
    link.href = emailSummary.mailtoHref;
    link.click();

    const msg = `PDF descargado (${fileName}) y borrador de correo abierto. Solo adjunta el archivo descargado.`;
    setFeedback({ tipo: 'ok', mensaje: msg });
    onExportSuccess?.(msg);
  };

  const handleCopiarCorreo = async () => {
    if (!resultadoPdf) return;
    const texto = `Asunto: ${resultadoPdf.emailSummary.asunto}\n\n${resultadoPdf.emailSummary.cuerpo}`;
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setFeedback({
        tipo: 'ok',
        mensaje: 'Resumen ejecutivo copiado al portapapeles para pegar en tu correo.',
      });
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setFeedback({
        tipo: 'error',
        mensaje: 'No se pudo acceder al portapapeles del navegador.',
      });
    }
  };

  const consolidado = resultadoPdf?.consolidado;

  const printPortal =
    consolidado && typeof document !== 'undefined'
      ? createPortal(
          <div id="sirius-print-root" className="sirius-print-only text-[#0D1C2F] bg-white">
            {/* Encabezado de impresión */}
            <div
              className={`pb-3 mb-4 border-b-2 ${
                modoImpresion === 'ahorro_tinta'
                  ? 'border-[#0F2942] bg-white text-[#0F2942]'
                  : 'border-[#0284C7] bg-[#0F2942] text-white p-4 rounded-lg'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-base font-bold tracking-tight">
                    {alcanceTecnico
                      ? 'RESUMEN PERSONAL DE VIÁTICOS'
                      : 'RESUMEN DETALLADO DE VIÁTICOS'}
                  </h1>
                  <div className="text-xs opacity-90 mt-0.5">
                    {empresaNombre}
                    {empresaRnc ? ` · RNC ${empresaRnc}` : ''}
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Período: {consolidado.etiquetaPeriodo}
                    {alcanceTecnico && usuarioNombre ? ` · Colaborador: ${usuarioNombre}` : ''}
                  </div>
                </div>
                <div className="text-right text-[11px]">
                  <div className="font-semibold">Emitido: {fechaEmisionAST}</div>
                  <div>
                    Categoría: {catEfectiva === 'ALL' ? 'Todas' : catEfectiva} · Estado:{' '}
                    {estadoEfectivo === 'ALL' ? 'Todos' : ETIQUETA_ESTADO_SIMPLE[estadoEfectivo]}
                  </div>
                  <div>Comprobantes: {consolidado.resumen.cantidadRegistros}</div>
                </div>
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-4 gap-2.5 mb-5 text-xs">
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Aprobado empresa</div>
                <div className="font-mono font-bold text-sm text-[#0F2942]">
                  {formatRD(consolidado.resumen.aprobadoEmpresaRD, moneda)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {consolidado.resumen.cantidadAprobados} comprobante(s)
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Pendiente revisión</div>
                <div className="font-mono font-bold text-sm text-[#0F2942]">
                  {formatRD(consolidado.resumen.pendienteRD, moneda)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {consolidado.resumen.cantidadPendientes} comprobante(s)
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Cargo colab. / Rech.</div>
                <div className="font-mono font-bold text-sm text-[#0F2942]">
                  {formatRD(
                    consolidado.resumen.cargoColaboradorRD + consolidado.resumen.rechazadoRD,
                    moneda
                  )}
                </div>
                <div className="text-[10px] text-slate-500">
                  Colab: {formatRD(consolidado.resumen.cargoColaboradorRD, moneda)}
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Total bruto + ITBIS</div>
                <div className="font-mono font-bold text-sm text-[#0F2942]">
                  {formatRD(consolidado.resumen.montoTotalRD, moneda)}
                </div>
                <div className="text-[10px] text-slate-500">
                  ITBIS: {formatRD(consolidado.resumen.itbisTotalRD, moneda)}
                </div>
              </div>
            </div>

            {incluirCategorias && consolidado.porCategoria.length > 0 && (
              <div className="mb-4">
                <h2 className="text-xs font-bold text-[#0F2942] border-b border-slate-300 pb-1 mb-2">
                  Consolidado por categoría de gasto
                </h2>
                <table className="sirius-print-table text-[10px]">
                  <thead>
                    <tr className="bg-slate-100 border border-slate-300 text-left">
                      <th className="p-1.5">Categoría</th>
                      <th className="p-1.5 text-right">Reg.</th>
                      <th className="p-1.5 text-right">ITBIS</th>
                      <th className="p-1.5 text-right">Aprob. empresa</th>
                      <th className="p-1.5 text-right">Pendiente</th>
                      <th className="p-1.5 text-right">Rechazado</th>
                      <th className="p-1.5 text-right">Total bruto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {consolidado.porCategoria.map((c) => (
                      <tr key={c.categoria} className="border border-slate-200">
                        <td className="p-1.5 font-medium">{c.categoria}</td>
                        <td className="p-1.5 text-right font-mono">{c.cantidad}</td>
                        <td className="p-1.5 text-right font-mono">{formatRD(c.itbisRD, moneda)}</td>
                        <td className="p-1.5 text-right font-mono">
                          {formatRD(c.aprobadoEmpresaRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono">
                          {formatRD(c.pendienteRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono">
                          {formatRD(c.rechazadoRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono font-semibold">
                          {formatRD(c.montoTotalRD, moneda)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {incluirProyectos && consolidado.porProyecto.length > 0 && (
              <div className="mb-4">
                <h2 className="text-xs font-bold text-[#0F2942] border-b border-slate-300 pb-1 mb-2">
                  Imputación consolidada por proyecto
                </h2>
                <table className="sirius-print-table text-[10px]">
                  <thead>
                    <tr className="bg-slate-100 border border-slate-300 text-left">
                      <th className="p-1.5">Contrato</th>
                      <th className="p-1.5">Proyecto</th>
                      <th className="p-1.5 text-right">Aprobado</th>
                      <th className="p-1.5 text-right">Pendiente</th>
                      <th className="p-1.5 text-right">Total imputado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {consolidado.porProyecto.map((p) => (
                      <tr key={p.proyectoId} className="border border-slate-200">
                        <td className="p-1.5 font-mono font-semibold">{p.codigoContrato}</td>
                        <td className="p-1.5">{p.nombre}</td>
                        <td className="p-1.5 text-right font-mono">
                          {formatRD(p.aprobadoEmpresaRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono">
                          {formatRD(p.pendienteRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono font-semibold">
                          {formatRD(p.totalImputadoRD, moneda)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {incluirDetalle && (
              <div className="mb-6">
                <h2 className="text-xs font-bold text-[#0F2942] border-b border-slate-300 pb-1 mb-2">
                  Detalle cronológico de comprobantes ({consolidado.detalle.length})
                </h2>
                <table className="sirius-print-table text-[9.5px]">
                  <thead>
                    <tr className="bg-slate-100 border border-slate-300 text-left">
                      <th className="p-1.5">Fecha</th>
                      <th className="p-1.5">Colaborador</th>
                      <th className="p-1.5">Comercio / NCF</th>
                      <th className="p-1.5">Categoría</th>
                      <th className="p-1.5">Proyectos / Observaciones</th>
                      <th className="p-1.5 text-right">ITBIS</th>
                      <th className="p-1.5 text-right">Monto</th>
                      <th className="p-1.5">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {consolidado.detalle.map((d) => (
                      <tr key={d.id} className="border border-slate-200 align-top">
                        <td className="p-1.5 font-mono whitespace-nowrap">{d.fechaIso}</td>
                        <td className="p-1.5">
                          <div className="font-medium">{d.creadoPorNombre}</div>
                          <div className="text-[8.5px] text-slate-600">{d.cargoEtiqueta}</div>
                        </td>
                        <td className="p-1.5">
                          <div className="font-medium">{d.comercio}</div>
                          {d.ncf !== '—' && <div className="font-mono text-[8.5px]">NCF: {d.ncf}</div>}
                        </td>
                        <td className="p-1.5">
                          <div>{d.categoria}</div>
                          <div className="text-[8.5px] text-slate-600">{d.metodo}</div>
                        </td>
                        <td className="p-1.5">
                          <div>{d.proyectosResumen}</div>
                          {d.misionNombre && (
                            <div className="text-[8.5px] text-slate-600">
                              Misión: {d.misionNombre}
                            </div>
                          )}
                          {incluirObservaciones && d.motivo !== '—' && (
                            <div className="text-[8.5px] text-slate-600">Obs: {d.motivo}</div>
                          )}
                        </td>
                        <td className="p-1.5 text-right font-mono">{formatRD(d.itbisRD, moneda)}</td>
                        <td className="p-1.5 text-right font-mono font-semibold">
                          {formatRD(d.montoRD, moneda)}
                        </td>
                        <td className="p-1.5">{ETIQUETA_ESTADO_SIMPLE[d.estadoAprobacion]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {incluirFirmas && (
              <div className="grid grid-cols-2 gap-12 pt-8 text-xs">
                <div className="border-t border-slate-500 pt-1.5">
                  <div className="font-bold text-[#0F2942]">Elaborado / Rendido por</div>
                  <div className="text-[10px] text-slate-600">Coordinación Operativa / Campo</div>
                </div>
                <div className="border-t border-slate-500 pt-1.5">
                  <div className="font-bold text-[#0F2942]">Revisado y aprobado por</div>
                  <div className="text-[10px] text-slate-600">Administración y Contabilidad</div>
                </div>
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {printPortal}
      <div className="sirius-no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/65 backdrop-blur-[2px] p-2 sm:p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-pdf-viaticos"
          className="w-full max-w-6xl max-h-[94dvh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#F8FAFC] px-4 sm:px-6 py-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F2942] text-white">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="titulo-modal-pdf-viaticos"
                  className="text-sm sm:text-base font-bold text-[#0F2942]"
                >
                  Resumen PDF de Viáticos — Impresión y Correo
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Documento multi-página con totales, imputación por proyecto y detalle fiscal para imprimir o enviar por correo.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana de resumen PDF"
              className="rounded-xl p-2 text-[#475569] hover:bg-slate-200/60 hover:text-[#0F2942] min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[340px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* Panel de configuración */}
            <div className="p-4 sm:p-5 space-y-4 bg-white">
              {/* Alcance */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  Alcance de viáticos
                </label>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={viaticosFiltrados.length === 0}
                    onClick={() => setAlcance('filtrados')}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors min-h-[42px] disabled:opacity-45 ${
                      alcance === 'filtrados'
                        ? 'border-[#0284C7] bg-[#F0F9FF] text-[#0F2942] font-semibold'
                        : 'border-slate-200 bg-white text-[#475569] hover:bg-slate-50'
                    }`}
                  >
                    <span>Vista filtrada actual</span>
                    <span className="font-mono tabular-nums font-bold">
                      {viaticosFiltrados.length}
                    </span>
                  </button>
                  {hayFiltrosDiferentes && (
                    <button
                      type="button"
                      disabled={viaticosTodos.length === 0}
                      onClick={() => setAlcance('todos')}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors min-h-[42px] disabled:opacity-45 ${
                        alcance === 'todos'
                          ? 'border-[#0284C7] bg-[#F0F9FF] text-[#0F2942] font-semibold'
                          : 'border-slate-200 bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      <span>Todos los viáticos registrados</span>
                      <span className="font-mono tabular-nums font-bold">
                        {viaticosTodos.length}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Modo de diseño / impresión */}
              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  Estilo de salida
                </label>
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F1F5F9] p-1 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setModoImpresion('corporativo')}
                    className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                      modoImpresion === 'corporativo'
                        ? 'bg-[#0F2942] text-white shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    Corporativo
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoImpresion('ahorro_tinta')}
                    className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                      modoImpresion === 'ahorro_tinta'
                        ? 'bg-[#0F2942] text-white shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    Impresión B/N
                  </button>
                </div>
                <p className="text-[11px] text-[#475569]">
                  {modoImpresion === 'corporativo'
                    ? 'Ideal para envío por correo y lectura digital.'
                    : 'Fondo blanco y alto contraste para impresoras láser o B/N sin gasto excesivo de tinta.'}
                </p>
              </div>

              {/* Secciones incluidas */}
              <div className="space-y-2">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  Secciones del resumen
                </span>
                <div className="space-y-1.5 text-xs text-[#0D1C2F]">
                  {[
                    {
                      label: 'Consolidado por categoría',
                      checked: incluirCategorias,
                      onChange: setIncluirCategorias,
                    },
                    {
                      label: 'Imputación por proyecto',
                      checked: incluirProyectos,
                      onChange: setIncluirProyectos,
                    },
                    {
                      label: 'Rendición por colaborador',
                      checked: incluirColaboradores,
                      onChange: setIncluirColaboradores,
                    },
                    {
                      label: 'Desglose por misión',
                      checked: incluirMisiones,
                      onChange: setIncluirMisiones,
                    },
                    {
                      label: 'Detalle cronológico de comprobantes',
                      checked: incluirDetalle,
                      onChange: setIncluirDetalle,
                    },
                    {
                      label: 'Observaciones, motivos y excedentes',
                      checked: incluirObservaciones,
                      onChange: setIncluirObservaciones,
                    },
                    {
                      label: 'Bloque de firmas de rendición',
                      checked: incluirFirmas,
                      onChange: setIncluirFirmas,
                    },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 accent-[#0F2942]"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Destinatario de correo */}
              <div className="space-y-1.5 border-t border-slate-200 pt-3">
                <label
                  htmlFor="pdf-correo-destinatario"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]"
                >
                  Correo destinatario (opcional)
                </label>
                <input
                  id="pdf-correo-destinatario"
                  type="email"
                  value={destinatarioCorreo}
                  onChange={(e) => setDestinatarioCorreo(e.target.value)}
                  placeholder="contabilidad@empresa.com"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                />
              </div>

              {feedback && (
                <div
                  role="status"
                  className={`rounded-xl border px-3 py-2.5 text-xs ${
                    feedback.tipo === 'ok'
                      ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#15803D]'
                      : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#93000A]'
                  }`}
                >
                  {feedback.mensaje}
                </div>
              )}
            </div>

            {/* Panel derecho: Vista previa */}
            <div className="flex flex-col bg-[#F1F5F9] min-h-[380px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                <div className="inline-flex rounded-xl bg-[#F1F5F9] p-0.5 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setVistaPreview('pdf')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[34px] ${
                      vistaPreview === 'pdf'
                        ? 'bg-white text-[#0F2942] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5 text-[#0284C7]" />
                    Vista previa PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setVistaPreview('resumen')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[34px] ${
                      vistaPreview === 'resumen'
                        ? 'bg-white text-[#0F2942] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5 text-[#0284C7]" />
                    Resumen y borrador correo
                  </button>
                </div>

                {consolidado && (
                  <div className="text-[11px] font-mono text-[#475569] tabular-nums">
                    {consolidado.resumen.cantidadRegistros} comp. ·{' '}
                    <strong className="text-[#0F2942]">
                      {formatRD(consolidado.resumen.montoTotalRD, moneda)}
                    </strong>{' '}
                    · {resultadoPdf?.doc.getNumberOfPages() ?? 1} pág.
                  </div>
                )}
              </div>

              {!consolidado || viaticosObjetivo.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[#475569]">
                  No hay viáticos registrados en el alcance seleccionado para generar el PDF.
                </div>
              ) : vistaPreview === 'pdf' ? (
                <div className="flex-1 flex flex-col p-3 sm:p-4 gap-3">
                  {/* Resumen rápido visible en todos los dispositivos (especialmente móvil) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">Aprobado empresa</div>
                      <div className="font-mono text-sm font-bold text-[#15803D] tabular-nums">
                        {formatRD(consolidado.resumen.aprobadoEmpresaRD, moneda)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">Pendiente</div>
                      <div className="font-mono text-sm font-bold text-[#0284C7] tabular-nums">
                        {formatRD(consolidado.resumen.pendienteRD, moneda)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">ITBIS fiscal</div>
                      <div className="font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                        {formatRD(consolidado.resumen.itbisTotalRD, moneda)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">Total bruto</div>
                      <div className="font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                        {formatRD(consolidado.resumen.montoTotalRD, moneda)}
                      </div>
                    </div>
                  </div>

                  {pdfBlobUrl && (
                    <iframe
                      ref={iframeRef}
                      src={pdfBlobUrl}
                      title="Vista previa del PDF de viáticos"
                      className="w-full flex-1 min-h-[340px] sm:min-h-[430px] rounded-xl border border-slate-300 bg-white"
                    />
                  )}
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-[#0F2942]">
                        Texto listo para correo electrónico
                      </div>
                      <button
                        type="button"
                        onClick={handleCopiarCorreo}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[34px] whitespace-nowrap shrink-0"
                      >
                        {copiado ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#15803D]" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-[#0284C7]" />
                            Copiar texto
                          </>
                        )}
                      </button>
                    </div>
                    <div className="text-xs text-[#475569]">
                      <strong>Asunto:</strong> {resultadoPdf?.emailSummary.asunto}
                    </div>
                    <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 font-mono text-[11px] text-[#0D1C2F] leading-relaxed">
                      {resultadoPdf?.emailSummary.cuerpo}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer acciones */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 bg-white px-4 sm:px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-[#475569] hover:bg-slate-50 min-h-[42px] whitespace-nowrap shrink-0"
            >
              Cerrar
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopiarCorreo}
                disabled={!resultadoPdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-45 min-h-[42px] whitespace-nowrap shrink-0"
              >
                {copiado ? (
                  <Check className="h-3.5 w-3.5 text-[#15803D]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#0284C7]" />
                )}
                Copiar resumen
              </button>

              <button
                type="button"
                onClick={handleImprimir}
                disabled={!resultadoPdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-45 min-h-[42px] whitespace-nowrap shrink-0"
              >
                <Printer className="h-4 w-4 text-[#0284C7]" />
                Imprimir
              </button>

              <button
                type="button"
                onClick={handleEnviarCorreo}
                disabled={!resultadoPdf}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0369A1] disabled:opacity-45 min-h-[42px] whitespace-nowrap shrink-0 transition-colors"
              >
                {canNativeSharePdf ? (
                  <Share2 className="h-4 w-4" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
                Enviar por correo
              </button>

              <button
                type="button"
                onClick={handleDescargarPdf}
                disabled={!resultadoPdf}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163a5c] disabled:opacity-45 min-h-[42px] whitespace-nowrap shrink-0 transition-colors"
              >
                <Download className="h-4 w-4" />
                Descargar PDF
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
