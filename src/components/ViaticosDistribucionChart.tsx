import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Layers, PieChart as PieChartIcon, RotateCcw } from 'lucide-react';
import {
  calcularDistribucionCategoriaEstado,
  type FilaDistribucionCategoriaEstado,
} from '../domain';
import type { CategoriaViatico, EstadoAprobacionViatico, Viatico } from '../types/domain';
import { formatRD } from '../utils/geodesy';

interface ViaticosDistribucionChartProps {
  viaticos: Viatico[];
  moneda?: string;
  etiquetaPeriodo?: string;
  categoriaActiva?: CategoriaViatico | 'ALL';
  estadoActivo?: EstadoAprobacionViatico | 'ALL';
  onToggleCategoria?: (categoria: CategoriaViatico) => void;
  onToggleEstado?: (estado: EstadoAprobacionViatico) => void;
  onLimpiarSeleccion?: () => void;
}

const COLOR_APROBADO = '#15803D';
const COLOR_PENDIENTE = '#D97706';
const COLOR_RECHAZADO = '#DC2626';

const ESTADO_META: Record<
  EstadoAprobacionViatico,
  { label: string; color: string; textClass: string }
> = {
  aprobado: { label: 'Aprobados', color: COLOR_APROBADO, textClass: 'text-[#15803D]' },
  pendiente: { label: 'Pendientes', color: COLOR_PENDIENTE, textClass: 'text-[#B45309]' },
  rechazado: { label: 'Rechazados', color: COLOR_RECHAZADO, textClass: 'text-[#DC2626]' },
};

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `${Math.round(val / 1000)}k`;
  return String(Math.round(val));
}

interface BarTooltipDatum extends FilaDistribucionCategoriaEstado {
  valAprobado: number;
  valPendiente: number;
  valRechazado: number;
  valTotal: number;
}

const CategoriaEstadoTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload?: BarTooltipDatum }>;
  metrica: 'monto' | 'cantidad';
  moneda: string;
}> = ({ active, payload, metrica, moneda }) => {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const item = payload[0].payload;
  const fmt = (monto: number, cant: number) =>
    metrica === 'monto'
      ? `${formatRD(monto, moneda)} (${cant})`
      : `${cant} comp. · ${formatRD(monto, moneda)}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-lg text-xs min-w-[235px]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-1.5">
        <span className="font-bold text-[#0F2942]">{item.categoria}</span>
        <span className="font-mono font-bold text-[#0F2942] tabular-nums">
          {metrica === 'monto'
            ? formatRD(item.montoTotalRD, moneda)
            : `${item.cantidadTotal} comp.`}
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[#334155]">
            <span
              className="h-2.5 w-2.5 rounded-[2px] shrink-0"
              style={{ backgroundColor: COLOR_APROBADO }}
            />
            Aprobados
          </span>
          <span className="font-mono font-semibold text-[#15803D] tabular-nums">
            {fmt(item.montoAprobadoRD, item.cantidadAprobados)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[#334155]">
            <span
              className="h-2.5 w-2.5 rounded-[2px] shrink-0"
              style={{ backgroundColor: COLOR_PENDIENTE }}
            />
            Pendientes
          </span>
          <span className="font-mono font-semibold text-[#B45309] tabular-nums">
            {fmt(item.montoPendienteRD, item.cantidadPendientes)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[#334155]">
            <span
              className="h-2.5 w-2.5 rounded-[2px] shrink-0"
              style={{ backgroundColor: COLOR_RECHAZADO }}
            />
            Rechazados
          </span>
          <span className="font-mono font-semibold text-[#DC2626] tabular-nums">
            {fmt(item.montoRechazadoRD, item.cantidadRechazados)}
          </span>
        </div>
      </div>
      <div className="mt-2 border-t border-slate-100 pt-1.5 text-[10px] text-[#475569]">
        Haz clic en la barra para filtrar por esta categoría.
      </div>
    </div>
  );
};

interface DonutSliceItem {
  estado: EstadoAprobacionViatico;
  etiqueta: string;
  cantidad: number;
  montoRD: number;
  porcentajeMontoPct: number;
  porcentajeCantidadPct: number;
  valor: number;
  color: string;
}

const EstadoDonutTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload?: DonutSliceItem }>;
  metrica: 'monto' | 'cantidad';
  moneda: string;
}> = ({ active, payload, metrica, moneda }) => {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const item = payload[0].payload;
  const pct = metrica === 'monto' ? item.porcentajeMontoPct : item.porcentajeCantidadPct;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-lg text-xs min-w-[200px]">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 font-bold text-[#0F2942]">
          <span
            className="h-2.5 w-2.5 rounded-[2px] shrink-0"
            style={{ backgroundColor: item.color }}
          />
          {item.etiqueta}
        </span>
        <span className="font-mono font-bold text-[#0F2942] tabular-nums">{pct.toFixed(1)}%</span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 font-mono text-[11px] tabular-nums text-[#334155]">
        <span>{formatRD(item.montoRD, moneda)}</span>
        <span>{item.cantidad} comp.</span>
      </div>
    </div>
  );
};

export const ViaticosDistribucionChart: React.FC<ViaticosDistribucionChartProps> = ({
  viaticos,
  moneda = 'RD$',
  etiquetaPeriodo = 'Todos los meses',
  categoriaActiva = 'ALL',
  estadoActivo = 'ALL',
  onToggleCategoria,
  onToggleEstado,
  onLimpiarSeleccion,
}) => {
  const [metrica, setMetrica] = useState<'monto' | 'cantidad'>('monto');
  const [disposicion, setDisposicion] = useState<'apilado' | 'comparativo'>('apilado');
  const [seriesVisibles, setSeriesVisibles] = useState<Record<EstadoAprobacionViatico, boolean>>({
    aprobado: true,
    pendiente: true,
    rechazado: true,
  });

  const distribucion = useMemo(
    () => calcularDistribucionCategoriaEstado(viaticos),
    [viaticos]
  );

  const barData = useMemo<BarTooltipDatum[]>(() => {
    return distribucion.porCategoria.map((row) => ({
      ...row,
      valAprobado: metrica === 'monto' ? row.montoAprobadoRD : row.cantidadAprobados,
      valPendiente: metrica === 'monto' ? row.montoPendienteRD : row.cantidadPendientes,
      valRechazado: metrica === 'monto' ? row.montoRechazadoRD : row.cantidadRechazados,
      valTotal: metrica === 'monto' ? row.montoTotalRD : row.cantidadTotal,
    }));
  }, [distribucion.porCategoria, metrica]);

  const donutData = useMemo<DonutSliceItem[]>(() => {
    return distribucion.porEstado
      .map((item) => ({
        ...item,
        valor: metrica === 'monto' ? item.montoRD : item.cantidad,
        color: ESTADO_META[item.estado].color,
      }))
      .filter((item) => item.valor > 0);
  }, [distribucion.porEstado, metrica]);

  const toggleSerie = (estado: EstadoAprobacionViatico) => {
    setSeriesVisibles((prev) => {
      const next = { ...prev, [estado]: !prev[estado] };
      if (!next.aprobado && !next.pendiente && !next.rechazado) {
        return prev;
      }
      return next;
    });
  };

  const haySeleccionActiva = categoriaActiva !== 'ALL' || estadoActivo !== 'ALL';

  const centerReadout = useMemo(() => {
    if (estadoActivo !== 'ALL') {
      const found = distribucion.porEstado.find((e) => e.estado === estadoActivo);
      if (found) {
        return {
          label: found.etiqueta,
          value:
            metrica === 'monto'
              ? formatCompactMoney(found.montoRD)
              : `${found.cantidad} comp.`,
        };
      }
    }
    return {
      label: 'Total',
      value:
        metrica === 'monto'
          ? formatCompactMoney(distribucion.totales.montoTotalRD)
          : `${distribucion.totales.cantidadTotal} comp.`,
    };
  }, [distribucion, estadoActivo, metrica]);

  return (
    <section
      aria-label="Distribución interactiva de viáticos por categoría y estado"
      className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden"
    >
      {/* Cabecera y controles interactivos */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 bg-[#F8FAFC] px-4 sm:px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[#0F2942]">
              Distribución por categoría y estado de aprobación
            </h3>
            {haySeleccionActiva && onLimpiarSeleccion && (
              <button
                type="button"
                onClick={onLimpiarSeleccion}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                Quitar selección
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#475569] mt-0.5">
            {etiquetaPeriodo} · Haz clic en una categoría o estado para filtrar el libro de viáticos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de métrica */}
          <div
            role="group"
            aria-label="Métrica del gráfico"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5"
          >
            <button
              type="button"
              aria-pressed={metrica === 'monto'}
              onClick={() => setMetrica('monto')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                metrica === 'monto'
                  ? 'bg-[#0F2942] text-white'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              Monto ({moneda})
            </button>
            <button
              type="button"
              aria-pressed={metrica === 'cantidad'}
              onClick={() => setMetrica('cantidad')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                metrica === 'cantidad'
                  ? 'bg-[#0F2942] text-white'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              Comprobantes
            </button>
          </div>

          {/* Selector de disposición */}
          <div
            role="group"
            aria-label="Modo de barras"
            className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5"
          >
            <button
              type="button"
              aria-pressed={disposicion === 'apilado'}
              onClick={() => setDisposicion('apilado')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                disposicion === 'apilado'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Apilado
            </button>
            <button
              type="button"
              aria-pressed={disposicion === 'comparativo'}
              onClick={() => setDisposicion('comparativo')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[32px] ${
                disposicion === 'comparativo'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Comparativo
            </button>
          </div>
        </div>
      </div>

      {viaticos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 px-4 text-center text-xs text-[#475569]">
          <PieChartIcon className="h-7 w-7 text-slate-300 mb-2" />
          No hay viáticos en el período seleccionado para graficar su distribución.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
          {/* Panel izquierdo: Barras Recharts por Categoría × Estado */}
          <div className="p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0F2942]">
                Gasto por categoría desglosado por estado
              </span>
              <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                {categoriaActiva === 'ALL' ? '6 categorías' : `Filtro: ${categoriaActiva}`}
              </span>
            </div>

            <div className="h-[240px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
                <BarChart
                  data={barData}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                  barCategoryGap={disposicion === 'apilado' ? '26%' : '18%'}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="etiquetaCorta"
                    tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) =>
                      metrica === 'monto' ? formatCompactMoney(Number(v)) : String(v)
                    }
                    allowDecimals={metrica === 'monto'}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(241, 245, 249, 0.7)' }}
                    content={<CategoriaEstadoTooltip metrica={metrica} moneda={moneda} />}
                  />
                  {seriesVisibles.aprobado && (
                    <Bar
                      dataKey="valAprobado"
                      name="Aprobados"
                      stackId={disposicion === 'apilado' ? 'estado' : undefined}
                      radius={
                        disposicion === 'comparativo' ||
                        (!seriesVisibles.pendiente && !seriesVisibles.rechazado)
                          ? [4, 4, 0, 0]
                          : [0, 0, 0, 0]
                      }
                      onClick={(_, idx) => {
                        const row = barData[idx];
                        if (row) onToggleCategoria?.(row.categoria);
                      }}
                      className="cursor-pointer"
                    >
                      {barData.map((entry) => {
                        const dimmed =
                          (categoriaActiva !== 'ALL' && categoriaActiva !== entry.categoria) ||
                          (estadoActivo !== 'ALL' && estadoActivo !== 'aprobado');
                        return (
                          <Cell
                            key={`apr-${entry.categoria}`}
                            fill={COLOR_APROBADO}
                            fillOpacity={dimmed ? 0.25 : 0.92}
                          />
                        );
                      })}
                    </Bar>
                  )}
                  {seriesVisibles.pendiente && (
                    <Bar
                      dataKey="valPendiente"
                      name="Pendientes"
                      stackId={disposicion === 'apilado' ? 'estado' : undefined}
                      radius={
                        disposicion === 'comparativo' || !seriesVisibles.rechazado
                          ? [4, 4, 0, 0]
                          : [0, 0, 0, 0]
                      }
                      onClick={(_, idx) => {
                        const row = barData[idx];
                        if (row) onToggleCategoria?.(row.categoria);
                      }}
                      className="cursor-pointer"
                    >
                      {barData.map((entry) => {
                        const dimmed =
                          (categoriaActiva !== 'ALL' && categoriaActiva !== entry.categoria) ||
                          (estadoActivo !== 'ALL' && estadoActivo !== 'pendiente');
                        return (
                          <Cell
                            key={`pen-${entry.categoria}`}
                            fill={COLOR_PENDIENTE}
                            fillOpacity={dimmed ? 0.25 : 0.92}
                          />
                        );
                      })}
                    </Bar>
                  )}
                  {seriesVisibles.rechazado && (
                    <Bar
                      dataKey="valRechazado"
                      name="Rechazados"
                      stackId={disposicion === 'apilado' ? 'estado' : undefined}
                      radius={[4, 4, 0, 0]}
                      onClick={(_, idx) => {
                        const row = barData[idx];
                        if (row) onToggleCategoria?.(row.categoria);
                      }}
                      className="cursor-pointer"
                    >
                      {barData.map((entry) => {
                        const dimmed =
                          (categoriaActiva !== 'ALL' && categoriaActiva !== entry.categoria) ||
                          (estadoActivo !== 'ALL' && estadoActivo !== 'rechazado');
                        return (
                          <Cell
                            key={`rec-${entry.categoria}`}
                            fill={COLOR_RECHAZADO}
                            fillOpacity={dimmed ? 0.25 : 0.92}
                          />
                        );
                      })}
                    </Bar>
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Leyenda interactiva de series */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['aprobado', 'pendiente', 'rechazado'] as const).map((est) => {
                  const visible = seriesVisibles[est];
                  const meta = ESTADO_META[est];
                  return (
                    <button
                      key={est}
                      type="button"
                      aria-pressed={visible}
                      onClick={() => toggleSerie(est)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition-opacity min-h-[30px] whitespace-nowrap shrink-0 ${
                        visible
                          ? 'border-slate-200 bg-white text-[#0F2942]'
                          : 'border-slate-200 bg-slate-50 text-slate-400 opacity-60'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-[2px] shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      {meta.label}
                    </button>
                  );
                })}
              </div>
              <span className="text-[#475569]">
                Activa o desactiva series en la leyenda
              </span>
            </div>
          </div>

          {/* Panel derecho: Dona Recharts por Estado de Aprobación */}
          <div className="p-4 sm:p-5 flex flex-col justify-between gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#0F2942]">Proporción por estado</span>
              <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                {distribucion.totales.cantidadTotal} comp.
              </span>
            </div>

            <div className="relative h-[165px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="valor"
                    nameKey="etiqueta"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={2.5}
                    onClick={(_, idx) => {
                      const clicked = donutData[idx];
                      if (clicked) onToggleEstado?.(clicked.estado);
                    }}
                    className="cursor-pointer"
                  >
                    {donutData.map((slice) => {
                      const dimmed =
                        estadoActivo !== 'ALL' && estadoActivo !== slice.estado;
                      return (
                        <Cell
                          key={slice.estado}
                          fill={slice.color}
                          fillOpacity={dimmed ? 0.28 : 0.95}
                          stroke={estadoActivo === slice.estado ? '#0F2942' : '#FFFFFF'}
                          strokeWidth={estadoActivo === slice.estado ? 2 : 1.5}
                        />
                      );
                    })}
                  </Pie>
                  <Tooltip
                    content={<EstadoDonutTooltip metrica={metrica} moneda={moneda} />}
                  />
                </PieChart>
              </ResponsiveContainer>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                  {centerReadout.label}
                </span>
                <span className="font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                  {centerReadout.value}
                </span>
              </div>
            </div>

            {/* Desglose tabular clicable por estado */}
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {distribucion.porEstado.map((item) => {
                const meta = ESTADO_META[item.estado];
                const activo = estadoActivo === item.estado;
                const pct =
                  metrica === 'monto' ? item.porcentajeMontoPct : item.porcentajeCantidadPct;
                return (
                  <button
                    key={item.estado}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => onToggleEstado?.(item.estado)}
                    className={`w-full flex items-center justify-between gap-2 py-2 px-2 text-left text-xs transition-colors hover:bg-[#F8FAFC] ${
                      activo ? 'bg-[#F0F9FF] font-semibold' : ''
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-[2px] shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="text-[#0F2942] truncate">{item.etiqueta}</span>
                      <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                        ({item.cantidad})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                      <span className="text-[11px] text-[#475569]">{pct.toFixed(1)}%</span>
                      <span className={`font-semibold ${meta.textClass}`}>
                        {formatRD(item.montoRD, moneda)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
