import React, { useEffect, useMemo, useState } from 'react';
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
  Droplets,
  RefreshCw,
  Sun,
  Thermometer,
  WifiOff,
  Wind,
} from 'lucide-react';
import {
  crearConfiguracionInicialEmpresa,
  etiquetaFuenteClima,
  evaluarClimaParaServicios,
  obtenerServiciosVigentes,
  type CategoriaWmoClima,
  type DatosClimaDiario,
  type NivelViabilidadClimatica,
  type ResumenClimaOperativo,
  type ServicioClimaInput,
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

function estilosNivel(nivel: NivelViabilidadClimatica): {
  banner: string;
  badge: string;
  dot: string;
} {
  switch (nivel) {
    case 'optimo':
      return {
        banner: 'border-emerald-200 bg-emerald-50/80 text-[#0F2942]',
        badge: 'border-emerald-300 bg-emerald-100/80 text-[#15803D]',
        dot: 'bg-emerald-500',
      };
    case 'precaucion':
      return {
        banner: 'border-amber-200 bg-amber-50/85 text-[#0F2942]',
        badge: 'border-amber-300 bg-amber-100/80 text-[#B45309]',
        dot: 'bg-amber-500',
      };
    case 'desfavorable':
      return {
        banner: 'border-rose-200 bg-rose-50/85 text-[#0F2942]',
        badge: 'border-rose-300 bg-rose-100/80 text-[#BE123C]',
        dot: 'bg-rose-600',
      };
  }
}

function formatearHoraCorta(iso?: string): string | null {
  if (!iso || iso.length < 16) return null;
  return iso.slice(11, 16);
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
  const [datosClima, setDatosClima] = useState<DatosClimaDiario | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  // Cuando la vista no tiene servicios seleccionados aún (p. ej. archivo KMZ suelto en Visor o antes de elegir en Cotizador),
  // permite seleccionar qué servicio(s) inspeccionar frente al clima del polígono.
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

  const resumenOperativo = useMemo<ResumenClimaOperativo | null>(() => {
    if (!datosClima) return null;
    return evaluarClimaParaServicios(datosClima, effectiveServices);
  }, [datosClima, effectiveServices]);

  useEffect(() => {
    onResumenChange?.(resumenOperativo);
  }, [resumenOperativo, onResumenChange]);

  const togglePreviewService = (codigo: string) => {
    setPreviewServiceCodes((prev) =>
      prev.includes(codigo)
        ? prev.length > 1
          ? prev.filter((c) => c !== codigo)
          : prev
        : [...prev, codigo]
    );
  };

  const nivelUI = resumenOperativo ? estilosNivel(resumenOperativo.nivelGeneral) : null;
  const amanecer = formatearHoraCorta(datosClima?.amanecerIso);
  const atardecer = formatearHoraCorta(datosClima?.atardecerIso);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-sm">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white border border-slate-200/80 shadow-xs">
            {datosClima ? (
              iconoCategoriaClima(datosClima.categoriaClima, 'h-4 w-4')
            ) : (
              <Cloud className="h-4 w-4 text-[#0284C7]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-xs font-bold text-[#0F2942] truncate">
                {modo === 'cotizador'
                  ? 'Clima y Viabilidad según Fecha Cotizada'
                  : 'Clima Actual en Parcela (Hoy)'}
              </h3>
              {parcelaCodigo && (
                <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0284C7]">
                  {parcelaCodigo}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#475569]">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <CalendarDays className="h-3 w-3 text-[#0284C7]" />
                {fechaIso}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Compass className="h-3 w-3 text-[#0284C7]" />
                {centroid.lat.toFixed(4)}, {centroid.lon.toFixed(4)}
              </span>
              {ubicacionLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[200px]">{ubicacionLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {datosClima && (
            <span className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[10.5px] font-semibold text-[#0F2942]">
              {etiquetaFuenteClima(datosClima.fuente)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            disabled={isLoading || !isOnline}
            title="Actualizar datos meteorológicos"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#475569] hover:text-[#0F2942] hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-[#0284C7]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Cuerpo */}
      <div className={`${compact ? 'p-3.5 space-y-3' : 'p-4 space-y-3.5'}`}>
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
          <div className="space-y-2.5 animate-pulse">
            <div className="h-11 rounded-xl bg-slate-100" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="h-14 rounded-xl bg-slate-100" />
              <div className="h-14 rounded-xl bg-slate-100" />
              <div className="h-14 rounded-xl bg-slate-100" />
              <div className="h-14 rounded-xl bg-slate-100" />
            </div>
            <div className="h-16 rounded-xl bg-slate-100" />
          </div>
        )}

        {resumenOperativo && datosClima && nivelUI && (
          <>
            {/* Aviso cuando se usa referencia estacional (>15 días en el futuro) */}
            {datosClima.fuente === 'referencia_estacional' && (
              <div className="rounded-xl border border-sky-200 bg-[#EFF6FF] px-3 py-2 text-[11px] text-[#0F2942]">
                Fecha a más de 15 días: se muestra la <strong>referencia estacional histórica</strong> del{' '}
                <span className="font-mono font-semibold">{datosClima.fechaEfectivaIso}</span> para estimar condiciones típicas de la zona en esa época.
              </div>
            )}

            {/* Banner de veredicto general */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${nivelUI.banner}`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {resumenOperativo.nivelGeneral === 'optimo' ? (
                  <CheckCircle2 className="h-4 w-4 text-[#15803D] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      resumenOperativo.nivelGeneral === 'desfavorable'
                        ? 'text-[#BE123C]'
                        : 'text-[#B45309]'
                    }`}
                  />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#0F2942]">
                      {datosClima.descripcionClima}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${nivelUI.badge}`}
                    >
                      {resumenOperativo.etiquetaGeneral}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#334155]">
                    {resumenOperativo.resumenGeneral}
                  </p>
                </div>
              </div>

              {resumenOperativo.mejorVentanaDiurna && (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F2942] shrink-0">
                  <Clock className="h-3.5 w-3.5 text-[#0284C7]" />
                  <span>Ventana sugerida:</span>
                  <span className="font-mono tabular-nums text-[#0284C7]">
                    {resumenOperativo.mejorVentanaDiurna}
                  </span>
                </div>
              )}
            </div>

            {/* Telemetría meteorológica */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5">
                <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#475569]">
                  <Thermometer className="h-3 w-3 text-[#0284C7]" />
                  Temperatura
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-[#0F2942] tabular-nums">
                  {Math.round(datosClima.temperaturaMinC)}° – {Math.round(datosClima.temperaturaMaxC)}°C
                </div>
                {amanecer && atardecer && (
                  <div className="mt-0.5 font-mono text-[10px] text-[#64748B] tabular-nums">
                    Luz {amanecer}–{atardecer}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5">
                <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#475569]">
                  <Wind className="h-3 w-3 text-[#0284C7]" />
                  Viento / Ráfagas
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-[#0F2942] tabular-nums">
                  {Math.round(datosClima.vientoMaxKmh)} / {Math.round(datosClima.rafagasMaxKmh)} km/h
                </div>
                <div className="mt-0.5 text-[10px] text-[#64748B]">
                  {datosClima.rafagasMaxKmh >= 35
                    ? 'Alerta para vuelos UAV'
                    : 'Apto para operación'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5">
                <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#475569]">
                  <Droplets className="h-3 w-3 text-[#0284C7]" />
                  Precipitación
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-[#0F2942] tabular-nums">
                  {datosClima.precipitacionMm.toFixed(1)} mm
                  {datosClima.probabilidadLluviaPct !== null
                    ? ` · ${Math.round(datosClima.probabilidadLluviaPct)}%`
                    : ''}
                </div>
                <div className="mt-0.5 text-[10px] text-[#64748B]">
                  {datosClima.precipitacionMm >= 3
                    ? 'Lluvia relevante'
                    : 'Acumulación baja'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5">
                <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#475569]">
                  <Cloud className="h-3 w-3 text-[#0284C7]" />
                  Nubes / UV
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-[#0F2942] tabular-nums">
                  {datosClima.nubosidadPct !== null ? `${Math.round(datosClima.nubosidadPct)}%` : 'N/D'}
                  {datosClima.uvMax !== null ? ` · UV ${Math.round(datosClima.uvMax)}` : ''}
                </div>
                <div className="mt-0.5 text-[10px] text-[#64748B]">
                  Cobertura celeste
                </div>
              </div>
            </div>

            {/* Selector rápido de servicios cuando aún no hay servicios asignados o seleccionados */}
            {!hasExplicitServices && catalogoServicios.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#0F2942]">
                    Simular viabilidad según el servicio a ejecutar:
                  </span>
                  <span className="text-[10.5px] text-[#475569]">
                    {modo === 'cotizador'
                      ? 'Se sincroniza automáticamente al marcar servicios'
                      : 'Vista previa para archivo KMZ/KML'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {catalogoServicios.map((svc) => {
                    const active = previewServiceCodes.includes(svc.codigo);
                    return (
                      <button
                        key={svc.codigo}
                        type="button"
                        onClick={() => togglePreviewService(svc.codigo)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#0F2942] bg-[#0F2942] text-white'
                            : 'border-slate-200 bg-white text-[#334155] hover:border-[#0284C7]'
                        }`}
                      >
                        {svc.nombre}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Desglose por servicio */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[#0F2942]">
                  Evaluación por Servicio ({resumenOperativo.evaluacionesPorServicio.length})
                </span>
                {hasExplicitServices && (
                  <span className="text-[#475569]">Servicios vinculados al predio</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {resumenOperativo.evaluacionesPorServicio.map((ev) => {
                  const style = estilosNivel(ev.nivel);
                  return (
                    <div
                      key={`${ev.servicioCodigo}-${ev.servicioNombre}`}
                      className="rounded-xl border border-slate-200/90 bg-white p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`h-2 w-2 rounded-sm shrink-0 ${style.dot}`} />
                          <span className="text-xs font-bold text-[#0F2942] truncate">
                            {ev.servicioNombre}
                          </span>
                        </div>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap shrink-0 ${style.badge}`}
                        >
                          {ev.etiquetaNivel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#334155] leading-snug">{ev.resumen}</p>
                      {ev.mejorVentanaHoraria && (
                        <div className="text-[10.5px] font-mono text-[#0284C7] tabular-nums">
                          Mejor ventana: {ev.mejorVentanaHoraria}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recomendaciones prácticas en campo */}
            {resumenOperativo.recomendacionesGenerales.length > 0 && (
              <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2.5 space-y-1">
                <div className="text-[11px] font-bold text-[#0F2942]">
                  Recomendaciones operativas
                </div>
                <ul className="space-y-0.5 text-[11px] text-[#334155]">
                  {resumenOperativo.recomendacionesGenerales.map((rec, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-[#0284C7] font-bold">·</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
