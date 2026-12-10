import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Cloud,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Satellite,
  TrendingDown,
  TrendingUp,
  Minus,
  WifiOff,
  X,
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
  agregarAnalisisAHistorialSatelital,
  calcularTendenciaNdvi,
  interpretarNdvi,
  obtenerFechaHoyAST,
  resolverEstadoSatelite,
  sumarDiasIso,
  validarRangoFechasNdvi,
} from '../domain';
import {
  extraerPoligonoWgs84DeRuta,
  solicitarCalculoNdviServidor,
} from '../services/sateliteService';
import type {
  AnalisisSatelitalParcela,
  AreaUnit,
  ClasificacionNdvi,
  ConfiguracionSateliteVersion,
  Ruta,
} from '../types/domain';
import { descargarPdfBytes, generarPdfReporteNdvi } from '../utils/ndviPdf';
import { PdfCanvasPreview } from './PdfCanvasPreview';

interface AnalisisSatelitalPanelProps {
  titulo?: string;
  parcelas: Ruta[];
  defaultParcelaId?: string;
  analisisGuardado?: AnalisisSatelitalParcela;
  historialSatelital?: AnalisisSatelitalParcela[];
  proyectoNombre?: string;
  codigoContrato?: string;
  clienteNombre?: string;
  clienteRnc?: string;
  empresaNombre?: string;
  empresaRnc?: string;
  empresaTelefono?: string;
  areaUnit?: AreaUnit;
  sateliteConfig: ConfiguracionSateliteVersion | null;
  isOnline: boolean;
  credencialesDisponibles: boolean;
  consultasHoy?: number;
  canCalculate: boolean;
  sessionToken: string;
  compact?: boolean;
  onGuardarAnalisis?: (analisis: AnalisisSatelitalParcela) => Promise<void>;
  onConsultasActualizadas?: (consultasHoy: number) => void;
}

const LEYENDA_NDVI: Array<{
  clasificacion: ClasificacionNdvi;
  etiqueta: string;
  rango: string;
  swatchClass: string;
  activeClass: string;
}> = [
  {
    clasificacion: 'suelo_desnudo',
    etiqueta: 'Suelo desnudo',
    rango: '< 0.20',
    swatchClass: 'bg-amber-700',
    activeClass: 'border-amber-300 bg-amber-50 text-amber-950',
  },
  {
    clasificacion: 'vegetacion_escasa',
    etiqueta: 'Vegetación escasa',
    rango: '0.20 – 0.50',
    swatchClass: 'bg-lime-600',
    activeClass: 'border-lime-300 bg-lime-50 text-lime-950',
  },
  {
    clasificacion: 'vegetacion_densa',
    etiqueta: 'Vegetación densa',
    rango: '> 0.50',
    swatchClass: 'bg-emerald-700',
    activeClass: 'border-emerald-300 bg-emerald-50 text-emerald-950',
  },
];

