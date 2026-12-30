import React, { useMemo, useState } from 'react';
import { SplitText } from './reactbits/SplitText';
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSignature,
  FileText,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Satellite,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  MENSAJE_ENLACE_NO_DISPONIBLE,
  formatearAvisoSoloLecturaCliente,
  type VistaClienteProyecto,
} from '../domain';
import type { DecisionClientePortal, FirmaDigitalViatico } from '../types/domain';
import { generarPdfCotizacionCliente } from '../utils/cotizacionPdf';
import { formatRD } from '../utils/geodesy';
import { generarPdfReporteNdvi } from '../utils/ndviPdf';
import { FirmaDigitalPad } from './FirmaDigitalPad';
import { SiriusEmblem } from './SiriusLogo';
import { ThemeToggleButton } from './ThemeToggleButton';

const PortalParcelasMap = React.lazy(() =>
  import('./PortalParcelasMap').then((mod) => ({ default: mod.PortalParcelasMap }))
);

interface VistaPublicaClienteProps {
  loading?: boolean;
  disponible: boolean;
  mensajeError?: string;
  vista?: VistaClienteProyecto;
  onEnviarRespuesta?: (input: {
    decision: DecisionClientePortal;
    nombreFirmante: string;
    cargoORelacion?: string;
    comentario?: string;
    firmaDataUrl?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const VistaPublicaCliente: React.FC<VistaPublicaClienteProps> = ({
  loading = false,
  disponible,
  mensajeError,
  vista,
  onEnviarRespuesta,
}) => {
  const [decision, setDecision] = useState<DecisionClientePortal>('aprobado');
  const [nombreFirmante, setNombreFirmante] = useState<string>('');
  const [cargoORelacion, setCargoORelacion] = useState<string>('');
  const [comentario, setComentario] = useState<string>('');
  const [firmaPadValue, setFirmaPadValue] = useState<FirmaDigitalViatico | null>(null);
  const [editandoRespuesta, setEditandoRespuesta] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);

  const ndviSerieGrafica = useMemo(() => {
    const serie = vista?.ndviResumen?.lecturasNdvi ?? [];
    return serie.map((item) => ({
      fecha: item.fechaImagen,
      ndvi: Number(item.ndviPromedio.toFixed(3)),
      nubes: Number(item.porcentajeNubes.toFixed(1)),
    }));
  }, [vista?.ndviResumen?.lecturasNdvi]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3 shadow-sm">
          <div className="mx-auto h-10 w-10 rounded-full border-2 border-[#0284C7] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-[#0F2942]">Cargando información del proyecto...</p>
        </div>
      </div>
    );
  }

  if (!disponible || !vista) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-[#0F2942]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-[#0F2942]">
              {mensajeError || MENSAJE_ENLACE_NO_DISPONIBLE}
            </h1>
            <p className="text-xs text-[#475569] leading-relaxed">
              Solicita un nuevo enlace directamente a la empresa emisora si necesitas consultar esta información.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const esCotizacion = vista.alcance === 'cotizacion';
  const respuestaExistente = vista.respuestaCliente;
  const mostrarFormulario = !respuestaExistente || editandoRespuesta;

  const handleDescargarCotizacionPdf = () => {
    if (vista.alcance !== 'cotizacion') return;
    generarPdfCotizacionCliente(vista, true);
  };

  const handleDescargarNdviPdf = () => {
    if (!vista.ndviResumen) return;
    const parcelaRef = vista.parcelasMapa?.find(
      (p) => p.id === vista.ndviResumen?.actual.parcelaId
    ) ?? vista.parcelasMapa?.[0];

    generarPdfReporteNdvi({
      proyectoNombre: vista.proyecto.nombre,
      codigoContrato: vista.proyecto.codigoContrato,
      clienteNombre: vista.cliente.nombre,
      clienteRnc: vista.cliente.rnc,
      empresaNombre: vista.empresa.nombre,
      empresaRnc: vista.empresa.rnc,
      empresaTelefono: vista.empresa.telefonoContacto,
      parcela: parcelaRef
        ? {
            codigoParcela: parcelaRef.codigoParcela,
            nombre: parcelaRef.nombre,
            ubicacion: parcelaRef.ubicacion,
            provincia: parcelaRef.provincia,
            totalAreaM2: parcelaRef.totalAreaM2,
            totalPerimeterM: parcelaRef.totalPerimeterM,
            centroid: parcelaRef.centroid,
          }
        : undefined,
      areaUnit: 'tareas',
      analisisActual: vista.ndviResumen.actual,
      historial: vista.ndviResumen.lecturasNdvi,
      tendenciaResumen: vista.ndviResumen.tendenciaResumen,
      deltaNdvi: vista.ndviResumen.deltaNdvi,
      descargar: true,
    });
  };

  const handleCopiarResumen = async () => {
    const lineas = [
      `*${vista.empresa.nombre}* · ${esCotizacion ? 'Cotización' : 'Avance Técnico'}`,
      `Proyecto: ${vista.proyecto.nombre} (${vista.proyecto.codigoContrato})`,
      `Cliente: ${vista.cliente.nombre}`,
      esCotizacion
        ? `Total cotizado: ${formatRD(vista.valorTotalRD)}`
        : `Progreso general: ${vista.progresoPct}% (${vista.servicios.length} servicios · ${vista.rutas.length} parcelas)`,
      `Estado: ${vista.proyecto.estadoCliente}`,
    ];
    try {
      await navigator.clipboard.writeText(lineas.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleEnviarFirma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onEnviarRespuesta) return;
    setSubmitError(null);
    setSubmitSuccess(null);
    setIsSubmitting(true);
    try {
      const res = await onEnviarRespuesta({
        decision,
        nombreFirmante,
        cargoORelacion: cargoORelacion.trim() || undefined,
        comentario: comentario.trim() || undefined,
        firmaDataUrl:
          decision === 'aprobado' ? firmaPadValue?.imagenDataUrl : undefined,
      });
      if (!res.ok) {
        setSubmitError(res.error || 'No se pudo registrar tu respuesta.');
      } else {
        setEditandoRespuesta(false);
        setSubmitSuccess(
          decision === 'aprobado'
            ? esCotizacion
              ? 'Cotización aprobada y firmada correctamente.'
              : 'Conformidad de avance registrada correctamente.'
            : 'Tus observaciones fueron enviadas al equipo encargado.'
        );
      }
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : 'No se pudo enviar tu respuesta.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#0F2942] flex flex-col">
      {/* Encabezado limpio de la empresa emisora (sin menús internos) */}
      <header className="border-b border-[#0F2942]/[0.08] bg-[#091A2C] text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <SiriusEmblem size="xl" className="border-white/25" />
            <div className="min-w-0">
              <div className="text-base sm:text-lg font-bold tracking-tight text-white">
                {vista.empresa.nombre}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sky-200 font-mono">
                <span>RNC {vista.empresa.rnc}</span>
                {vista.empresa.telefonoContacto && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" />
                    {vista.empresa.telefonoContacto}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-sky-100">
              <Lock className="h-3.5 w-3.5 text-sky-300 shrink-0" />
              <span>{esCotizacion ? 'Portal de Cotización' : 'Portal de Avance Técnico'}</span>
            </div>
            <ThemeToggleButton variant="onDark" />
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Tarjeta resumen del proyecto y cliente */}
        <section className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#0F2942]/[0.06] pb-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex flex-wrap items-center gap-2 text-xs font-mono text-[#0284C7] font-semibold">
                <span>{vista.proyecto.codigoContrato}</span>
                <span className="text-slate-300">·</span>
                <span className="text-[#475569]">Emitido {vista.fechaEmision}</span>
              </div>
              <h1 className="text-xl sm:text-[26px] font-semibold tracking-[-0.024em] text-[#0F2942] leading-snug">
                <SplitText text={vista.proyecto.nombre} delay={16} duration={0.42} fromY={10} />
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start">
              <span className="inline-flex items-center font-mono text-xs font-semibold text-[#0369A1] whitespace-nowrap">
                {vista.proyecto.estadoCliente}
              </span>
              <button
                type="button"
                onClick={() => void handleCopiarResumen()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] min-h-[34px] transition-colors"
              >
                {copiedSummary ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    Resumen copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#0284C7]" />
                    Copiar resumen
                  </>
                )}
              </button>
              {esCotizacion && (
                <button
                  type="button"
                  onClick={handleDescargarCotizacionPdf}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0284C7] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0369A1] min-h-[34px] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Cotización PDF
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                Servicios
              </div>
              <div className="font-mono text-sm font-bold text-[#0F2942] mt-0.5 tabular-nums">
                {vista.servicios.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                Parcelas
              </div>
              <div className="font-mono text-sm font-bold text-[#0F2942] mt-0.5 tabular-nums">
                {vista.alcance === 'avance' ? vista.rutas.length : vista.parcelasMapa?.length ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                {esCotizacion ? 'Monto total' : 'Avance'}
              </div>
              <div className="font-mono text-sm font-bold text-[#0284C7] mt-0.5 tabular-nums">
                {esCotizacion ? formatRD(vista.valorTotalRD) : `${vista.progresoPct}%`}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                Confirmación
              </div>
              <div className="text-xs font-bold text-[#0F2942] mt-0.5 truncate">
                {respuestaExistente
                  ? respuestaExistente.decision === 'aprobado'
                    ? 'Aprobado'
                    : 'Con observaciones'
                  : 'Pendiente'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#475569]">
                <Building2 className="h-3.5 w-3.5 text-[#0284C7]" />
                Cliente
              </div>
              <div className="text-sm font-bold text-[#0F2942]">{vista.cliente.nombre}</div>
              {vista.cliente.rnc && (
                <div className="font-mono text-[#475569]">RNC {vista.cliente.rnc}</div>
              )}
            </div>

            {esCotizacion ? (
              <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#475569]">
                  <FileText className="h-3.5 w-3.5 text-[#0284C7]" />
                  Condiciones de pago
                </div>
                <div className="text-sm font-semibold text-[#0F2942]">
                  {vista.proyecto.condicionesPago || 'Según acuerdo contractual vigente'}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#475569]">Progreso general</span>
                  <span className="font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                    {vista.progresoPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all ${
                      vista.progresoPct >= 100 ? 'bg-[#15803D]' : 'bg-[#0284C7]'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, vista.progresoPct))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Alcance 1: Cotización */}
        {esCotizacion && (
          <section className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white overflow-hidden">
            <div className="border-b border-[#0F2942]/[0.06] bg-[#FAFAFC] px-5 py-3.5 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F2942]">
                Servicios incluidos en cotización ({vista.servicios.length})
              </h2>
            </div>

            {vista.servicios.length === 0 ? (
              <div className="p-5 text-xs text-[#475569]">
                Resumen consolidado del contrato sin desglose individual registrado.
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {vista.servicios.map((srv, idx) => (
                    <div key={`${srv.nombre}-${idx}`} className="p-4 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-[#0F2942]">{srv.nombre}</span>
                      <span className="font-mono text-xs font-bold text-[#0F2942] tabular-nums shrink-0">
                        {formatRD(srv.cotizacionRD)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                        <th className="px-5 py-3">Concepto / Servicio</th>
                        <th className="px-5 py-3 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vista.servicios.map((srv, idx) => (
                        <tr key={`${srv.nombre}-${idx}`}>
                          <td className="px-5 py-3 font-medium text-[#0F2942]">{srv.nombre}</td>
                          <td className="px-5 py-3 text-right font-mono font-semibold text-[#0F2942] tabular-nums">
                            {formatRD(srv.cotizacionRD)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="border-t border-slate-200 bg-[#F8FAFC] px-5 py-4 flex items-center justify-between gap-4">
              <span className="text-xs sm:text-sm font-bold text-[#0F2942]">
                Valor total cotizado
              </span>
              <span className="font-mono text-lg sm:text-xl font-bold text-[#0F2942] tabular-nums">
                {formatRD(vista.valorTotalRD)}
              </span>
            </div>
          </section>
        )}

        {/* Alcance 2: Avance de obra / campo (sin montos ni datos internos) */}
        {!esCotizacion && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs">
              <div className="border-b border-slate-200/80 bg-[#F8FAFC] px-5 py-3.5">
                <h2 className="text-sm font-bold text-[#0F2942]">
                  Servicios y fechas registradas ({vista.servicios.length})
                </h2>
              </div>

              {vista.servicios.length === 0 ? (
                <div className="p-5 text-xs text-[#475569]">
                  No hay servicios activos registrados en este momento.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {vista.servicios.map((srv, idx) => (
                    <div
                      key={`${srv.nombre}-${idx}`}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0F2942]">
                          <CheckCircle2 className="h-4 w-4 text-[#0284C7] shrink-0" />
                          <span>{srv.nombre}</span>
                        </div>
                        <div className="font-mono text-[11px] text-[#475569] pl-6">
                          {srv.fechaRealInicio ? `Inicio: ${srv.fechaRealInicio}` : 'Pendiente de inicio'}
                          {srv.fechaRealFin ? ` · Finalización: ${srv.fechaRealFin}` : ''}
                        </div>
                      </div>
                      <span className="inline-flex items-center self-start sm:self-auto rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#0F2942] whitespace-nowrap">
                        {srv.estadoCliente}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs">
              <div className="border-b border-slate-200/80 bg-[#F8FAFC] px-5 py-3.5">
                <h2 className="text-sm font-bold text-[#0F2942]">
                  Parcelas y frentes de trabajo ({vista.rutas.length})
                </h2>
              </div>

              {vista.rutas.length === 0 ? (
                <div className="p-5 text-xs text-[#475569]">
                  Sin parcelas activas registradas para este proyecto.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {vista.rutas.map((ruta, idx) => (
                    <div
                      key={`${ruta.codigoParcela}-${idx}`}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                        <MapPin className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5 sm:mt-0" />
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-[#0F2942]">
                            {ruta.codigoParcela}
                          </span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="font-semibold text-[#334155]">{ruta.nombre}</span>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#475569] pl-6 sm:pl-0 shrink-0">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        Prevista: {ruta.fechaPrevista}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Mapa interactivo de polígonos y descarga GeoJSON / KML */}
        {vista.parcelasMapa && vista.parcelasMapa.length > 0 && (
          <React.Suspense
            fallback={
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 text-center text-xs text-[#475569]">
                Cargando mapa interactivo de parcelas...
              </section>
            }
          >
            <PortalParcelasMap
              parcelas={vista.parcelasMapa}
              codigoContrato={vista.proyecto.codigoContrato}
            />
          </React.Suspense>
        )}

        {/* Resumen satelital NDVI del proyecto */}
        {vista.ndviResumen && (
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <Satellite className="h-4 w-4 text-[#0284C7]" />
                  <h2 className="text-sm font-bold text-[#0F2942]">
                    Salud Vegetal Satelital (Sentinel-2 NDVI)
                  </h2>
                </div>
                <p className="mt-0.5 text-[11px] text-[#475569]">
                  {vista.ndviResumen.tendenciaResumen}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDescargarNdviPdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[38px]"
              >
                <Download className="h-3.5 w-3.5 text-[#0284C7]" />
                Reporte Técnico PDF
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
                <div className="text-[11px] text-[#475569]">NDVI promedio</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#0F2942] tabular-nums">
                  {vista.ndviResumen.actual.ndviPromedio.toFixed(2)}
                </div>
                <div className="text-[11px] font-semibold text-[#15803D]">
                  {vista.ndviResumen.actual.etiquetaClasificacion}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
                <div className="text-[11px] text-[#475569]">Rango observado</div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                  {vista.ndviResumen.actual.ndviMinimo.toFixed(2)} –{' '}
                  {vista.ndviResumen.actual.ndviMaximo.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#475569]">Mínimo a máximo</div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
                <div className="text-[11px] text-[#475569]">Fecha imagen</div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                  {vista.ndviResumen.actual.fechaImagen}
                </div>
                <div className="text-[11px] text-[#475569]">Escena limpia</div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
                <div className="text-[11px] text-[#475569]">Nubosidad</div>
                <div className="mt-1 font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                  {vista.ndviResumen.actual.porcentajeNubes.toFixed(1)}%
                </div>
                <div className="text-[11px] text-[#475569]">
                  {vista.ndviResumen.deltaNdvi !== null
                    ? `Delta: ${vista.ndviResumen.deltaNdvi >= 0 ? '+' : ''}${vista.ndviResumen.deltaNdvi.toFixed(2)}`
                    : 'Lectura base'}
                </div>
              </div>
            </div>

            {ndviSerieGrafica.length >= 2 && (
              <div className="h-[190px] w-full rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
                  <AreaChart
                    data={ndviSerieGrafica}
                    margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="fecha" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis domain={[-0.1, 1]} ticks={[0, 0.2, 0.5, 0.8, 1]} tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip
                      formatter={(value: unknown) => [Number(value).toFixed(2), 'NDVI']}
                      labelFormatter={(label) => `Imagen ${label}`}
                    />
                    <ReferenceLine y={0.2} stroke="#B45309" strokeDasharray="4 4" />
                    <ReferenceLine y={0.5} stroke="#15803D" strokeDasharray="4 4" />
                    <Area
                      type="monotone"
                      dataKey="ndvi"
                      stroke="#0284C7"
                      strokeWidth={2}
                      fill="#BAE6FD"
                      fillOpacity={0.35}
                      dot={{ r: 3, fill: '#0F2942' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}

            {vista.ndviResumen.actual.miniaturaDataUrl && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
                <img
                  src={vista.ndviResumen.actual.miniaturaDataUrl}
                  alt="Mapa de vigorosidad NDVI Sentinel-2"
                  referrerPolicy="no-referrer"
                  className="h-28 w-44 rounded-lg border border-slate-200 object-cover bg-slate-100"
                />
                <div className="text-xs text-[#475569] space-y-1">
                  <div className="font-semibold text-[#0F2942]">Vista satelital de vigor vegetal</div>
                  <p>
                    Tonos verdes indican mayor vigor fotosintético (&gt; 0.50); tonos ámbar representan suelo expuesto o baja cobertura (&lt; 0.20).
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Aprobación digital / Observaciones del cliente */}
        {onEnviarRespuesta && (
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-[#0284C7]" />
                <h2 className="text-sm font-bold text-[#0F2942]">
                  {esCotizacion
                    ? 'Aprobación de Cotización o Comentarios'
                    : 'Conformidad de Avance o Comentarios'}
                </h2>
              </div>
              {respuestaExistente && !editandoRespuesta && (
                <button
                  type="button"
                  onClick={() => {
                    setDecision(respuestaExistente.decision);
                    setNombreFirmante(respuestaExistente.nombreFirmante);
                    setCargoORelacion(respuestaExistente.cargoORelacion || '');
                    setComentario(respuestaExistente.comentario || '');
                    setEditandoRespuesta(true);
                    setSubmitSuccess(null);
                  }}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-100"
                >
                  Actualizar respuesta
                </button>
              )}
            </div>

            {submitSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-[#15803D]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{submitSuccess}</span>
              </div>
            )}

            {respuestaExistente && !mostrarFormulario ? (
              <div
                className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  respuestaExistente.decision === 'aprobado'
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div className="space-y-1 text-xs">
                  <div
                    className={`font-bold ${
                      respuestaExistente.decision === 'aprobado'
                        ? 'text-[#15803D]'
                        : 'text-[#92400E]'
                    }`}
                  >
                    {respuestaExistente.decision === 'aprobado'
                      ? esCotizacion
                        ? 'Cotización aprobada con firma digital'
                        : 'Conformidad de avance firmada'
                      : 'Observaciones enviadas por el cliente'}
                  </div>
                  <div className="text-[#0F2942] font-semibold">
                    {respuestaExistente.nombreFirmante}
                    {respuestaExistente.cargoORelacion
                      ? ` · ${respuestaExistente.cargoORelacion}`
                      : ''}
                  </div>
                  <div className="font-mono text-[11px] text-[#475569]">
                    Registrado: {respuestaExistente.fechaAST}
                  </div>
                  {respuestaExistente.comentario && (
                    <p className="text-[#334155] pt-1">“{respuestaExistente.comentario}”</p>
                  )}
                </div>

                {respuestaExistente.firmaDataUrl && (
                  <div className="rounded-xl border border-slate-200 bg-white p-2 shrink-0">
                    <img
                      src={respuestaExistente.firmaDataUrl}
                      alt={`Firma digital de ${respuestaExistente.nombreFirmante}`}
                      className="h-20 w-44 object-contain"
                    />
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleEnviarFirma} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDecision('aprobado');
                      setSubmitError(null);
                    }}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 font-semibold min-h-[44px] transition-colors ${
                      decision === 'aprobado'
                        ? 'border-[#0F2942] bg-[#0F2942] text-white'
                        : 'border-slate-200 bg-[#F8FAFC] text-[#0F2942] hover:bg-slate-100'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {esCotizacion ? 'Aprobar cotización' : 'Confirmar conformidad'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDecision('observaciones');
                      setSubmitError(null);
                    }}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2.5 font-semibold min-h-[44px] transition-colors ${
                      decision === 'observaciones'
                        ? 'border-[#0284C7] bg-[#0284C7] text-white'
                        : 'border-slate-200 bg-[#F8FAFC] text-[#0F2942] hover:bg-slate-100'
                    }`}
                  >
                    <MessageSquare className="h-4 w-4" />
                    Enviar observaciones
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#334155]">Nombre completo</span>
                    <input
                      type="text"
                      required
                      value={nombreFirmante}
                      onChange={(e) => setNombreFirmante(e.target.value)}
                      placeholder="Ej. Ing. Roberto Castillo"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#334155]">Cargo o relación (opcional)</span>
                    <input
                      type="text"
                      value={cargoORelacion}
                      onChange={(e) => setCargoORelacion(e.target.value)}
                      placeholder="Ej. Propietario / Director de Obra"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-[#334155]">
                    {decision === 'observaciones'
                      ? 'Observaciones o ajustes solicitados'
                      : 'Comentario adicional (opcional)'}
                  </span>
                  <textarea
                    rows={2}
                    required={decision === 'observaciones'}
                    value={comentario}
                    onChange={(e) => setComentario(e.target.value)}
                    placeholder={
                      decision === 'observaciones'
                        ? 'Indica qué punto de la cotización, parcela o entrega requiere revisión...'
                        : 'Notas o instrucciones de acceso para la brigada...'
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2942] focus:border-[#0284C7] focus:outline-none"
                  />
                </label>

                {decision === 'aprobado' && (
                  <FirmaDigitalPad
                    value={firmaPadValue}
                    onChange={setFirmaPadValue}
                    ocultarCamposRolYNombre
                    obligatorio
                    titulo="Firma digital de aceptación"
                    subtitulo="Dibuja tu firma con el dedo o ratón para validar la aprobación."
                    placeholderFirma="Firma del cliente o representante autorizado"
                    alturaPx={140}
                  />
                )}

                {submitError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    {submitError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {editandoRespuesta && (
                    <button
                      type="button"
                      onClick={() => setEditandoRespuesta(false)}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#475569] hover:bg-slate-50 min-h-[42px]"
                    >
                      Cancelar
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0F2942] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50 min-h-[42px] transition-colors"
                  >
                    <FileSignature className="h-4 w-4" />
                    {isSubmitting
                      ? 'Registrando...'
                      : decision === 'aprobado'
                      ? esCotizacion
                        ? 'Firmar y aprobar cotización'
                        : 'Firmar conformidad'
                      : 'Enviar observaciones'}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 py-4 text-center text-xs text-[#475569]">
          {formatearAvisoSoloLecturaCliente(vista.empresa.nombre)}
        </div>
      </footer>
    </div>
  );
};

