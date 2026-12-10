import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  FolderKanban,
  Mail,
  PenTool,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type {
  CargoConfig,
  CategoriaViatico,
  EstadoAprobacionViatico,
  FirmaDigitalViatico,
  Mision,
  Proyecto,
  RolFirmanteViatico,
  Viatico,
} from '../types/domain';
import { formatRD, formatSantoDomingoAST } from '../utils/geodesy';
import {
  PLANTILLAS_PDF_VIATICOS,
  generarPdfReporteViaticosMensual,
  type PlantillaPdfViaticos,
} from '../utils/viaticosPdf';
import { FirmaDigitalPad } from './FirmaDigitalPad';
import { PdfCanvasPreview } from './PdfCanvasPreview';

interface ViaticosPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  viaticosFiltrados: Viatico[];
  viaticosTodos: Viatico[];
  proyectos: Array<
    Pick<Proyecto, 'id' | 'codigoContrato' | 'nombre'> & {
      presupuestoViaticosRD?: number;
    }
  >;
  misiones?: Array<Pick<Mision, 'id' | 'nombre' | 'zona' | 'provincia'>>;
  cargos?: CargoConfig[];
  mesIsoInicial?: string;
  fechaDesdeInicial?: string;
  fechaHastaInicial?: string;
  filtroCategoriaInicial?: CategoriaViatico | 'ALL';
  filtroEstadoInicial?: EstadoAprobacionViatico | 'ALL';
  plantillaInicial?: PlantillaPdfViaticos;
  proyectoIdInicial?: string;
  empresaNombre: string;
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
  fechaDesdeInicial,
  fechaHastaInicial,
  filtroCategoriaInicial = 'ALL',
  filtroEstadoInicial = 'ALL',
  plantillaInicial = 'ejecutiva_corporativa',
  proyectoIdInicial = 'ALL',
  empresaNombre,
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
  const [plantilla, setPlantilla] = useState<PlantillaPdfViaticos>(plantillaInicial);
  const [proyectoIdFiltro, setProyectoIdFiltro] = useState<string>(proyectoIdInicial);
  const [incluirCategorias, setIncluirCategorias] = useState(true);
  const [incluirProyectos, setIncluirProyectos] = useState(true);
  const [incluirDesgloseProyCat, setIncluirDesgloseProyCat] = useState(
    plantillaInicial === 'resumen_por_proyecto'
  );
  const [incluirColaboradores, setIncluirColaboradores] = useState(!alcanceTecnico);
  const [incluirMisiones, setIncluirMisiones] = useState(true);
  const [incluirDetalle, setIncluirDetalle] = useState(true);
  const [incluirObservaciones, setIncluirObservaciones] = useState(true);
  const [incluirFirmas, setIncluirFirmas] = useState(true);
  const [firmaSupervisor, setFirmaSupervisor] = useState<FirmaDigitalViatico | null>(null);
  const [firmaTecnico, setFirmaTecnico] = useState<FirmaDigitalViatico | null>(null);
  const [rolFirmaActivo, setRolFirmaActivo] = useState<RolFirmanteViatico>(
    alcanceTecnico ? 'tecnico' : 'supervisor'
  );
  const [destinatarioCorreo, setDestinatarioCorreo] = useState('');
  const [vistaPreview, setVistaPreview] = useState<'pdf' | 'firma' | 'proyectos' | 'resumen'>('pdf');
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'error'; mensaje: string } | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAlcance(viaticosFiltrados.length > 0 ? 'filtrados' : 'todos');
    setPlantilla(plantillaInicial);
    setProyectoIdFiltro(proyectoIdInicial || 'ALL');
    setIncluirDesgloseProyCat(plantillaInicial === 'resumen_por_proyecto');
    setRolFirmaActivo(alcanceTecnico ? 'tecnico' : 'supervisor');
    if (plantillaInicial === 'resumen_por_proyecto') {
      setIncluirProyectos(true);
    }
    setFeedback(null);
    setCopiado(false);
  }, [isOpen, viaticosFiltrados.length, plantillaInicial, proyectoIdInicial, alcanceTecnico]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleSelectPlantilla = (next: PlantillaPdfViaticos) => {
    setPlantilla(next);
    if (next === 'resumen_por_proyecto') {
      setIncluirProyectos(true);
      setIncluirDesgloseProyCat(true);
    } else if (next === 'auditoria_contable') {
      setIncluirProyectos(true);
      setIncluirDetalle(true);
      setIncluirObservaciones(true);
      setIncluirFirmas(true);
    }
  };

  const viaticosObjetivo = useMemo(
    () => (alcance === 'filtrados' ? viaticosFiltrados : viaticosTodos),
    [alcance, viaticosFiltrados, viaticosTodos]
  );

  const mesIsoEfectivo = alcance === 'filtrados' ? mesIsoInicial : 'ALL';
  const fechaDesdeEfectiva = alcance === 'filtrados' ? fechaDesdeInicial : undefined;
  const fechaHastaEfectiva = alcance === 'filtrados' ? fechaHastaInicial : undefined;
  const catEfectiva = alcance === 'filtrados' ? filtroCategoriaInicial : 'ALL';
  const estadoEfectivo = alcance === 'filtrados' ? filtroEstadoInicial : 'ALL';

  const fechaEmisionAST = useMemo(
    () => (isOpen ? formatSantoDomingoAST(new Date()) : ''),
    [isOpen]
  );

  const plantillaDef = useMemo(
    () => PLANTILLAS_PDF_VIATICOS.find((p) => p.id === plantilla) ?? PLANTILLAS_PDF_VIATICOS[0],
    [plantilla]
  );

  const resultadoPdf = useMemo(() => {
    if (!isOpen || viaticosObjetivo.length === 0 || !empresaNombre.trim()) return null;
    try {
      return generarPdfReporteViaticosMensual({
        viaticos: viaticosObjetivo,
        proyectos,
        misiones,
        cargos,
        mesIso: mesIsoEfectivo,
        fechaDesde: fechaDesdeEfectiva,
        fechaHasta: fechaHastaEfectiva,
        proyectoIdFiltro,
        filtroCategoria: catEfectiva,
        filtroEstado: estadoEfectivo,
        empresaNombre,
        empresaRnc,
        moneda,
        fechaEmisionAST,
        descargar: false,
        plantilla,
        modoImpresion: plantillaDef.modoImpresion,
        incluirCategorias,
        incluirProyectos,
        incluirDesgloseProyectoCategoria: incluirDesgloseProyCat,
        incluirColaboradores,
        incluirMisiones,
        incluirDetalle,
        incluirObservaciones,
        incluirFirmas,
        firmaTecnico,
        firmaSupervisor,
        tituloDocumento: alcanceTecnico
          ? 'RESUMEN PERSONAL DE VIÁTICOS'
          : undefined,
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
    fechaDesdeEfectiva,
    fechaHastaEfectiva,
    proyectoIdFiltro,
    catEfectiva,
    estadoEfectivo,
    empresaNombre,
    empresaRnc,
    moneda,
    fechaEmisionAST,
    plantilla,
    plantillaDef.modoImpresion,
    incluirCategorias,
    incluirProyectos,
    incluirDesgloseProyCat,
    incluirColaboradores,
    incluirMisiones,
    incluirDetalle,
    incluirObservaciones,
    incluirFirmas,
    firmaTecnico,
    firmaSupervisor,
    alcanceTecnico,
    usuarioNombre,
    destinatarioCorreo,
  ]);

  const pdfBytes = useMemo(
    () => (resultadoPdf ? new Uint8Array(resultadoPdf.doc.output('arraybuffer')) : null),
    [resultadoPdf]
  );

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
    const msg = `PDF generado (${plantillaDef.nombre}): ${resultadoPdf.fileName} (${resultadoPdf.consolidado.resumen.cantidadRegistros} comprobantes).`;
    setFeedback({ tipo: 'ok', mensaje: msg });
    onExportSuccess?.(msg);
  };

  const handleImprimir = () => {
    if (!resultadoPdf) return;
    setFeedback(null);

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
        mensaje: `Diálogo de impresión abierto con plantilla "${plantillaDef.nombre}".`,
      });
    } catch {
      cleanup();
      const autoDoc = generarPdfReporteViaticosMensual({
        viaticos: viaticosObjetivo,
        proyectos,
        misiones,
        cargos,
        mesIso: mesIsoEfectivo,
        fechaDesde: fechaDesdeEfectiva,
        fechaHasta: fechaHastaEfectiva,
        proyectoIdFiltro,
        filtroCategoria: catEfectiva,
        filtroEstado: estadoEfectivo,
        empresaNombre,
        empresaRnc,
        moneda,
        fechaEmisionAST,
        descargar: true,
        autoPrint: true,
        plantilla,
        modoImpresion: plantillaDef.modoImpresion,
        incluirCategorias,
        incluirProyectos,
        incluirDesgloseProyectoCategoria: incluirDesgloseProyCat,
        incluirColaboradores,
        incluirMisiones,
        incluirDetalle,
        incluirObservaciones,
        incluirFirmas,
        firmaTecnico,
        firmaSupervisor,
      });
      setFeedback({
        tipo: 'ok',
        mensaje: `PDF listo para imprimir descargado: ${autoDoc.fileName}.`,
      });
    }
  };

  const handleEnviarCorreo = async () => {
    if (!resultadoPdf) return;
    setFeedback(null);
    const { doc, fileName, emailSummary } = resultadoPdf;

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

    doc.save(fileName);
    const link = document.createElement('a');
    link.href = emailSummary.mailtoHref;
    link.click();

    const msg = `PDF descargado (${fileName}) y borrador de correo abierto. Adjunta el archivo descargado.`;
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
  const esEconomica = plantilla === 'impresion_economica';
  const esAuditoria = plantilla === 'auditoria_contable';
  const esProyecto = plantilla === 'resumen_por_proyecto';

  const sheetDocumentNode = consolidado ? (
    <div className="text-[#0D1C2F] bg-white">
            {/* Encabezado de impresión según plantilla */}
            <div
              className={`pb-3 mb-4 ${
                esEconomica
                  ? 'border-b-2 border-[#0F2942] bg-white text-[#0F2942]'
                  : esAuditoria
                    ? 'border border-[#1E293B] bg-[#F8FAFC] text-[#0F172A] p-4 rounded-lg'
                    : esProyecto
                      ? 'border-b-2 border-[#0F2942] bg-[#0369A1] text-white p-4 rounded-lg'
                      : 'border-b-2 border-[#0284C7] bg-[#0F2942] text-white p-4 rounded-lg'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-base font-bold tracking-tight">
                    {alcanceTecnico
                      ? 'RESUMEN PERSONAL DE VIÁTICOS'
                      : esProyecto
                        ? 'REPORTE DE VIÁTICOS POR PROYECTO'
                        : esAuditoria
                          ? 'AUDITORÍA CONTABLE DE VIÁTICOS'
                          : 'RESUMEN DETALLADO DE VIÁTICOS'}
                  </h1>
                  <div className="text-xs opacity-90 mt-0.5">
                    {empresaNombre}
                    {empresaRnc ? ` · RNC ${empresaRnc}` : ''}
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    Período: {consolidado.etiquetaPeriodo} · Plantilla: {plantillaDef.nombre}
                    {alcanceTecnico && usuarioNombre ? ` · Colaborador: ${usuarioNombre}` : ''}
                  </div>
                </div>
                <div className="text-right text-[11px]">
                  <div className="font-semibold">Emitido: {fechaEmisionAST}</div>
                  <div>
                    Categoría: {catEfectiva === 'ALL' ? 'Todas' : catEfectiva} · Estado:{' '}
                    {estadoEfectivo === 'ALL' ? 'Todos' : ETIQUETA_ESTADO_SIMPLE[estadoEfectivo]}
                  </div>
                  <div>
                    Comprobantes: {consolidado.resumen.cantidadRegistros} · Proyectos:{' '}
                    {consolidado.resumenProyectos.cantidadProyectos}
                  </div>
                </div>
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-4 gap-2.5 mb-5 text-xs">
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Aprobado empresa</div>
                <div className="font-mono font-bold text-sm text-[#0F2942] tabular-nums">
                  {formatRD(consolidado.resumen.aprobadoEmpresaRD, moneda)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {consolidado.resumen.cantidadAprobados} comprobante(s)
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Pendiente revisión</div>
                <div className="font-mono font-bold text-sm text-[#0F2942] tabular-nums">
                  {formatRD(consolidado.resumen.pendienteRD, moneda)}
                </div>
                <div className="text-[10px] text-slate-500">
                  {consolidado.resumen.cantidadPendientes} comprobante(s)
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Imputado a proyectos</div>
                <div className="font-mono font-bold text-sm text-[#0F2942] tabular-nums">
                  {formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Saldo: {formatRD(consolidado.resumenProyectos.saldoTotalRD, moneda)}
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-[10px] text-slate-600">Total bruto + ITBIS</div>
                <div className="font-mono font-bold text-sm text-[#0F2942] tabular-nums">
                  {formatRD(consolidado.resumen.montoTotalRD, moneda)}
                </div>
                <div className="text-[10px] text-slate-500">
                  ITBIS: {formatRD(consolidado.resumen.itbisTotalRD, moneda)}
                </div>
              </div>
            </div>

            {incluirProyectos && consolidado.porProyecto.length > 0 && (
              <div className="mb-4">
                <h2 className="text-xs font-bold text-[#0F2942] border-b border-slate-300 pb-1 mb-2">
                  Totales e imputación por proyecto (excluye rechazados)
                </h2>
                <table className="sirius-print-table text-[10px]">
                  <thead>
                    <tr className="bg-slate-100 border border-slate-300 text-left">
                      <th className="p-1.5">Contrato</th>
                      <th className="p-1.5">Proyecto</th>
                      <th className="p-1.5 text-right">Comp.</th>
                      <th className="p-1.5 text-right">Presupuesto</th>
                      <th className="p-1.5 text-right">Aprobado</th>
                      <th className="p-1.5 text-right">Pendiente</th>
                      <th className="p-1.5 text-right">Total imputado</th>
                      <th className="p-1.5 text-right">% Ejec.</th>
                      <th className="p-1.5 text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {consolidado.porProyecto.map((p) => (
                      <tr key={p.proyectoId} className="border border-slate-200">
                        <td className="p-1.5 font-mono font-semibold">{p.codigoContrato}</td>
                        <td className="p-1.5">{p.nombre}</td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {p.cantidadComprobantes}
                        </td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {p.proyectoId === 'sin_asignar' ? '—' : formatRD(p.presupuestoRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {formatRD(p.aprobadoEmpresaRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {formatRD(p.pendienteRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono font-semibold tabular-nums">
                          {formatRD(p.totalImputadoRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {p.porcentajeEjecucionPct !== null
                            ? `${p.porcentajeEjecucionPct.toFixed(0)}%`
                            : '—'}
                        </td>
                        <td className="p-1.5 text-right font-mono font-semibold tabular-nums">
                          {p.proyectoId === 'sin_asignar'
                            ? 'Sin asignar'
                            : formatRD(p.saldoRD, moneda)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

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
                        <td className="p-1.5 text-right font-mono tabular-nums">{c.cantidad}</td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {formatRD(c.itbisRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {formatRD(c.aprobadoEmpresaRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {formatRD(c.pendienteRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {formatRD(c.rechazadoRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono font-semibold tabular-nums">
                          {formatRD(c.montoTotalRD, moneda)}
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
                        <td className="p-1.5 text-right font-mono tabular-nums">
                          {formatRD(d.itbisRD, moneda)}
                        </td>
                        <td className="p-1.5 text-right font-mono font-semibold tabular-nums">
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
              <div
                className={`grid ${esAuditoria ? 'grid-cols-3 gap-8' : 'grid-cols-2 gap-12'} pt-8 text-xs`}
              >
                <div className="pt-1">
                  {firmaTecnico?.imagenDataUrl && (
                    <img
                      src={firmaTecnico.imagenDataUrl}
                      alt={`Firma de ${firmaTecnico.firmanteNombre}`}
                      className="h-12 w-36 object-contain mb-1"
                    />
                  )}
                  <div className="border-t border-slate-500 pt-1.5">
                    <div className="font-bold text-[#0F2942]">
                      {esAuditoria ? 'Elaborado por' : 'Elaborado / Rendido por'}
                    </div>
                    <div className="text-[10px] text-slate-600">
                      {firmaTecnico?.firmanteNombre
                        ? `${firmaTecnico.firmanteNombre} · ${firmaTecnico.firmadoEnAST}`
                        : 'Coordinación Operativa / Campo'}
                    </div>
                  </div>
                </div>
                {esAuditoria && (
                  <div className="pt-1 flex flex-col justify-end">
                    <div className="border-t border-slate-500 pt-1.5">
                      <div className="font-bold text-[#0F2942]">Revisado contabilidad</div>
                      <div className="text-[10px] text-slate-600">Auditoría Fiscal / NCF</div>
                    </div>
                  </div>
                )}
                <div className="pt-1">
                  {firmaSupervisor?.imagenDataUrl && (
                    <img
                      src={firmaSupervisor.imagenDataUrl}
                      alt={`Firma de ${firmaSupervisor.firmanteNombre}`}
                      className="h-12 w-36 object-contain mb-1"
                    />
                  )}
                  <div className="border-t border-slate-500 pt-1.5">
                    <div className="font-bold text-[#0F2942]">
                      {esAuditoria ? 'Aprobado gerencia' : 'Revisado y aprobado por'}
                    </div>
                    <div className="text-[10px] text-slate-600">
                      {firmaSupervisor?.firmanteNombre
                        ? `${firmaSupervisor.firmanteNombre} · ${firmaSupervisor.firmadoEnAST}`
                        : 'Administración y Contabilidad'}
                    </div>
                  </div>
                </div>
              </div>
            )}
    </div>
  ) : null;

  const printPortal =
    sheetDocumentNode && typeof document !== 'undefined'
      ? createPortal(
          <div id="sirius-print-root" className="sirius-print-only">
            {sheetDocumentNode}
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
                  Generador de Reportes PDF de Viáticos
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Plantillas profesionales con totales por proyecto, presupuesto vs. ejecutado, impresión y correo.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana de reporte PDF"
              className="rounded-xl p-2 text-[#475569] hover:bg-slate-200/60 hover:text-[#0F2942] min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[370px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* Panel izquierdo: configuración */}
            <div className="p-4 sm:p-5 space-y-4 bg-white overflow-y-auto">
              {/* Plantillas profesionales */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    Plantilla profesional
                  </span>
                  <span className="text-[11px] font-medium text-[#0284C7]">
                    {plantillaDef.etiquetaCorta}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  {PLANTILLAS_PDF_VIATICOS.map((tpl) => {
                    const activa = plantilla === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectPlantilla(tpl.id)}
                        className={`group flex items-start gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                          activa
                            ? 'border-[#0284C7] bg-[#F0F9FF]'
                            : 'border-slate-200 bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        {/* Mini esquema visual de plantilla */}
                        <div
                          aria-hidden="true"
                          className="h-12 w-9 shrink-0 rounded border border-slate-300 bg-white overflow-hidden flex flex-col justify-between p-1"
                        >
                          <div
                            className="h-2 w-full rounded-[1px]"
                            style={{
                              backgroundColor:
                                tpl.id === 'impresion_economica' ? '#FFFFFF' : tpl.acentoHex,
                              borderBottom:
                                tpl.id === 'impresion_economica'
                                  ? '1.5px solid #0F2942'
                                  : undefined,
                            }}
                          />
                          <div className="grid grid-cols-2 gap-0.5">
                            <div className="h-1.5 rounded-[1px] bg-slate-200" />
                            <div
                              className="h-1.5 rounded-[1px]"
                              style={{
                                backgroundColor: tpl.priorizaProyectos ? tpl.acentoHex : '#CBD5E1',
                                opacity: tpl.priorizaProyectos ? 0.45 : 1,
                              }}
                            />
                          </div>
                          <div className="space-y-0.5">
                            <div className="h-1 w-full bg-slate-300 rounded-[1px]" />
                            <div className="h-1 w-5/6 bg-slate-200 rounded-[1px]" />
                            <div className="h-1 w-4/6 bg-slate-200 rounded-[1px]" />
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-bold text-[#0F2942] truncate">
                              {tpl.nombre}
                            </span>
                            <span className="text-[10px] font-medium text-[#475569] shrink-0">
                              {tpl.etiquetaCorta}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#475569] mt-0.5 leading-snug">
                            {tpl.subtitulo}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Filtro por proyecto específico */}
              <div className="space-y-1.5 border-t border-slate-200 pt-3">
                <label
                  htmlFor="pdf-filtro-proyecto"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]"
                >
                  Proyecto incluido en el PDF
                </label>
                <select
                  id="pdf-filtro-proyecto"
                  value={proyectoIdFiltro}
                  onChange={(e) => setProyectoIdFiltro(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                >
                  <option value="ALL">Todos los proyectos ({proyectos.length})</option>
                  {proyectos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.codigoContrato} — {p.nombre}
                    </option>
                  ))}
                  <option value="sin_asignar">Solo gastos sin asignar a proyecto</option>
                </select>
              </div>

              {/* Alcance */}
              <div className="space-y-2 border-t border-slate-200 pt-3">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  Alcance de viáticos
                </span>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={viaticosFiltrados.length === 0}
                    onClick={() => setAlcance('filtrados')}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors min-h-[40px] disabled:opacity-45 ${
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
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors min-h-[40px] disabled:opacity-45 ${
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

              {/* Secciones incluidas */}
              <div className="space-y-2 border-t border-slate-200 pt-3">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  Secciones del reporte
                </span>
                <div className="space-y-1 text-xs text-[#0D1C2F]">
                  {[
                    {
                      label: 'Totales e imputación por proyecto',
                      checked: incluirProyectos,
                      onChange: setIncluirProyectos,
                    },
                    {
                      label: 'Matriz proyecto × categoría de gasto',
                      checked: incluirDesgloseProyCat,
                      onChange: setIncluirDesgloseProyCat,
                    },
                    {
                      label: 'Consolidado por categoría',
                      checked: incluirCategorias,
                      onChange: setIncluirCategorias,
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

                {/* Acceso rápido a firma digital del reporte */}
                <div className="mt-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#0F2942]">Firmas digitales</span>
                    <span className="font-mono text-[10px] text-[#475569] tabular-nums">
                      {(firmaSupervisor ? 1 : 0) + (firmaTecnico ? 1 : 0)}/2
                    </span>
                  </div>
                  <div className="text-[11px] text-[#475569] space-y-0.5">
                    <div>
                      Supervisor:{' '}
                      <strong className={firmaSupervisor ? 'text-[#15803D]' : 'text-[#475569]'}>
                        {firmaSupervisor ? firmaSupervisor.firmanteNombre : 'Pendiente'}
                      </strong>
                    </div>
                    <div>
                      Técnico:{' '}
                      <strong className={firmaTecnico ? 'text-[#15803D]' : 'text-[#475569]'}>
                        {firmaTecnico ? firmaTecnico.firmanteNombre : 'Pendiente'}
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIncluirFirmas(true);
                      setVistaPreview('firma');
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] min-h-[36px]"
                  >
                    <PenTool className="h-3.5 w-3.5 text-[#0284C7]" />
                    Capturar firma digital
                  </button>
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
            <div className="flex flex-col bg-[#F1F5F9] min-h-[420px]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                <div className="inline-flex flex-wrap rounded-xl bg-[#F1F5F9] p-0.5 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setVistaPreview('pdf')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[34px] whitespace-nowrap shrink-0 ${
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
                    onClick={() => {
                      setIncluirFirmas(true);
                      setVistaPreview('firma');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[34px] whitespace-nowrap shrink-0 ${
                      vistaPreview === 'firma'
                        ? 'bg-white text-[#0F2942] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    <PenTool className="h-3.5 w-3.5 text-[#0284C7]" />
                    Firmar reporte
                    {(firmaSupervisor || firmaTecnico) && (
                      <span className="font-mono text-[10px] text-[#15803D] tabular-nums">
                        ({(firmaSupervisor ? 1 : 0) + (firmaTecnico ? 1 : 0)})
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVistaPreview('proyectos')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[34px] whitespace-nowrap shrink-0 ${
                      vistaPreview === 'proyectos'
                        ? 'bg-white text-[#0F2942] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    <FolderKanban className="h-3.5 w-3.5 text-[#0284C7]" />
                    Totales por proyecto ({consolidado?.porProyecto.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setVistaPreview('resumen')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold min-h-[34px] whitespace-nowrap shrink-0 ${
                      vistaPreview === 'resumen'
                        ? 'bg-white text-[#0F2942] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5 text-[#0284C7]" />
                    Resumen correo
                  </button>
                </div>

                {consolidado && (
                  <div className="text-[11px] text-[#475569] font-mono tabular-nums">
                    {plantillaDef.nombre} · {consolidado.resumen.cantidadRegistros} comp. ·{' '}
                    <strong className="text-[#0F2942]">
                      {formatRD(consolidado.resumen.montoTotalRD, moneda)}
                    </strong>{' '}
                    · {resultadoPdf?.doc.getNumberOfPages() ?? 1} pág.
                  </div>
                )}
              </div>

              {!consolidado || viaticosObjetivo.length === 0 || consolidado.resumen.cantidadRegistros === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-[#475569] gap-2">
                  <Building2 className="h-7 w-7 text-slate-400" />
                  <p>
                    No hay viáticos registrados para la combinación de período y proyecto seleccionada.
                  </p>
                  {proyectoIdFiltro !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setProyectoIdFiltro('ALL')}
                      className="mt-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
                    >
                      Ver todos los proyectos
                    </button>
                  )}
                </div>
              ) : vistaPreview === 'pdf' ? (
                <div className="flex-1 flex flex-col p-3 sm:p-4 gap-3">
                  {/* Resumen rápido con totales por proyecto */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">Aprobado empresa</div>
                      <div className="font-mono text-sm font-bold text-[#15803D] tabular-nums">
                        {formatRD(consolidado.resumen.aprobadoEmpresaRD, moneda)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">Imputado a proyectos</div>
                      <div className="font-mono text-sm font-bold text-[#0284C7] tabular-nums">
                        {formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">Saldo presupuestario</div>
                      <div
                        className={`font-mono text-sm font-bold tabular-nums ${
                          consolidado.resumenProyectos.saldoTotalRD < 0
                            ? 'text-[#DC2626]'
                            : 'text-[#15803D]'
                        }`}
                      >
                        {formatRD(consolidado.resumenProyectos.saldoTotalRD, moneda)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-[#475569]">Total bruto + ITBIS</div>
                      <div className="font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                        {formatRD(consolidado.resumen.montoTotalRD, moneda)}
                      </div>
                    </div>
                  </div>

                  <PdfCanvasPreview
                    pdfBytes={pdfBytes}
                    fileName={resultadoPdf?.fileName ?? 'reporte_viaticos.pdf'}
                    onDownload={handleDescargarPdf}
                    fallbackContent={sheetDocumentNode}
                  />
                </div>
              ) : vistaPreview === 'firma' ? (
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <h4 className="text-sm font-bold text-[#0F2942]">
                          Aprobación y firma digital del reporte
                        </h4>
                        <p className="text-xs text-[#475569] mt-0.5">
                          Captura la firma del supervisor o del técnico para estamparla automáticamente en el PDF e impresión.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setVistaPreview('pdf')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#163a5c] min-h-[38px] whitespace-nowrap shrink-0"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ver en el PDF
                      </button>
                    </div>

                    <div
                      role="group"
                      aria-label="Seleccionar firmante del reporte"
                      className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-1"
                    >
                      <button
                        type="button"
                        aria-pressed={rolFirmaActivo === 'supervisor'}
                        onClick={() => setRolFirmaActivo('supervisor')}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors min-h-[40px] ${
                          rolFirmaActivo === 'supervisor'
                            ? 'bg-white text-[#0F2942] shadow-sm'
                            : 'text-[#475569] hover:text-[#0F2942]'
                        }`}
                      >
                        Firma Supervisor / Aprobador {firmaSupervisor ? '· Lista' : ''}
                      </button>
                      <button
                        type="button"
                        aria-pressed={rolFirmaActivo === 'tecnico'}
                        onClick={() => setRolFirmaActivo('tecnico')}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors min-h-[40px] ${
                          rolFirmaActivo === 'tecnico'
                            ? 'bg-white text-[#0F2942] shadow-sm'
                            : 'text-[#475569] hover:text-[#0F2942]'
                        }`}
                      >
                        Firma Técnico / Rendición {firmaTecnico ? '· Lista' : ''}
                      </button>
                    </div>

                    {rolFirmaActivo === 'supervisor' ? (
                      <FirmaDigitalPad
                        key="pad-supervisor"
                        value={firmaSupervisor}
                        onChange={(f) => {
                          setFirmaSupervisor(f);
                          if (f) {
                            setFeedback({
                              tipo: 'ok',
                              mensaje: `Firma de supervisor (${f.firmanteNombre || 'Aprobador'}) aplicada al PDF.`,
                            });
                          }
                        }}
                        rolPorDefecto="supervisor"
                        permitirCambiarRol={false}
                        firmanteNombreInicial={
                          !alcanceTecnico ? usuarioNombre || 'Supervisor Administrativo' : ''
                        }
                        titulo="Firma del Supervisor / Aprobador"
                        subtitulo="Se estampa en el bloque «Revisado y aprobado por» del reporte."
                        alturaPx={180}
                      />
                    ) : (
                      <FirmaDigitalPad
                        key="pad-tecnico"
                        value={firmaTecnico}
                        onChange={(f) => {
                          setFirmaTecnico(f);
                          if (f) {
                            setFeedback({
                              tipo: 'ok',
                              mensaje: `Firma de técnico (${f.firmanteNombre || 'Técnico'}) aplicada al PDF.`,
                            });
                          }
                        }}
                        rolPorDefecto="tecnico"
                        permitirCambiarRol={false}
                        firmanteNombreInicial={
                          alcanceTecnico ? usuarioNombre || 'Técnico de Campo' : ''
                        }
                        titulo="Firma del Técnico / Responsable de Campo"
                        subtitulo="Se estampa en el bloque «Elaborado / Rendido por» del reporte."
                        alturaPx={180}
                      />
                    )}
                  </div>
                </div>
              ) : vistaPreview === 'proyectos' ? (
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3">
                      <div>
                        <div className="text-xs font-bold text-[#0F2942]">
                          Totales por proyecto incluidos en el documento
                        </div>
                        <div className="text-[11px] text-[#475569]">
                          Haz clic en un proyecto para generar el PDF exclusivo de ese contrato.
                        </div>
                      </div>
                      {proyectoIdFiltro !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setProyectoIdFiltro('ALL')}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          Mostrar todos
                        </button>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold text-[#475569]">
                            <th className="px-3.5 py-2.5">Contrato / Proyecto</th>
                            <th className="px-3.5 py-2.5 text-right">Comp.</th>
                            <th className="px-3.5 py-2.5 text-right">Presupuesto</th>
                            <th className="px-3.5 py-2.5 text-right">Aprobado</th>
                            <th className="px-3.5 py-2.5 text-right">Pendiente</th>
                            <th className="px-3.5 py-2.5 text-right">Total imputado</th>
                            <th className="px-3.5 py-2.5 text-right">Saldo</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {consolidado.porProyecto.map((p) => (
                            <tr
                              key={p.proyectoId}
                              onClick={() => setProyectoIdFiltro(p.proyectoId)}
                              className="cursor-pointer hover:bg-[#F0F9FF] transition-colors"
                            >
                              <td className="px-3.5 py-2.5">
                                <div className="font-mono text-[11px] font-bold text-[#0284C7]">
                                  {p.codigoContrato}
                                </div>
                                <div className="font-medium text-[#0D1C2F]">{p.nombre}</div>
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                                {p.cantidadComprobantes}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                                {p.proyectoId === 'sin_asignar'
                                  ? '—'
                                  : formatRD(p.presupuestoRD, moneda)}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                                {formatRD(p.aprobadoEmpresaRD, moneda)}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#B45309]">
                                {formatRD(p.pendienteRD, moneda)}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-[#0F2942]">
                                {formatRD(p.totalImputadoRD, moneda)}
                              </td>
                              <td
                                className={`px-3.5 py-2.5 text-right font-mono font-bold tabular-nums ${
                                  p.excedido ? 'text-[#DC2626]' : 'text-[#15803D]'
                                }`}
                              >
                                {p.proyectoId === 'sin_asignar'
                                  ? 'Sin asignar'
                                  : formatRD(p.saldoRD, moneda)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-slate-200 bg-[#F8FAFC] font-bold text-[#0F2942]">
                            <td className="px-3.5 py-2.5">Totales consolidados</td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                              {consolidado.resumen.cantidadAprobados +
                                consolidado.resumen.cantidadPendientes}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                              {formatRD(consolidado.resumenProyectos.presupuestoTotalRD, moneda)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                              {formatRD(consolidado.resumenProyectos.aprobadoTotalRD, moneda)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#B45309]">
                              {formatRD(consolidado.resumenProyectos.pendienteTotalRD, moneda)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                              {formatRD(consolidado.resumenProyectos.totalImputadoRD, moneda)}
                            </td>
                            <td
                              className={`px-3.5 py-2.5 text-right font-mono tabular-nums ${
                                consolidado.resumenProyectos.saldoTotalRD < 0
                                  ? 'text-[#DC2626]'
                                  : 'text-[#15803D]'
                              }`}
                            >
                              {formatRD(consolidado.resumenProyectos.saldoTotalRD, moneda)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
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