export const AnalisisSatelitalPanel: React.FC<AnalisisSatelitalPanelProps> = ({
  titulo = 'Análisis satelital NDVI (Sentinel-2)',
  parcelas,
  defaultParcelaId,
  analisisGuardado,
  historialSatelital = [],
  proyectoNombre = 'Proyecto de Campo',
  codigoContrato = 'S/N',
  clienteNombre,
  clienteRnc,
  empresaNombre = 'Sirius Topografía',
  empresaRnc,
  empresaTelefono,
  areaUnit = 'tareas',
  sateliteConfig,
  isOnline,
  credencialesDisponibles,
  consultasHoy,
  canCalculate,
  sessionToken,
  compact = false,
  onGuardarAnalisis,
  onConsultasActualizadas,
}) => {
  const hoyIso = obtenerFechaHoyAST();
  const [parcelaId, setParcelaId] = useState<string>(
    defaultParcelaId || analisisGuardado?.parcelaId || parcelas[0]?.id || ''
  );
  const [fechaInicio, setFechaInicio] = useState<string>(() =>
    analisisGuardado?.fechaInicio || sumarDiasIso(hoyIso, -45)
  );
  const [fechaFin, setFechaFin] = useState<string>(
    () => analisisGuardado?.fechaFin || hoyIso
  );
  const [incluirMiniatura, setIncluirMiniatura] = useState<boolean>(false);
  const [isCalculating, setIsCalculating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfPreviewState, setPdfPreviewState] = useState<{
    bytes: Uint8Array;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    if (defaultParcelaId) {
      setParcelaId(defaultParcelaId);
      return;
    }
    if (!parcelas.some((p) => p.id === parcelaId)) {
      setParcelaId(parcelas[0]?.id ?? '');
    }
  }, [defaultParcelaId, parcelas, parcelaId]);

  const parcelaSeleccionada = useMemo(
    () => parcelas.find((p) => p.id === parcelaId) ?? parcelas[0] ?? null,
    [parcelas, parcelaId]
  );

  const tienePoligono = Boolean(
    parcelaSeleccionada && extraerPoligonoWgs84DeRuta(parcelaSeleccionada)
  );

  const rangoCheck = useMemo(
    () => validarRangoFechasNdvi({ fechaInicio, fechaFin, hoyIso }),
    [fechaInicio, fechaFin, hoyIso]
  );

  const estadoSatelite = useMemo(
    () =>
      resolverEstadoSatelite({
        habilitado: Boolean(sateliteConfig?.habilitado),
        credencialesDisponibles,
        enLinea: isOnline,
        consultasHoy,
        limiteDiario: sateliteConfig?.limiteDiarioConsultas,
      }),
    [sateliteConfig, credencialesDisponibles, isOnline, consultasHoy]
  );

  const historialCombinado = useMemo(() => {
    if (analisisGuardado) {
      return agregarAnalisisAHistorialSatelital(historialSatelital, analisisGuardado);
    }
    return [...historialSatelital].sort((a, b) => a.fechaImagen.localeCompare(b.fechaImagen));
  }, [historialSatelital, analisisGuardado]);

  const filtroParcelaTendencia =
    parcelas.length === 1 ? parcelas[0].id : undefined;

  const tendenciaInfo = useMemo(
    () => calcularTendenciaNdvi(historialCombinado, filtroParcelaTendencia),
    [historialCombinado, filtroParcelaTendencia]
  );

  const lecturaMostrada = analisisGuardado ?? tendenciaInfo.lecturaActual ?? undefined;

  const serieGrafica = useMemo(
    () =>
      tendenciaInfo.serie.map((item) => ({
        fecha: item.fechaImagen,
        ndvi: Number(item.ndviPromedio.toFixed(3)),
        min: Number(item.ndviMinimo.toFixed(3)),
        max: Number(item.ndviMaximo.toFixed(3)),
        nubes: Number(item.porcentajeNubes.toFixed(1)),
        parcela: item.parcelaCodigo || item.parcelaId,
        clasificacion: item.etiquetaClasificacion,
      })),
    [tendenciaInfo.serie]
  );

  const interruptorActivo = Boolean(sateliteConfig?.habilitado);
  const botonHabilitado =
    interruptorActivo &&
    estadoSatelite.disponible &&
    canCalculate &&
    Boolean(onGuardarAnalisis) &&
    tienePoligono &&
    rangoCheck.valido &&
    !isCalculating;

  const handleCalcularNdvi = async () => {
    if (!sateliteConfig || !parcelaSeleccionada || !onGuardarAnalisis) return;
    setErrorMsg(null);
    setIsCalculating(true);
    try {
      const { analisis, consultasHoy: nuevoConteo } = await solicitarCalculoNdviServidor({
        sessionToken,
        ruta: parcelaSeleccionada,
        fechaInicio,
        fechaFin,
        incluirMiniatura,
        sateliteConfig,
        hoyIso,
      });
      if (typeof nuevoConteo === 'number') {
        onConsultasActualizadas?.(nuevoConteo);
      }
      await onGuardarAnalisis(analisis);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo completar el cálculo NDVI satelital.'
      );
    } finally {
      setIsCalculating(false);
    }
  };

  const handleAbrirReportePdf = () => {
    if (!lecturaMostrada) return;
    const parcelaMeta =
      parcelas.find((p) => p.id === lecturaMostrada.parcelaId) ?? parcelaSeleccionada ?? undefined;

    const { bytes, fileName } = generarPdfReporteNdvi({
      proyectoNombre,
      codigoContrato,
      clienteNombre,
      clienteRnc,
      empresaNombre,
      empresaRnc,
      empresaTelefono,
      parcela: parcelaMeta
        ? {
            codigoParcela: parcelaMeta.codigoParcela,
            nombre: parcelaMeta.nombre,
            ubicacion: parcelaMeta.ubicacion,
            provincia: parcelaMeta.provincia,
            totalAreaM2: parcelaMeta.totalAreaM2,
            totalPerimeterM: parcelaMeta.totalPerimeterM,
            centroid: parcelaMeta.centroid,
          }
        : undefined,
      areaUnit,
      analisisActual: lecturaMostrada,
      historial: tendenciaInfo.serie.length > 0 ? tendenciaInfo.serie : [lecturaMostrada],
      tendenciaResumen: tendenciaInfo.resumen,
      deltaNdvi: tendenciaInfo.deltaNdvi,
      descargar: false,
    });
    setPdfPreviewState({ bytes, fileName });
  };

  const interpretacionActiva = lecturaMostrada
    ? interpretarNdvi(lecturaMostrada.ndviPromedio)
    : null;

  return (
    <div
      className={`rounded-2xl border border-slate-200/90 bg-white ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      } space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Satellite className="h-4 w-4 text-[#0284C7] shrink-0" />
            <h3 className="text-sm font-bold text-[#0F2942]">{titulo}</h3>
          </div>
          {sateliteConfig && (
            <p className="mt-0.5 text-[11px] text-[#475569] tabular-nums">
              Configuración v{sateliteConfig.version} · Límite {sateliteConfig.limiteDiarioConsultas} consultas/día
              {typeof consultasHoy === 'number' && ` · Usadas hoy: ${consultasHoy}`}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {lecturaMostrada && (
            <button
              type="button"
              onClick={handleAbrirReportePdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[40px] whitespace-nowrap transition-colors"
            >
              <FileText className="h-3.5 w-3.5 text-[#0284C7]" />
              Reporte Técnico PDF
            </button>
          )}

          {/* Botón Calcular NDVI visible SOLO si el interruptor está activo */}
          {interruptorActivo && canCalculate && (
            <button
              type="button"
              disabled={!botonHabilitado}
              onClick={handleCalcularNdvi}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:bg-slate-200 disabled:text-slate-600 disabled:cursor-not-allowed min-h-[40px] whitespace-nowrap shrink-0 transition-colors"
            >
              {isCalculating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Calculando NDVI...
                </>
              ) : !isOnline ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  Requiere conexión
                </>
              ) : (
                <>
                  <Satellite className="h-3.5 w-3.5" />
                  Calcular NDVI
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Motivo si el interruptor está apagado o si no está disponible */}
      {!interruptorActivo ? (
        <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]">
          {estadoSatelite.motivo || 'Análisis satelital deshabilitado en la configuración de la empresa.'}
        </div>
      ) : (
        <div className="space-y-3">
          {!estadoSatelite.disponible && estadoSatelite.motivoCodigo !== 'sin_conexion' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{estadoSatelite.motivo}</span>
            </div>
          )}

          {!isOnline && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Requiere conexión para consultar Sentinel-2 en Earth Engine.</span>
            </div>
          )}

          {parcelas.length === 0 ? (
            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]">
              Carga una parcela KMZ/GeoJSON en este proyecto para habilitar el cálculo NDVI.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {parcelas.length > 1 && (
                <label className="block">
                  <span className="font-semibold text-[#475569]">Parcela KMZ</span>
                  <select
                    value={parcelaSeleccionada?.id ?? ''}
                    onChange={(e) => setParcelaId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F2942]"
                  >
                    {parcelas.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.codigoParcela} — {r.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block">
                <span className="font-semibold text-[#475569]">Fecha inicial</span>
                <input
                  type="date"
                  value={fechaInicio}
                  max={hoyIso}
                  onChange={(e) => setFechaInicio(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F2942]"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-[#475569]">Fecha final</span>
                <input
                  type="date"
                  value={fechaFin}
                  max={hoyIso}
                  onChange={(e) => setFechaFin(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F2942]"
                />
              </label>

              <label className="flex items-end pb-2 gap-2 cursor-pointer select-none text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={incluirMiniatura}
                  onChange={(e) => setIncluirMiniatura(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0284C7]"
                />
                <span className="inline-flex items-center gap-1 font-medium">
                  <ImageIcon className="h-3.5 w-3.5 text-[#0284C7]" />
                  Incluir miniatura
                </span>
              </label>
            </div>
          )}

          {!rangoCheck.valido && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-[#93000A]">
              {rangoCheck.error}
            </div>
          )}

          {parcelaSeleccionada && !tienePoligono && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              La parcela seleccionada no tiene un polígono cerrado válido en WGS84.
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-[#93000A]">
              {errorMsg}
            </div>
          )}
        </div>
      )}

      {/* Resultado guardado en el proyecto (no se recalcula automáticamente) */}
      {lecturaMostrada && interpretacionActiva && (
        <div className="border-t border-slate-200/80 pt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] tabular-nums">
            <span>
              Último cálculo guardado · Parcela{' '}
              <strong className="font-mono text-[#0F2942]">
                {lecturaMostrada.parcelaCodigo || lecturaMostrada.parcelaId}
              </strong>
              {lecturaMostrada.parcelaNombre ? ` (${lecturaMostrada.parcelaNombre})` : ''}
            </span>
            <span>
              Calculado: {lecturaMostrada.fechaCalculoIso} · Rango {lecturaMostrada.fechaInicio} →{' '}
              {lecturaMostrada.fechaFin} · Config v{lecturaMostrada.configVersion}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
              <div className="text-[11px] text-[#475569]">NDVI promedio</div>
              <div className="mt-1 font-mono text-lg font-bold text-[#0F2942] tabular-nums">
                {lecturaMostrada.ndviPromedio.toFixed(2)}
              </div>
              <div className="text-[11px] font-semibold text-[#15803D]">
                {interpretacionActiva.etiqueta}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
              <div className="text-[11px] text-[#475569]">Rango NDVI</div>
              <div className="mt-1 font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                {lecturaMostrada.ndviMinimo.toFixed(2)} a {lecturaMostrada.ndviMaximo.toFixed(2)}
              </div>
              <div className="text-[11px] text-[#475569]">Mínimo – Máximo</div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
              <div className="text-[11px] text-[#475569] flex items-center gap-1">
                <CalendarDays className="h-3 w-3 text-[#0284C7]" />
                Fecha de imagen
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                {lecturaMostrada.fechaImagen}
              </div>
              <div className="text-[11px] text-[#475569]">Escena más reciente</div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3">
              <div className="text-[11px] text-[#475569] flex items-center gap-1">
                <Cloud className="h-3 w-3 text-[#0284C7]" />
                Nubosidad
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                {lecturaMostrada.porcentajeNubes.toFixed(1)}%
              </div>
              <div className="text-[11px] text-[#475569]">Filtro &lt; 20% + SCL</div>
            </div>
          </div>

          {/* Leyenda explícita de clasificación NDVI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {LEYENDA_NDVI.map((item) => {
              const esActual = interpretacionActiva.clasificacion === item.clasificacion;
              return (
                <div
                  key={item.clasificacion}
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                    esActual
                      ? item.activeClass
                      : 'border-slate-200/80 bg-white text-[#475569]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-sm shrink-0 ${item.swatchClass}`}
                    />
                    <span className={esActual ? 'font-bold truncate' : 'font-medium truncate'}>
                      {item.etiqueta}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] shrink-0 tabular-nums">
                    {item.rango}
                    {esActual ? ' · Actual' : ''}
                  </span>
                </div>
              );
            })}
          </div>

          {lecturaMostrada.miniaturaDataUrl && (
            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3">
              <img
                src={lecturaMostrada.miniaturaDataUrl}
                alt={`Miniatura NDVI de parcela ${lecturaMostrada.parcelaCodigo || lecturaMostrada.parcelaId}`}
                referrerPolicy="no-referrer"
                className="h-32 w-48 rounded-lg border border-slate-200 object-cover bg-slate-100"
              />
              <div className="text-xs text-[#475569] space-y-1">
                <div className="font-semibold text-[#0F2942]">Miniatura NDVI Sentinel-2</div>
                <p>
                  Generada bajo demanda para la parcela{' '}
                  <strong className="font-mono">{lecturaMostrada.parcelaCodigo}</strong>. Escala de suelo desnudo (ámbar) a vegetación densa (verde).
                </p>
              </div>
            </div>
          )}

          {/* Evolución multitemporal NDVI */}
          {serieGrafica.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#0F2942]">
                    Evolución multitemporal NDVI ({serieGrafica.length}{' '}
                    {serieGrafica.length === 1 ? 'lectura' : 'lecturas'})
                  </div>
                  <p className="text-[11px] text-[#475569]">{tendenciaInfo.resumen}</p>
                </div>

                {tendenciaInfo.deltaNdvi !== null && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums ${
                      tendenciaInfo.tendencia === 'mejora'
                        ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                        : tendenciaInfo.tendencia === 'descenso'
                        ? 'border-amber-300 bg-amber-50 text-[#B45309]'
                        : 'border-slate-200 bg-white text-[#475569]'
                    }`}
                  >
                    {tendenciaInfo.tendencia === 'mejora' ? (
                      <TrendingUp className="h-3.5 w-3.5" />
                    ) : tendenciaInfo.tendencia === 'descenso' ? (
                      <TrendingDown className="h-3.5 w-3.5" />
                    ) : (
                      <Minus className="h-3.5 w-3.5" />
                    )}
                    {tendenciaInfo.deltaNdvi >= 0 ? '+' : ''}
                    {tendenciaInfo.deltaNdvi.toFixed(2)} pts
                  </span>
                )}
              </div>

              {serieGrafica.length >= 2 && (
                <div className="h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
                    <AreaChart
                      data={serieGrafica}
                      margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="ndviAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#15803D" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#0284C7" stopOpacity={0.03} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="fecha"
                        tick={{ fontSize: 10, fill: '#475569' }}
                        tickMargin={6}
                      />
                      <YAxis
                        domain={[-0.1, 1]}
                        ticks={[0, 0.2, 0.5, 0.8, 1]}
                        tick={{ fontSize: 10, fill: '#475569' }}
                      />
                      <Tooltip
                        formatter={(value: unknown) => [
                          Number(value).toFixed(2),
                          'NDVI promedio',
                        ]}
                        labelFormatter={(label) => `Imagen ${label}`}
                        contentStyle={{
                          borderRadius: '10px',
                          borderColor: '#CBD5E1',
                          fontSize: '11px',
                        }}
                      />
                      <ReferenceLine
                        y={0.2}
                        stroke="#B45309"
                        strokeDasharray="4 4"
                        label={{
                          value: '0.20 Suelo',
                          position: 'insideBottomRight',
                          fontSize: 9,
                          fill: '#B45309',
                        }}
                      />
                      <ReferenceLine
                        y={0.5}
                        stroke="#15803D"
                        strokeDasharray="4 4"
                        label={{
                          value: '0.50 Densa',
                          position: 'insideTopRight',
                          fontSize: 9,
                          fill: '#15803D',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="ndvi"
                        stroke="#0284C7"
                        strokeWidth={2.2}
                        fill="url(#ndviAreaGrad)"
                        dot={{ r: 3.5, fill: '#0F2942', strokeWidth: 1.5, stroke: '#fff' }}
                        activeDot={{ r: 5 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[#475569] font-semibold">
                      <th className="px-3 py-2">Imagen</th>
                      <th className="px-3 py-2">Parcela</th>
                      <th className="px-3 py-2 text-right">NDVI</th>
                      <th className="px-3 py-2 text-right">Rango</th>
                      <th className="px-3 py-2 text-right">Nubes</th>
                      <th className="px-3 py-2">Clasificación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...tendenciaInfo.serie].reverse().map((item, idx) => (
                      <tr key={`${item.parcelaId}-${item.fechaImagen}-${idx}`}>
                        <td className="px-3 py-2 font-mono font-semibold text-[#0F2942] whitespace-nowrap">
                          {item.fechaImagen}
                        </td>
                        <td className="px-3 py-2 font-mono text-[#475569] whitespace-nowrap">
                          {item.parcelaCodigo || item.parcelaId}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-[#0F2942] tabular-nums">
                          {item.ndviPromedio.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#475569] tabular-nums whitespace-nowrap">
                          {item.ndviMinimo.toFixed(2)} – {item.ndviMaximo.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#475569] tabular-nums">
                          {item.porcentajeNubes.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-[#334155] whitespace-nowrap">
                          {item.etiquetaClasificacion}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal in-app de previsualización de Reporte Técnico NDVI PDF */}
      {pdfPreviewState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/70 backdrop-blur-[2px] p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-preview-ndvi-pdf"
        >
          <div className="w-full max-w-4xl max-h-[92dvh] rounded-2xl border border-slate-200 bg-white shadow-2xl flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3">
              <div className="min-w-0">
                <h4
                  id="titulo-preview-ndvi-pdf"
                  className="text-sm font-bold text-[#0F2942] truncate"
                >
                  Reporte Técnico Satelital NDVI
                </h4>
                <p className="text-[11px] font-mono text-[#475569] truncate">
                  {pdfPreviewState.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    descargarPdfBytes(pdfPreviewState.bytes, pdfPreviewState.fileName)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[38px]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPdfPreviewState(null)}
                  className="rounded-xl border border-slate-200 bg-white p-2 text-[#475569] hover:bg-slate-100 min-h-[38px] min-w-[38px] flex items-center justify-center"
                  aria-label="Cerrar vista previa PDF"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-hidden p-3 sm:p-4 flex flex-col">
              <PdfCanvasPreview
                pdfBytes={pdfPreviewState.bytes}
                fileName={pdfPreviewState.fileName}
                onDownload={() =>
                  descargarPdfBytes(pdfPreviewState.bytes, pdfPreviewState.fileName)
                }
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
