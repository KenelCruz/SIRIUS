import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  RefreshCw,
  RotateCcw,
  Sun,
  WifiOff,
} from 'lucide-react';
import {
  clasificarCodigoWmo,
  crearConfiguracionInicialEmpresa,
  etiquetaFuenteClima,
  evaluarClimaParaServicios,
  formatearDireccionViento,
  obtenerFechaHoyAST,
  obtenerServiciosVigentes,
  type CategoriaWmoClima,
  type DatosClimaDiario,
  type DiaPronosticoClima,
  type EvaluacionClimaServicio,
  type NivelViabilidadClimatica,
  type ResumenClimaOperativo,
  type ServicioClimaInput,
  type VentanaHorariaClima,
} from '../domain';
import { obtenerClimaPorCoordenadasYFecha } from '../services/climaService';

interface CatalogoServicioMin {
  codigo: string;
  nombre: string;
  subtitulo?: string;
}

interface ClimaOperativoCardProps {
  centroid: { lat: number; lon: number; elev?: number };
  fechaIso: string;
  modo: 'cotizador' | 'visor';
  serviciosAEvaluar?: ServicioClimaInput[];
  catalogoServicios?: CatalogoServicioMin[];
  ubicacionLabel?: string;
  parcelaCodigo?: string;
  sessionToken?: string;
  isOnline?: boolean;
  compact?: boolean;
  onResumenChange?: (resumen: ResumenClimaOperativo | null) => void;
}

const DEFAULT_CATALOGO_SERVICIOS: CatalogoServicioMin[] = obtenerServiciosVigentes(
  crearConfiguracionInicialEmpresa('default')
).map((s) => ({
  codigo: s.codigo,
  nombre: s.nombre,
  subtitulo: s.subtitulo,
}));

function iconoCategoriaClima(categoria: CategoriaWmoClima, className = 'h-5 w-5') {
  switch (categoria) {
    case 'despejado':
      return <Sun className={`${className} text-amber-500`} />;
    case 'nublado':
    case 'niebla':
      return <CloudSun className={`${className} text-sky-600`} />;
    case 'llovizna':
    case 'lluvia':
      return <CloudRain className={`${className} text-sky-700`} />;
    case 'tormenta':
      return <CloudLightning className={`${className} text-rose-600`} />;
  }
}

function formatearHoraCorta(iso?: string): string | null {
  if (!iso || iso.length < 16) return null;
  return iso.slice(11, 16);
}

function formatearDiaPronostico(fechaIso: string, hoyIso: string): {
  diaCorto: string;
  fechaCorta: string;
} {
  if (fechaIso === hoyIso) {
    return { diaCorto: 'Hoy', fechaCorta: fechaIso.slice(5) };
  }
  const dt = new Date(`${fechaIso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) {
    return { diaCorto: fechaIso, fechaCorta: '' };
  }
  const diaRaw = new Intl.DateTimeFormat('es-DO', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(dt);
  const fechaCorta = new Intl.DateTimeFormat('es-DO', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
  const diaCorto = diaRaw.charAt(0).toUpperCase() + diaRaw.slice(1).replace(/\.$/, '');
  return { diaCorto, fechaCorta };
}

function nombreCortoServicio(nombre: string): string {
  const n = nombre.toLowerCase();
  if (n.includes('drone') || n.includes('dron') || n.includes('lidar')) return 'Dron & LiDAR';
  if (n.includes('rtk')) return 'RTK / GNSS';
  if (n.includes('deslinde')) return 'Deslinde';
  if (n.includes('ingenier')) return 'Ingeniería';
  if (n.includes('arquitect')) return 'Arquitectura';
  return nombre.length > 14 ? `${nombre.slice(0, 12)}…` : nombre;
}

function construirClimaDesdePronosticoDia(
  base: DatosClimaDiario,
  dia: DiaPronosticoClima
): DatosClimaDiario {
  const esMismoDia = dia.fechaIso === base.fechaEfectivaIso;
  return {
    ...base,
    fechaEfectivaIso: dia.fechaIso,
    codigoWmo: dia.codigoWmo,
    descripcionClima: dia.descripcionClima,
    categoriaClima: dia.categoriaClima,
    temperaturaMaxC: dia.temperaturaMaxC,
    temperaturaMinC: dia.temperaturaMinC,
    precipitacionMm: dia.precipitacionMm,
    probabilidadLluviaPct: dia.probabilidadLluviaPct,
    vientoMaxKmh: dia.vientoMaxKmh,
    rafagasMaxKmh: dia.rafagasMaxKmh,
    direccionVientoDeg: dia.direccionVientoDeg ?? null,
    irradianciaMediaWm2: dia.irradianciaMediaWm2 ?? null,
    uvMax: dia.uvMax,
    nubosidadPct: dia.nubosidadPct,
    ventanasHorarias: esMismoDia ? base.ventanasHorarias : undefined,
    amanecerIso: esMismoDia ? base.amanecerIso : undefined,
    atardecerIso: esMismoDia ? base.atardecerIso : undefined,
  };
}

function estilosColumnaServicio(nivel: NivelViabilidadClimatica): {
  from: string;
  to: string;
  text: string;
  badgeBg: string;
} {
  switch (nivel) {
    case 'optimo':
      return {
        from: '#0284C7',
        to: '#BAE6FD',
        text: 'text-[#0369A1]',
        badgeBg: 'bg-sky-50 border-sky-200 text-[#0369A1]',
      };
    case 'precaucion':
      return {
        from: '#D97706',
        to: '#FDE68A',
        text: 'text-[#B45309]',
        badgeBg: 'bg-amber-50 border-amber-200 text-[#B45309]',
      };
    case 'desfavorable':
      return {
        from: '#E11D48',
        to: '#FDA4AF',
        text: 'text-[#BE123C]',
        badgeBg: 'bg-rose-50 border-rose-200 text-[#BE123C]',
      };
  }
}

function temaHeroGauge(nivel: NivelViabilidadClimatica): {
  bgClass: string;
  glowColor: string;
  pillText: string;
} {
  switch (nivel) {
    case 'optimo':
      return {
        bgClass: 'bg-gradient-to-br from-[#0C4A6E] via-[#0284C7] to-[#D97706]',
        glowColor: 'rgba(251, 191, 36, 0.42)',
        pillText: 'text-white',
      };
    case 'precaucion':
      return {
        bgClass: 'bg-gradient-to-br from-[#78350F] via-[#B45309] to-[#EA580C]',
        glowColor: 'rgba(251, 146, 60, 0.38)',
        pillText: 'text-white',
      };
    case 'desfavorable':
      return {
        bgClass: 'bg-gradient-to-br from-[#0F172A] via-[#881337] to-[#BE123C]',
        glowColor: 'rgba(244, 63, 94, 0.34)',
        pillText: 'text-white',
      };
  }
}

export const ClimaOperativoCard: React.FC<ClimaOperativoCardProps> = ({
  centroid,
  fechaIso,
  modo,
  serviciosAEvaluar = [],
  catalogoServicios = DEFAULT_CATALOGO_SERVICIOS,
  ubicacionLabel,
  parcelaCodigo,
  sessionToken,
  isOnline = true,
  compact = false,
  onResumenChange,
}) => {
  const cardUid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [datosClima, setDatosClima] = useState<DatosClimaDiario | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const [forecastRange, setForecastRange] = useState<3 | 7 | 14>(7);
  const [selectedForecastDayIso, setSelectedForecastDayIso] = useState<string | null>(null);
  const [hoveredHour, setHoveredHour] = useState<VentanaHorariaClima | null>(null);
  const [focusedServiceCode, setFocusedServiceCode] = useState<string | null>(null);

  const [previewServiceCodes, setPreviewServiceCodes] = useState<string[]>(() =>
    catalogoServicios.slice(0, 3).map((s) => s.codigo)
  );

  const hasExplicitServices = serviciosAEvaluar.length > 0;

  const effectiveServices = useMemo<ServicioClimaInput[]>(() => {
    if (hasExplicitServices) {
      return serviciosAEvaluar;
    }
    const elegidos = catalogoServicios.filter((c) => previewServiceCodes.includes(c.codigo));
    if (elegidos.length > 0) {
      return elegidos.map((c) => ({ codigo: c.codigo, nombre: c.nombre }));
    }
    return catalogoServicios.map((c) => ({ codigo: c.codigo, nombre: c.nombre }));
  }, [hasExplicitServices, serviciosAEvaluar, catalogoServicios, previewServiceCodes]);

  useEffect(() => {
    if (!Number.isFinite(centroid.lat) || !Number.isFinite(centroid.lon)) {
      setDatosClima(null);
      return;
    }
    if (!isOnline) {
      setErrorMsg('Sin conexión a internet para actualizar el pronóstico meteorológico.');
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setErrorMsg(null);

    const timer = window.setTimeout(() => {
      obtenerClimaPorCoordenadasYFecha({
        lat: centroid.lat,
        lon: centroid.lon,
        fechaIso,
        sessionToken,
        signal: controller.signal,
        forzarRecarga: reloadTick > 0,
      })
        .then((res) => {
          setDatosClima(res);
          setSelectedForecastDayIso(null);
          setHoveredHour(null);
          setErrorMsg(null);
        })
        .catch((err: unknown) => {
          if ((err as { name?: string })?.name === 'AbortError') return;
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'No se pudo consultar las condiciones climáticas de la parcela.'
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLoading(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [centroid.lat, centroid.lon, fechaIso, sessionToken, isOnline, reloadTick]);

  const resumenOperativoBase = useMemo<ResumenClimaOperativo | null>(() => {
    if (!datosClima) return null;
    return evaluarClimaParaServicios(datosClima, effectiveServices);
  }, [datosClima, effectiveServices]);

  useEffect(() => {
    onResumenChange?.(resumenOperativoBase);
  }, [resumenOperativoBase, onResumenChange]);

  // Si el usuario seleccionó un día del pronóstico extendido, evaluamos los servicios sobre ese día para vista previa.
  const climaActivo = useMemo<DatosClimaDiario | null>(() => {
    if (!datosClima) return null;
    if (
      !selectedForecastDayIso ||
      selectedForecastDayIso === datosClima.fechaEfectivaIso ||
      !datosClima.pronosticoExtendido
    ) {
      return datosClima;
    }
    const dia = datosClima.pronosticoExtendido.find((d) => d.fechaIso === selectedForecastDayIso);
    return dia ? construirClimaDesdePronosticoDia(datosClima, dia) : datosClima;
  }, [datosClima, selectedForecastDayIso]);

  const resumenActivo = useMemo<ResumenClimaOperativo | null>(() => {
    if (!climaActivo) return null;
    if (climaActivo === datosClima) return resumenOperativoBase;
    return evaluarClimaParaServicios(climaActivo, effectiveServices);
  }, [climaActivo, datosClima, resumenOperativoBase, effectiveServices]);

  const togglePreviewService = (codigo: string) => {
    setPreviewServiceCodes((prev) =>
      prev.includes(codigo)
        ? prev.length > 1
          ? prev.filter((c) => c !== codigo)
          : prev
        : [...prev, codigo]
    );
  };

  const hoyAstIso = useMemo(() => obtenerFechaHoyAST(), []);
  const amanecer = formatearHoraCorta(climaActivo?.amanecerIso);
  const atardecer = formatearHoraCorta(climaActivo?.atardecerIso);
  const dirVientoTexto = formatearDireccionViento(climaActivo?.direccionVientoDeg);

  // Ventanas diurnas 06:00 a 18:00 para matriz de burbujas e histograma vertical
  const ventanasDiurnas = useMemo<VentanaHorariaClima[]>(() => {
    const raw = climaActivo?.ventanasHorarias ?? [];
    if (raw.length === 0) return [];
    const filtradas = raw.filter((v) => {
      const h = Number(v.horaInicio.slice(0, 2));
      return h >= 6 && h <= 18;
    });
    return filtradas.length > 0 ? filtradas : raw;
  }, [climaActivo]);

  const forecastRows = useMemo(() => {
    const lista = datosClima?.pronosticoExtendido ?? [];
    return lista.slice(0, forecastRange);
  }, [datosClima, forecastRange]);

  const servicioEnfocado = useMemo<EvaluacionClimaServicio | null>(() => {
    if (!resumenActivo || resumenActivo.evaluacionesPorServicio.length === 0) return null;
    if (focusedServiceCode) {
      const encontrado = resumenActivo.evaluacionesPorServicio.find(
        (e) => e.servicioCodigo === focusedServiceCode
      );
      if (encontrado) return encontrado;
    }
    // Priorizar mostrar el servicio que requiera mayor atención, o el primero
    return (
      resumenActivo.evaluacionesPorServicio.find((e) => e.nivel === 'desfavorable') ??
      resumenActivo.evaluacionesPorServicio.find((e) => e.nivel === 'precaucion') ??
      resumenActivo.evaluacionesPorServicio[0]
    );
  }, [resumenActivo, focusedServiceCode]);

  const serviciosConAtencion = useMemo(() => {
    if (!resumenActivo) return 0;
    return resumenActivo.evaluacionesPorServicio.filter((e) => e.nivel !== 'optimo').length;
  }, [resumenActivo]);

  const isPreviewingAnotherDay = Boolean(
    selectedForecastDayIso && datosClima && selectedForecastDayIso !== datosClima.fechaEfectivaIso
  );

  // Parámetros del arco radial de viabilidad (41 marcas a lo largo de 220 grados)
  const tickAngles = useMemo(() => {
    const totalTicks = 41;
    const startDeg = -200;
    const sweepDeg = 220;
    return Array.from({ length: totalTicks }, (_, i) => {
      const angle = startDeg + (i / (totalTicks - 1)) * sweepDeg;
      return { index: i, ratio: i / (totalTicks - 1), angle };
    });
  }, []);

  const gaugeTheme = resumenActivo ? temaHeroGauge(resumenActivo.nivelGeneral) : null;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] overflow-hidden shadow-xs">
      {/* Encabezado limpio y compacto */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F8FAFC] border border-slate-200/80">
            {climaActivo ? (
              iconoCategoriaClima(climaActivo.categoriaClima, 'h-4 w-4')
            ) : (
              <Cloud className="h-4 w-4 text-[#0284C7]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold text-[#0F2942] truncate">
                {modo === 'cotizador'
                  ? 'Clima y Viabilidad según Fecha Cotizada'
                  : 'Clima Actual en Parcela (Hoy)'}
              </h3>
              {parcelaCodigo && (
                <span className="font-mono text-[10.5px] font-bold text-[#0284C7]">
                  {parcelaCodigo}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#475569]">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <CalendarDays className="h-3 w-3 text-[#0284C7]" />
                {climaActivo ? climaActivo.fechaEfectivaIso : fechaIso}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Compass className="h-3 w-3 text-[#0284C7]" />
                {centroid.lat.toFixed(4)}, {centroid.lon.toFixed(4)}
              </span>
              {ubicacionLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[180px]">{ubicacionLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isPreviewingAnotherDay && (
            <button
              type="button"
              onClick={() => setSelectedForecastDayIso(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-[#0369A1] hover:bg-sky-100 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              Fecha base
            </button>
          )}
          {datosClima && (
            <span className="hidden sm:inline text-[10.5px] font-medium text-[#475569]">
              {etiquetaFuenteClima(datosClima.fuente)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            disabled={isLoading || !isOnline}
            title="Actualizar datos meteorológicos"
            aria-label="Actualizar datos meteorológicos"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#475569] hover:text-[#0F2942] hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-[#0284C7]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Contenido principal */}
      <div className={`${compact ? 'p-3 sm:p-3.5 space-y-3' : 'p-4 space-y-3.5'}`}>
        {!isOnline && !datosClima && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0 text-[#B45309]" />
            <span>Sin conexión: conecta a internet para consultar el clima de esta parcela KMZ/KML.</span>
          </div>
        )}

        {errorMsg && isOnline && !datosClima && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-50"
            >
              Reintentar
            </button>
          </div>
        )}

        {isLoading && !datosClima && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-pulse">
            <div className="space-y-3">
              <div className="h-20 rounded-2xl bg-slate-200/70" />
              <div className="h-40 rounded-2xl bg-slate-200/70" />
            </div>
            <div className="h-[252px] rounded-2xl bg-slate-200/70" />
            <div className="h-48 rounded-2xl bg-slate-200/70" />
            <div className="h-48 rounded-2xl bg-slate-200/70" />
          </div>
        )}

        {resumenActivo && climaActivo && gaugeTheme && datosClima && (
          <>
            {datosClima.fuente === 'referencia_estacional' && (
              <div className="rounded-xl border border-sky-200 bg-[#EFF6FF] px-3 py-2 text-[11px] text-[#0F2942]">
                Fecha a más de 15 días: se muestra la <strong>referencia estacional histórica</strong> del{' '}
                <span className="font-mono font-semibold">{datosClima.fechaEfectivaIso}</span> para estimar condiciones típicas de la zona en esa época.
              </div>
            )}

            {/* Cuadrícula Bento 2x2 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
              {/* PANEL 1 (Arriba-Izquierda): Split Dual KPI + Matriz Horaria 06:00-18:00 */}
              <div className="flex flex-col gap-3 min-w-0">
                {/* Split Dual KPI Card */}
                <div className="grid grid-cols-2 rounded-2xl border border-slate-200/90 overflow-hidden bg-white">
                  <div className="bg-[#0F2942] text-white p-3.5 flex flex-col justify-between min-w-0">
                    <span className="text-[11px] font-medium text-sky-200/90 truncate">
                      Temp. en Parcela
                    </span>
                    <div className="mt-1.5 flex items-baseline gap-1 font-mono tabular-nums">
                      <span className="text-xl sm:text-2xl font-bold tracking-tight">
                        {Math.round(climaActivo.temperaturaMinC)}°–{Math.round(climaActivo.temperaturaMaxC)}°
                      </span>
                      <span className="text-[11px] font-medium text-sky-200">C</span>
                    </div>
                    <div className="mt-1 text-[10px] font-mono text-slate-300 tabular-nums truncate">
                      {amanecer && atardecer
                        ? `Luz ${amanecer}–${atardecer}`
                        : climaActivo.descripcionClima}
                    </div>
                  </div>

                  <div className="bg-white p-3.5 flex flex-col justify-between min-w-0">
                    <span className="text-[11px] font-medium text-[#475569] truncate">
                      Viento · Ráfagas
                    </span>
                    <div className="mt-1.5 flex items-baseline gap-1 font-mono tabular-nums text-[#0F2942]">
                      <span className="text-xl sm:text-2xl font-bold tracking-tight">
                        {Math.round(climaActivo.vientoMaxKmh)}
                      </span>
                      <span className="text-[11px] font-semibold text-[#64748B]">
                        / {Math.round(climaActivo.rafagasMaxKmh)} km/h
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[10.5px] font-medium text-[#475569] truncate">
                      {climaActivo.direccionVientoDeg !== null &&
                        climaActivo.direccionVientoDeg !== undefined && (
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                            className="shrink-0 text-[#0284C7]"
                          >
                            <g transform={`rotate(${(climaActivo.direccionVientoDeg + 180) % 360} 8 8)`}>
                              <path
                                d="M8 2L12 13L8 10.5L4 13L8 2Z"
                                fill="currentColor"
                              />
                            </g>
                          </svg>
                        )}
                      <span>
                        Dir. {dirVientoTexto} ·{' '}
                        {climaActivo.rafagasMaxKmh >= 35 ? 'Alerta UAV' : 'Estable'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Matriz Horaria de Carga / Intensidad Diurna (06:00-18:00) */}
                <div className="flex-1 rounded-2xl border border-slate-200/90 bg-white p-3.5 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F2942]">
                        Ventana Diurna (06:00–18:00)
                      </span>
                      <span className="text-[10.5px] font-mono text-[#64748B] tabular-nums">
                        {hoveredHour ? hoveredHour.horaInicio : 'Viento / Lluvia'}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <div className="font-mono text-lg sm:text-xl font-bold text-[#0F2942] tabular-nums">
                        {hoveredHour
                          ? `${Math.round(hoveredHour.vientoKmh)} km/h`
                          : resumenActivo.mejorVentanaDiurna ??
                            `${Math.round(climaActivo.vientoMaxKmh)} km/h`}
                      </div>
                      <span
                        className={`text-[11px] font-semibold ${
                          hoveredHour
                            ? hoveredHour.probabilidadLluviaPct >= 45 || hoveredHour.rafagasKmh >= 35
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                            : resumenActivo.nivelGeneral === 'optimo'
                              ? 'text-[#15803D]'
                              : resumenActivo.nivelGeneral === 'precaucion'
                                ? 'text-[#B45309]'
                                : 'text-[#BE123C]'
                        }`}
                      >
                        {hoveredHour
                          ? `Ráf. ${Math.round(hoveredHour.rafagasKmh)} · ${Math.round(hoveredHour.probabilidadLluviaPct)}% lluvia`
                          : resumenActivo.mejorVentanaDiurna
                            ? 'Mejor ventana sugerida'
                            : climaActivo.descripcionClima}
                      </span>
                    </div>
                  </div>

                  {ventanasDiurnas.length > 0 ? (
                    <div className="mt-2.5">
                      <svg
                        viewBox="0 0 280 96"
                        className="w-full h-24 overflow-visible"
                        role="img"
                        aria-label="Distribución horaria de viento, ráfagas y probabilidad de lluvia entre las 06:00 y 18:00"
                      >
                        {/* Líneas guía sutiles */}
                        <line x1="12" y1="22" x2="268" y2="22" stroke="#F1F5F9" strokeWidth="1" />
                        <line x1="12" y1="48" x2="268" y2="48" stroke="#F1F5F9" strokeWidth="1" />
                        <line x1="12" y1="74" x2="268" y2="74" stroke="#E2E8F0" strokeWidth="1" />

                        {ventanasDiurnas.map((slot, idx) => {
                          const x =
                            ventanasDiurnas.length === 1
                              ? 140
                              : 18 + (idx / (ventanasDiurnas.length - 1)) * 244;
                          const vientoRef = Math.max(slot.vientoKmh, slot.rafagasKmh * 0.72);
                          const normY = Math.min(1, Math.max(0, vientoRef / 45));
                          const y = 68 - normY * 46;
                          const rainFactor = Math.max(
                            slot.probabilidadLluviaPct / 100,
                            Math.min(1, slot.precipitacionMm / 8)
                          );
                          const radius = 4.2 + rainFactor * 8.5;
                          const cat = clasificarCodigoWmo(slot.codigoWmo).categoria;
                          const color =
                            cat === 'tormenta' || slot.rafagasKmh >= 42
                              ? '#E11D48'
                              : slot.vientoKmh >= 22 || slot.probabilidadLluviaPct >= 35
                                ? '#F97316'
                                : '#FBBF24';
                          const isHovered = hoveredHour?.horaInicio === slot.horaInicio;

                          return (
                            <g
                              key={slot.horaInicio}
                              className="cursor-pointer"
                              onMouseEnter={() => setHoveredHour(slot)}
                              onMouseLeave={() => setHoveredHour(null)}
                              onClick={() =>
                                setHoveredHour((prev) =>
                                  prev?.horaInicio === slot.horaInicio ? null : slot
                                )
                              }
                            >
                              <circle
                                cx={x}
                                cy={y}
                                r={isHovered ? radius + 2 : radius}
                                fill={color}
                                fillOpacity={isHovered ? 0.95 : 0.74}
                                stroke={isHovered ? '#0F2942' : '#FFFFFF'}
                                strokeWidth={isHovered ? 1.5 : 0.8}
                              />
                              <title>
                                {`${slot.horaInicio}: ${Math.round(slot.temperaturaC)}°C · Viento ${Math.round(slot.vientoKmh)} km/h (ráf. ${Math.round(slot.rafagasKmh)}) · Lluvia ${Math.round(slot.probabilidadLluviaPct)}%`}
                              </title>
                            </g>
                          );
                        })}

                        {/* Etiquetas eje X */}
                        {['06:00', '09:00', '12:00', '15:00', '18:00'].map((hLabel, idx) => (
                          <text
                            key={hLabel}
                            x={18 + (idx / 4) * 244}
                            y="90"
                            textAnchor="middle"
                            fontSize="9"
                            fill="#64748B"
                            fontFamily="ui-monospace, SFMono-Regular, monospace"
                          >
                            {hLabel}
                          </text>
                        ))}
                      </svg>
                    </div>
                  ) : (
                    <div className="mt-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3 py-3 text-[11px] text-[#475569]">
                      Vista diaria de pronóstico seleccionado. Selecciona <strong>Fecha base</strong> arriba para explorar la curva hora a hora.
                    </div>
                  )}
                </div>
              </div>

              {/* PANEL 2 (Arriba-Derecha): Hero Gauge Radial de Viabilidad Operativa */}
              <div
                className={`relative rounded-2xl overflow-hidden p-3.5 sm:p-4 flex flex-col justify-between text-white ${gaugeTheme.bgClass}`}
              >
                {/* Halo solar atmosférico sutil sin comprometer contraste */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="0 0 320 320"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <radialGradient id={`${cardUid}-glow`} cx="62%" cy="46%" r="58%">
                      <stop offset="0%" stopColor={gaugeTheme.glowColor} />
                      <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                    </radialGradient>
                  </defs>
                  <rect width="320" height="320" fill={`url(#${cardUid}-glow)`} />
                </svg>

                {/* Encabezado Hero */}
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white/95 tracking-wide">
                    Viabilidad Operativa
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-black/20 px-2 py-0.5 text-[10.5px] font-semibold text-white backdrop-blur-xs">
                    {resumenActivo.nivelGeneral === 'optimo' ? (
                      <CheckCircle2 className="h-3 w-3 text-emerald-300" />
                    ) : (
                      <AlertTriangle className="h-3 w-3 text-amber-200" />
                    )}
                    {resumenActivo.etiquetaGeneral}
                  </span>
                </div>

                {/* Arco Semicircular de Ticks + Índice % */}
                <div className="relative z-10 my-1 flex flex-col items-center justify-center">
                  <svg
                    viewBox="0 0 220 132"
                    className="w-full max-w-[215px] overflow-visible"
                    role="img"
                    aria-label={`Índice de viabilidad operativa ${resumenActivo.indiceGeneralPct} por ciento`}
                  >
                    <g transform="translate(110, 108)">
                      {tickAngles.map((t) => {
                        const isLit = t.ratio * 100 <= resumenActivo.indiceGeneralPct;
                        return (
                          <line
                            key={t.index}
                            x1="74"
                            y1="0"
                            x2="88"
                            y2="0"
                            transform={`rotate(${t.angle})`}
                            stroke="#FFFFFF"
                            strokeWidth={isLit ? 2.4 : 1.8}
                            strokeLinecap="round"
                            strokeOpacity={isLit ? 0.96 : 0.28}
                          />
                        );
                      })}
                    </g>
                    <text
                      x="110"
                      y="92"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="34"
                      fontWeight="700"
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                    >
                      {resumenActivo.indiceGeneralPct}%
                    </text>
                    <text
                      x="110"
                      y="112"
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.9)"
                      fontSize="10.5"
                      fontWeight="600"
                    >
                      {climaActivo.descripcionClima}
                    </text>
                  </svg>
                </div>

                {/* Histograma de franja diurna */}
                <div className="relative z-10 px-1 mb-2.5">
                  <svg
                    viewBox="0 0 260 32"
                    className="w-full h-7"
                    aria-hidden="true"
                  >
                    {Array.from({ length: 24 }, (_, idx) => {
                      const slot =
                        ventanasDiurnas.length > 0
                          ? ventanasDiurnas[Math.min(ventanasDiurnas.length - 1, Math.floor((idx / 24) * ventanasDiurnas.length))]
                          : null;
                      const penalty = slot
                        ? Math.min(0.85, (slot.vientoKmh / 45) * 0.55 + (slot.probabilidadLluviaPct / 100) * 0.45)
                        : (100 - resumenActivo.indiceGeneralPct) / 140;
                      const heightRatio = Math.max(0.28, 1 - penalty * 0.65);
                      const barH = Math.round(heightRatio * 28);
                      const isStrong = heightRatio >= 0.68;
                      return (
                        <rect
                          key={idx}
                          x={idx * 10.8 + 1}
                          y={30 - barH}
                          width="5.5"
                          height={barH}
                          rx="2.5"
                          fill="#FFFFFF"
                          fillOpacity={isStrong ? 0.92 : 0.42}
                        />
                      );
                    })}
                  </svg>
                </div>

                {/* 3 Sub-métricas limpias al pie del Hero */}
                <div className="relative z-10 grid grid-cols-3 gap-1.5">
                  <div className="rounded-xl bg-white/95 px-2.5 py-2 text-[#0F2942]">
                    <div className="text-[10px] font-medium text-[#475569] truncate">Lluvia</div>
                    <div className="mt-0.5 font-mono text-xs font-bold tabular-nums truncate">
                      {climaActivo.precipitacionMm.toFixed(1)} mm
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/95 px-2.5 py-2 text-[#0F2942]">
                    <div className="text-[10px] font-medium text-[#475569] truncate">Nubes · UV</div>
                    <div className="mt-0.5 font-mono text-xs font-bold tabular-nums truncate">
                      {climaActivo.nubosidadPct !== null ? `${Math.round(climaActivo.nubosidadPct)}%` : 'N/D'}
                      {climaActivo.uvMax !== null ? ` · ${Math.round(climaActivo.uvMax)}` : ''}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/95 px-2.5 py-2 text-[#0F2942]">
                    <div className="text-[10px] font-medium text-[#475569] truncate">
                      {climaActivo.irradianciaMediaWm2 !== null &&
                      climaActivo.irradianciaMediaWm2 !== undefined
                        ? 'Irradiancia'
                        : 'Ráfagas máx.'}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold tabular-nums truncate">
                      {climaActivo.irradianciaMediaWm2 !== null &&
                      climaActivo.irradianciaMediaWm2 !== undefined
                        ? `${Math.round(climaActivo.irradianciaMediaWm2)} W/m²`
                        : `${Math.round(climaActivo.rafagasMaxKmh)} km/h`}
                    </div>
                  </div>
                </div>
              </div>

              {/* PANEL 3 (Abajo-Izquierda): Salud Operativa por Servicio (Columnas Verticales) */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 flex flex-col justify-between min-w-0">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F2942]">
                      Salud por Servicio
                    </span>
                    <span className="text-[10.5px] text-[#64748B]">
                      {hasExplicitServices ? 'Vinculados al predio' : 'Simulación KMZ'}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-[#0F2942] tabular-nums">
                      {serviciosConAtencion > 0
                        ? serviciosConAtencion
                        : resumenActivo.evaluacionesPorServicio.length}
                    </span>
                    <span className="text-xs font-medium text-[#334155]">
                      {serviciosConAtencion === 0
                        ? 'servicios en rango óptimo'
                        : serviciosConAtencion === 1
                          ? 'servicio requiere atención'
                          : 'servicios requieren atención'}
                    </span>
                  </div>

                  {/* Toggle rápido de servicios cuando aún no se han seleccionado explícitamente */}
                  {!hasExplicitServices && catalogoServicios.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {catalogoServicios.map((svc) => {
                        const active = previewServiceCodes.includes(svc.codigo);
                        return (
                          <button
                            key={svc.codigo}
                            type="button"
                            onClick={() => togglePreviewService(svc.codigo)}
                            className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'border-[#0F2942] bg-[#0F2942] text-white'
                                : 'border-slate-200 bg-[#F8FAFC] text-[#475569] hover:border-[#0284C7]'
                            }`}
                          >
                            {nombreCortoServicio(svc.nombre)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Columnas verticales con patrón diagonal y relleno de viabilidad */}
                <div className="mt-3 grid grid-flow-col auto-cols-fr gap-2.5 items-end">
                  {resumenActivo.evaluacionesPorServicio.map((ev, svcIdx) => {
                    const colColors = estilosColumnaServicio(ev.nivel);
                    const isFocused = servicioEnfocado?.servicioCodigo === ev.servicioCodigo;
                    const gradId = `${cardUid}-col-${svcIdx}-${ev.servicioCodigo.replace(/[^a-zA-Z0-9]/g, '')}`;
                    const barHeight = Math.max(16, Math.round((ev.indiceViabilidadPct / 100) * 108));

                    return (
                      <button
                        key={`${ev.servicioCodigo}-${ev.servicioNombre}`}
                        type="button"
                        onClick={() => setFocusedServiceCode(ev.servicioCodigo)}
                        className="group flex flex-col items-center text-center focus:outline-none min-w-0"
                        title={`${ev.servicioNombre}: ${ev.indiceViabilidadPct}% (${ev.etiquetaNivel})`}
                      >
                        <div
                          className={`relative w-full h-[116px] rounded-xl overflow-hidden border transition-colors ${
                            isFocused
                              ? 'border-[#0F2942] ring-1 ring-[#0F2942]/15'
                              : 'border-slate-200/80 group-hover:border-slate-300'
                          }`}
                        >
                          <svg
                            viewBox="0 0 100 116"
                            preserveAspectRatio="none"
                            className="h-full w-full block"
                            aria-hidden="true"
                          >
                            <defs>
                              <pattern
                                id={`${gradId}-hatch`}
                                width="8"
                                height="8"
                                patternUnits="userSpaceOnUse"
                                patternTransform="rotate(45)"
                              >
                                <line
                                  x1="0"
                                  y1="0"
                                  x2="0"
                                  y2="8"
                                  stroke="#CBD5E1"
                                  strokeWidth="2"
                                  strokeOpacity="0.45"
                                />
                              </pattern>
                              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={colColors.to} />
                                <stop offset="100%" stopColor={colColors.from} />
                              </linearGradient>
                            </defs>
                            <rect width="100" height="116" fill="#F8FAFC" />
                            <rect width="100" height="116" fill={`url(#${gradId}-hatch)`} />
                            <rect
                              x="0"
                              y={116 - barHeight}
                              width="100"
                              height={barHeight}
                              rx="8"
                              fill={`url(#${gradId})`}
                            />
                          </svg>

                          {/* Porcentaje flotante legible */}
                          <span
                            className={`absolute top-1.5 left-1/2 -translate-x-1/2 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums shadow-2xs ${colColors.badgeBg}`}
                          >
                            {ev.indiceViabilidadPct}%
                          </span>
                        </div>

                        <span
                          className={`mt-1.5 w-full truncate text-[10.5px] font-semibold ${
                            isFocused ? 'text-[#0F2942]' : 'text-[#475569]'
                          }`}
                        >
                          {nombreCortoServicio(ev.servicioNombre)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Detalle accionable del servicio seleccionado */}
                {servicioEnfocado && (
                  <div className="mt-3 border-t border-slate-100 pt-2.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold text-[#0F2942]">
                        {servicioEnfocado.servicioNombre} · {servicioEnfocado.etiquetaNivel}
                      </span>
                      {servicioEnfocado.mejorVentanaHoraria && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-[#0284C7] tabular-nums">
                          <Clock className="h-3 w-3" />
                          {servicioEnfocado.mejorVentanaHoraria}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#334155] leading-snug">
                      {servicioEnfocado.resumen}
                    </p>
                    {servicioEnfocado.recomendaciones[0] && (
                      <p className="text-[10.5px] text-[#475569] leading-snug">
                        <span className="font-semibold text-[#0284C7]">Acción:</span>{' '}
                        {servicioEnfocado.recomendaciones[0]}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* PANEL 4 (Abajo-Derecha): Pronóstico Extendido 3 / 7 / 14 Días */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 flex flex-col justify-between min-w-0">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F2942]">
                      Pronóstico en Parcela
                    </span>
                    <span className="text-[10.5px] text-[#64748B]">
                      Haz clic para inspeccionar
                    </span>
                  </div>

                  {/* Control segmentado 3 / 7 / 14 días */}
                  <div className="mt-2.5 grid grid-cols-3 rounded-xl bg-[#F1F5F9] p-1 gap-1">
                    {([3, 7, 14] as const).map((days) => {
                      const active = forecastRange === days;
                      return (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setForecastRange(days)}
                          className={`rounded-lg py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#0F2942] text-white shadow-2xs'
                              : 'text-[#475569] hover:text-[#0F2942]'
                          }`}
                        >
                          {days} días
                        </button>
                      );
                    })}
                  </div>

                  {/* Cabecera de columnas */}
                  <div className="mt-3 grid grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] gap-2 px-1.5 text-[10px] font-semibold text-[#64748B]">
                    <span>Condición</span>
                    <span className="text-right">Viento</span>
                    <span className="text-right">Solar / Temp.</span>
                  </div>
                </div>

                <div className="mt-1.5 max-h-[212px] overflow-y-auto divide-y divide-slate-100 pr-0.5">
                  {forecastRows.length > 0 ? (
                    forecastRows.map((dia) => {
                      const { diaCorto, fechaCorta } = formatearDiaPronostico(
                        dia.fechaIso,
                        hoyAstIso
                      );
                      const dayClima = construirClimaDesdePronosticoDia(datosClima, dia);
                      const evalDia = evaluarClimaParaServicios(dayClima, effectiveServices);
                      const isSelected =
                        selectedForecastDayIso === dia.fechaIso ||
                        (!selectedForecastDayIso && dia.fechaIso === datosClima.fechaEfectivaIso);

                      return (
                        <button
                          key={dia.fechaIso}
                          type="button"
                          onClick={() =>
                            setSelectedForecastDayIso(
                              dia.fechaIso === datosClima.fechaEfectivaIso ? null : dia.fechaIso
                            )
                          }
                          className={`w-full grid grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] items-center gap-2 px-1.5 py-2 text-left rounded-lg transition-colors ${
                            isSelected ? 'bg-[#EFF6FF]' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="shrink-0">
                              {iconoCategoriaClima(dia.categoriaClima, 'h-4 w-4')}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] font-bold text-[#0F2942] truncate">
                                  {diaCorto}
                                </span>
                                {fechaCorta && (
                                  <span className="font-mono text-[10px] text-[#64748B] truncate">
                                    {fechaCorta}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#475569] truncate">
                                {dia.descripcionClima}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-1 font-mono text-[11px] font-semibold text-[#0F2942] tabular-nums">
                            {dia.direccionVientoDeg !== null &&
                              dia.direccionVientoDeg !== undefined && (
                                <svg
                                  width="11"
                                  height="11"
                                  viewBox="0 0 16 16"
                                  aria-hidden="true"
                                  className="shrink-0 text-[#0284C7]"
                                >
                                  <g
                                    transform={`rotate(${(dia.direccionVientoDeg + 180) % 360} 8 8)`}
                                  >
                                    <path
                                      d="M8 2L12 13L8 10.5L4 13L8 2Z"
                                      fill="currentColor"
                                    />
                                  </g>
                                </svg>
                              )}
                            <span>{Math.round(dia.vientoMaxKmh)} km/h</span>
                          </div>

                          <div className="text-right font-mono tabular-nums">
                            <div className="text-[11px] font-semibold text-[#0F2942]">
                              {dia.irradianciaMediaWm2 !== null &&
                              dia.irradianciaMediaWm2 !== undefined
                                ? `${Math.round(dia.irradianciaMediaWm2)} W/m²`
                                : `${dia.precipitacionMm.toFixed(1)} mm`}
                            </div>
                            <div className="flex items-center justify-end gap-1 text-[10px] text-[#64748B]">
                              <span>
                                {Math.round(dia.temperaturaMinC)}°/{Math.round(dia.temperaturaMaxC)}°
                              </span>
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  evalDia.nivelGeneral === 'optimo'
                                    ? 'bg-emerald-500'
                                    : evalDia.nivelGeneral === 'precaucion'
                                      ? 'bg-amber-500'
                                      : 'bg-rose-600'
                                }`}
                                title={evalDia.etiquetaGeneral}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="py-6 text-center text-[11px] text-[#64748B]">
                      Sin días adicionales disponibles para esta fecha de archivo.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
