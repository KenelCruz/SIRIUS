import React, { useId, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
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
import {
  Activity,
  ArrowDownWideNarrow,
  BarChart2,
  BarChart3,
  Box,
  Maximize2,
  PieChart as PieChartIcon,
  X,
} from 'lucide-react';
import { ThreeDataChartScene, type ChartDatum3D } from './ThreeDataChartScene';

export type ChartViewMode = 'barras' | 'horizontal' | 'area' | 'dona' | '3d';
export type ChartSortMode = 'orden' | 'mayor' | 'brecha';

export interface MultiChartDatum {
  id: string;
  label: string;
  fullLabel: string;
  subtitle?: string;
  primaryValue: number;
  secondaryValue?: number;
  alert?: boolean;
  colorHex?: string;
  secondaryColorHex?: string;
}

interface InteractiveMultiChartProps {
  title: string;
  subtitle?: string;
  data: MultiChartDatum[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  alertColor?: string;
  formatValue: (val: number) => string;
  defaultMode?: ChartViewMode;
  allowedModes?: ChartViewMode[];
  selectedId?: string | null;
  onSelectItem?: (id: string) => void;
  headerRightExtra?: React.ReactNode;
  footerExtra?: React.ReactNode;
  emptyMessage?: string;
  chartHeightClassName?: string;
  deltaPositiveLabel?: string;
  deltaNegativeLabel?: string;
}

const MODE_OPTIONS: Array<{
  id: ChartViewMode;
  label: string;
  selectLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'barras', label: 'Barras', selectLabel: 'Barras verticales', icon: BarChart3 },
  { id: 'horizontal', label: 'Horiz.', selectLabel: 'Barras horizontales', icon: BarChart2 },
  { id: 'area', label: 'Tendencia', selectLabel: 'Tendencia / Área', icon: Activity },
  { id: 'dona', label: 'Dona', selectLabel: 'Distribución (Dona)', icon: PieChartIcon },
  { id: '3d', label: '3D', selectLabel: 'Columnas 3D', icon: Box },
];

const SLICE_PALETTE = [
  '#0F2942',
  '#0284C7',
  '#0D9488',
  '#D97706',
  '#6366F1',
  '#0369A1',
  '#475569',
  '#059669',
];

interface TooltipPayloadEntry {
  payload?: MultiChartDatum;
}

const MultiChartTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  primaryLabel: string;
  secondaryLabel?: string;
  formatValue: (val: number) => string;
  deltaPositiveLabel: string;
  deltaNegativeLabel: string;
}> = ({
  active,
  payload,
  primaryLabel,
  secondaryLabel,
  formatValue,
  deltaPositiveLabel,
  deltaNegativeLabel,
}) => {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const item = payload[0].payload;
  const hasSecondary = typeof item.secondaryValue === 'number';
  const diff = hasSecondary ? item.primaryValue - (item.secondaryValue ?? 0) : 0;

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xl text-xs min-w-[225px]">
      <div className="font-mono text-[11px] font-bold text-[#0284C7]">{item.label}</div>
      <div className="font-semibold text-[#0D1C2F] mt-0.5 truncate max-w-[250px]">
        {item.fullLabel}
      </div>
      {item.subtitle && (
        <div className="text-[11px] text-[#475569] mt-0.5 truncate max-w-[250px]">
          {item.subtitle}
        </div>
      )}
      <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#475569]">{primaryLabel}:</span>
          <span className="font-mono font-bold text-[#0F2942] tabular-nums">
            {formatValue(item.primaryValue)}
          </span>
        </div>
        {hasSecondary && secondaryLabel && (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#475569]">{secondaryLabel}:</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  item.alert ? 'text-[#DC2626]' : 'text-[#0284C7]'
                }`}
              >
                {formatValue(item.secondaryValue ?? 0)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1.5">
              <span className="text-[#475569]">
                {diff >= 0 ? deltaPositiveLabel : deltaNegativeLabel}:
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  diff >= 0 ? 'text-[#15803D]' : 'text-[#DC2626]'
                }`}
              >
                {formatValue(Math.abs(diff))}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

function formatCompactAxis(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `${Math.round(val / 1000)}k`;
  return String(Math.round(val));
}

export const InteractiveMultiChart: React.FC<InteractiveMultiChartProps> = ({
  title,
  subtitle,
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#0F2942',
  secondaryColor = '#0284C7',
  alertColor = '#DC2626',
  formatValue,
  defaultMode = 'barras',
  allowedModes = ['barras', 'horizontal', 'area', 'dona', '3d'],
  selectedId = null,
  onSelectItem,
  headerRightExtra,
  footerExtra,
  emptyMessage = 'No hay datos disponibles para mostrar en el gráfico.',
  chartHeightClassName = 'h-[245px]',
  deltaPositiveLabel = 'Disponible',
  deltaNegativeLabel = 'Excedido',
}) => {
  const gradientUid = useId().replace(/:/g, '');
  const [viewMode, setViewMode] = useState<ChartViewMode>(defaultMode);
  const [sortMode, setSortMode] = useState<ChartSortMode>('orden');
  const [showPrimary, setShowPrimary] = useState(true);
  const [showSecondary, setShowSecondary] = useState(true);
  const [donutSeries, setDonutSeries] = useState<'primary' | 'secondary' | 'combined'>(
    secondaryLabel ? 'combined' : 'primary'
  );
  const [activeDonutId, setActiveDonutId] = useState<string | null>(null);
  const [isExpandedModal, setIsExpandedModal] = useState(false);

  const hasSecondarySeries = useMemo(
    () => Boolean(secondaryLabel) && data.some((d) => typeof d.secondaryValue === 'number'),
    [data, secondaryLabel]
  );

  const sortedData = useMemo(() => {
    const copy = [...data];
    if (sortMode === 'mayor') {
      copy.sort((a, b) => {
        const va = Math.abs(a.primaryValue) + Math.abs(a.secondaryValue ?? 0);
        const vb = Math.abs(b.primaryValue) + Math.abs(b.secondaryValue ?? 0);
        return vb - va;
      });
    } else if (sortMode === 'brecha') {
      copy.sort((a, b) => {
        const ga =
          typeof a.secondaryValue === 'number'
            ? a.secondaryValue - a.primaryValue
            : a.primaryValue;
        const gb =
          typeof b.secondaryValue === 'number'
            ? b.secondaryValue - b.primaryValue
            : b.primaryValue;
        return gb - ga;
      });
    }
    return copy;
  }, [data, sortMode]);

  const effectivePrimary = showPrimary || (!showSecondary && hasSecondarySeries);
  const effectiveSecondary = hasSecondarySeries && (showSecondary || !showPrimary);

  const donutItems = useMemo(() => {
    const mode = hasSecondarySeries ? donutSeries : 'primary';
    return sortedData
      .map((d, idx) => {
        const val =
          mode === 'combined'
            ? Math.max(0, d.primaryValue) + Math.max(0, d.secondaryValue ?? 0)
            : mode === 'secondary'
            ? Math.max(0, d.secondaryValue ?? 0)
            : Math.max(0, d.primaryValue);
        return {
          ...d,
          donutValue: Math.round(val),
          sliceColor:
            d.colorHex ||
            (d.alert ? alertColor : SLICE_PALETTE[idx % SLICE_PALETTE.length]),
        };
      })
      .filter((d) => d.donutValue > 0);
  }, [sortedData, hasSecondarySeries, donutSeries, alertColor]);

  const donutTotal = useMemo(
    () => donutItems.reduce((s, d) => s + d.donutValue, 0),
    [donutItems]
  );

  const focusedId = selectedId ?? activeDonutId;
  const focusedItem = useMemo(
    () => (focusedId ? sortedData.find((d) => d.id === focusedId) ?? null : null),
    [focusedId, sortedData]
  );

  const chart3dData: ChartDatum3D[] = useMemo(
    () =>
      sortedData.map((d) => ({
        id: d.id,
        label: d.label,
        fullLabel: d.fullLabel,
        subtitle: d.subtitle,
        primaryValue: d.primaryValue,
        secondaryValue: d.secondaryValue,
        alert: d.alert,
        colorHex: d.colorHex,
      })),
    [sortedData]
  );

  const handleTogglePrimary = () => {
    if (showPrimary && !showSecondary) return;
    setShowPrimary((p) => !p);
  };

  const handleToggleSecondary = () => {
    if (showSecondary && !showPrimary) return;
    setShowSecondary((s) => !s);
  };

  const handleSelectByIndex = (idx: unknown) => {
    if (typeof idx === 'number' && sortedData[idx] && onSelectItem) {
      onSelectItem(sortedData[idx].id);
    }
  };

  const renderChartBody = (bodyHeightClass: string) => {
    if (sortedData.length === 0) {
      return (
        <div
          className={`flex items-center justify-center rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-4 text-center text-xs text-[#475569] ${bodyHeightClass}`}
        >
          {emptyMessage}
        </div>
      );
    }

    if (viewMode === '3d') {
      return (
        <ThreeDataChartScene
          data={chart3dData}
          primaryLabel={primaryLabel}
          secondaryLabel={secondaryLabel}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          alertColor={alertColor}
          formatValue={formatValue}
          selectedId={focusedId}
          onSelectItem={(id) => {
            setActiveDonutId((prev) => (prev === id ? null : id));
            onSelectItem?.(id);
          }}
          heightClassName={bodyHeightClass}
          showPrimary={effectivePrimary}
          showSecondary={effectiveSecondary}
        />
      );
    }

    if (viewMode === 'dona') {
      if (donutItems.length === 0) {
        return (
          <div
            className={`flex flex-col items-center justify-center rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-4 text-center text-xs text-[#475569] ${bodyHeightClass}`}
          >
            <p>Sin montos positivos para la vista en dona.</p>
            {hasSecondarySeries && (
              <button
                type="button"
                onClick={() =>
                  setDonutSeries((s) => (s === 'secondary' ? 'primary' : 'secondary'))
                }
                className="mt-2 font-semibold text-[#0284C7] hover:underline"
              >
                Cambiar serie
              </button>
            )}
          </div>
        );
      }

      const activeSlice = donutItems.find((d) => d.id === focusedId) ?? null;

      return (
        <div
          className={`grid grid-cols-1 @[440px]:grid-cols-12 gap-3 items-center rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 ${bodyHeightClass} min-h-[245px]`}
        >
          <div className="@[440px]:col-span-5 relative h-[190px] @[440px]:h-[220px] min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
              <PieChart>
                <Pie
                  data={donutItems}
                  dataKey="donutValue"
                  nameKey="label"
                  innerRadius="55%"
                  outerRadius="84%"
                  paddingAngle={2.5}
                  onClick={(_, idx) => {
                    const clicked = donutItems[idx];
                    if (clicked) {
                      setActiveDonutId((prev) =>
                        prev === clicked.id ? null : clicked.id
                      );
                      onSelectItem?.(clicked.id);
                    }
                  }}
                >
                  {donutItems.map((entry) => {
                    const isFocused = focusedId === entry.id;
                    return (
                      <Cell
                        key={entry.id}
                        fill={entry.sliceColor}
                        stroke={isFocused ? '#0F2942' : '#FFFFFF'}
                        strokeWidth={isFocused ? 2.5 : 1.2}
                        className="cursor-pointer"
                      />
                    );
                  })}
                </Pie>
                <Tooltip
                  content={
                    <MultiChartTooltip
                      primaryLabel={primaryLabel}
                      secondaryLabel={secondaryLabel}
                      formatValue={formatValue}
                      deltaPositiveLabel={deltaPositiveLabel}
                      deltaNegativeLabel={deltaNegativeLabel}
                    />
                  }
                />
              </PieChart>
            </ResponsiveContainer>
            {/* Center Total Readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#475569] truncate max-w-[96px]">
                {activeSlice ? activeSlice.label : 'Total'}
              </span>
              <span className="font-mono text-xs font-bold text-[#0F2942] tabular-nums truncate max-w-[110px]">
                {formatValue(activeSlice ? activeSlice.donutValue : donutTotal)}
              </span>
            </div>
          </div>

          <div className="@[440px]:col-span-7 flex flex-col h-full justify-between gap-2 min-w-0">
            {hasSecondarySeries && secondaryLabel && (
              <div className="inline-flex self-start rounded-xl border border-slate-200 bg-white p-0.5 text-[10.5px] max-w-full overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setDonutSeries('combined')}
                  className={`rounded-lg px-2 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    donutSeries === 'combined'
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  Total
                </button>
                <button
                  type="button"
                  onClick={() => setDonutSeries('primary')}
                  className={`rounded-lg px-2 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    donutSeries === 'primary'
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  {primaryLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setDonutSeries('secondary')}
                  className={`rounded-lg px-2 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    donutSeries === 'secondary'
                      ? 'bg-[#0284C7] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  {secondaryLabel}
                </button>
              </div>
            )}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-[190px]">
              {donutItems.map((d) => {
                const pct =
                  donutTotal > 0 ? ((d.donutValue / donutTotal) * 100).toFixed(1) : '0.0';
                const isSel = focusedId === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setActiveDonutId((prev) => (prev === d.id ? null : d.id));
                      onSelectItem?.(d.id);
                    }}
                    className={`w-full rounded-lg px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                      isSel
                        ? 'bg-[#0F2942] text-white'
                        : 'bg-white/80 hover:bg-white text-[#0D1C2F]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: d.sliceColor }}
                        />
                        <span className="truncate font-semibold">{d.fullLabel}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span
                          className={`hidden @[520px]:inline font-mono text-[10.5px] ${
                            isSel ? 'text-slate-200' : 'text-[#475569]'
                          }`}
                        >
                          {formatValue(d.donutValue)}
                        </span>
                        <span
                          className={`font-mono text-[10.5px] font-bold ${
                            isSel ? 'text-[#38BDF8]' : 'text-[#0F2942]'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (viewMode === 'area') {
      const gradPrimaryId = `grad-p-${gradientUid}`;
      const gradSecondaryId = `grad-s-${gradientUid}`;
      return (
        <div
          className={`w-full min-w-0 rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 ${bodyHeightClass}`}
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
            <AreaChart
              data={sortedData}
              margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              onClick={(state) => handleSelectByIndex(state?.activeTooltipIndex)}
            >
              <defs>
                <linearGradient id={gradPrimaryId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={primaryColor} stopOpacity={0.28} />
                  <stop offset="95%" stopColor={primaryColor} stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id={gradSecondaryId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={secondaryColor} stopOpacity={0.34} />
                  <stop offset="95%" stopColor={secondaryColor} stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{
                  fontSize: 10.5,
                  fill: '#475569',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={formatCompactAxis}
                tick={{
                  fontSize: 10.5,
                  fill: '#475569',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
                axisLine={false}
                tickLine={false}
                width={44}
              />
              <Tooltip
                content={
                  <MultiChartTooltip
                    primaryLabel={primaryLabel}
                    secondaryLabel={secondaryLabel}
                    formatValue={formatValue}
                    deltaPositiveLabel={deltaPositiveLabel}
                    deltaNegativeLabel={deltaNegativeLabel}
                  />
                }
              />
              {effectivePrimary && (
                <Area
                  type="monotone"
                  dataKey="primaryValue"
                  name={primaryLabel}
                  stroke={primaryColor}
                  strokeWidth={2.2}
                  fill={`url(#${gradPrimaryId})`}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#FFFFFF' }}
                />
              )}
              {effectiveSecondary && (
                <Area
                  type="monotone"
                  dataKey="secondaryValue"
                  name={secondaryLabel}
                  stroke={secondaryColor}
                  strokeWidth={2.2}
                  fill={`url(#${gradSecondaryId})`}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#FFFFFF' }}
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (viewMode === 'horizontal') {
      return (
        <div
          className={`w-full min-w-0 rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 ${bodyHeightClass}`}
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
            <BarChart
              data={sortedData}
              layout="vertical"
              margin={{ top: 4, right: 14, left: 6, bottom: 0 }}
              barGap={3}
              onClick={(state) => handleSelectByIndex(state?.activeTooltipIndex)}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
              <XAxis
                type="number"
                tickFormatter={formatCompactAxis}
                tick={{
                  fontSize: 10.5,
                  fill: '#475569',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={76}
                tick={{
                  fontSize: 10.5,
                  fill: '#0F2942',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={
                  <MultiChartTooltip
                    primaryLabel={primaryLabel}
                    secondaryLabel={secondaryLabel}
                    formatValue={formatValue}
                    deltaPositiveLabel={deltaPositiveLabel}
                    deltaNegativeLabel={deltaNegativeLabel}
                  />
                }
                cursor={{ fill: '#E2E8F0', opacity: 0.4 }}
              />
              {effectivePrimary && (
                <Bar
                  dataKey="primaryValue"
                  name={primaryLabel}
                  fill={primaryColor}
                  radius={[0, 4, 4, 0]}
                  maxBarSize={16}
                  className={onSelectItem ? 'cursor-pointer' : undefined}
                >
                  {sortedData.map((entry) => (
                    <Cell
                      key={`hp-${entry.id}`}
                      fill={
                        entry.colorHex ||
                        (!hasSecondarySeries && entry.alert ? alertColor : primaryColor)
                      }
                      fillOpacity={focusedId && focusedId !== entry.id ? 0.45 : 1}
                    />
                  ))}
                </Bar>
              )}
              {effectiveSecondary && (
                <Bar
                  dataKey="secondaryValue"
                  name={secondaryLabel}
                  fill={secondaryColor}
                  radius={[0, 4, 4, 0]}
                  maxBarSize={16}
                  className={onSelectItem ? 'cursor-pointer' : undefined}
                >
                  {sortedData.map((entry) => (
                    <Cell
                      key={`hs-${entry.id}`}
                      fill={entry.secondaryColorHex || (entry.alert ? alertColor : secondaryColor)}
                      fillOpacity={focusedId && focusedId !== entry.id ? 0.45 : 1}
                    />
                  ))}
                </Bar>
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      );
    }

    // Default: Vertical Grouped Bars ('barras')
    return (
      <div
        className={`w-full min-w-0 rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 ${bodyHeightClass}`}
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
          <BarChart
            data={sortedData}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            barGap={4}
            onClick={(state) => handleSelectByIndex(state?.activeTooltipIndex)}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{
                fontSize: 10.5,
                fill: '#475569',
                fontFamily: 'JetBrains Mono, monospace',
              }}
              axisLine={{ stroke: '#CBD5E1' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={formatCompactAxis}
              tick={{
                fontSize: 10.5,
                fill: '#475569',
                fontFamily: 'JetBrains Mono, monospace',
              }}
              axisLine={false}
              tickLine={false}
              width={44}
            />
            <Tooltip
              content={
                <MultiChartTooltip
                  primaryLabel={primaryLabel}
                  secondaryLabel={secondaryLabel}
                  formatValue={formatValue}
                  deltaPositiveLabel={deltaPositiveLabel}
                  deltaNegativeLabel={deltaNegativeLabel}
                />
              }
              cursor={{ fill: '#E2E8F0', opacity: 0.42 }}
            />
            {effectivePrimary && (
              <Bar
                dataKey="primaryValue"
                name={primaryLabel}
                fill={primaryColor}
                radius={[4, 4, 0, 0]}
                maxBarSize={26}
                className={onSelectItem ? 'cursor-pointer' : undefined}
              >
                {sortedData.map((entry) => (
                  <Cell
                    key={`vp-${entry.id}`}
                    fill={
                      entry.colorHex ||
                      (!hasSecondarySeries && entry.alert ? alertColor : primaryColor)
                    }
                    fillOpacity={focusedId && focusedId !== entry.id ? 0.45 : 1}
                  />
                ))}
              </Bar>
            )}
            {effectiveSecondary && (
              <Bar
                dataKey="secondaryValue"
                name={secondaryLabel}
                fill={secondaryColor}
                radius={[4, 4, 0, 0]}
                maxBarSize={26}
                className={onSelectItem ? 'cursor-pointer' : undefined}
              >
                {sortedData.map((entry) => (
                  <Cell
                    key={`vs-${entry.id}`}
                    fill={entry.secondaryColorHex || (entry.alert ? alertColor : secondaryColor)}
                    fillOpacity={focusedId && focusedId !== entry.id ? 0.45 : 1}
                  />
                ))}
              </Bar>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  };

  const renderInteractiveFooter = () => (
    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
      {/* Clickable Series Visibility Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleTogglePrimary}
          aria-pressed={effectivePrimary}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
            effectivePrimary
              ? 'border-slate-200 bg-[#F8FAFC] text-[#0F2942]'
              : 'border-slate-200/70 bg-white text-slate-400 line-through'
          }`}
          title="Mostrar u ocultar serie"
        >
          <span
            className="h-2.5 w-2.5 rounded-sm shrink-0"
            style={{ backgroundColor: primaryColor }}
          />
          {primaryLabel}
        </button>

        {hasSecondarySeries && secondaryLabel && (
          <button
            type="button"
            onClick={handleToggleSecondary}
            aria-pressed={effectiveSecondary}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
              effectiveSecondary
                ? 'border-slate-200 bg-[#F8FAFC] text-[#0F2942]'
                : 'border-slate-200/70 bg-white text-slate-400 line-through'
            }`}
            title="Mostrar u ocultar serie"
          >
            <span
              className="h-2.5 w-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: secondaryColor }}
            />
            {secondaryLabel}
          </button>
        )}
      </div>

      {/* Focused Item Summary or Sort Control */}
      <div className="flex flex-wrap items-center gap-2">
        {focusedItem && (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-[#F0F9FF] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#0F2942] tabular-nums">
            <span className="truncate max-w-[130px]">{focusedItem.label}:</span>
            <span>
              {formatValue(
                focusedItem.primaryValue + (focusedItem.secondaryValue ?? 0)
              )}
            </span>
          </div>
        )}

        {sortedData.length > 1 && (
          <button
            type="button"
            onClick={() =>
              setSortMode((m) =>
                m === 'orden' ? 'mayor' : m === 'mayor' ? 'brecha' : 'orden'
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-[#475569] hover:text-[#0F2942] whitespace-nowrap shrink-0"
            title="Cambiar orden de los datos"
          >
            <ArrowDownWideNarrow className="h-3 w-3 text-[#0284C7]" />
            {sortMode === 'orden'
              ? 'Orden natural'
              : sortMode === 'mayor'
              ? 'Mayor monto'
              : 'Mayor brecha'}
          </button>
        )}
      </div>
    </div>
  );

  const visibleModes = MODE_OPTIONS.filter((m) => allowedModes.includes(m.id));
  const ActiveModeIcon =
    visibleModes.find((m) => m.id === viewMode)?.icon ?? BarChart3;

  return (
    <>
      <div className="@container rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-4 sm:p-5 flex flex-col justify-between h-full min-w-0 overflow-hidden">
        {/* Container-Responsive Card Header + Mode Switcher */}
        <div className="flex flex-col @[460px]:flex-row @[460px]:items-start justify-between gap-2.5 mb-3 min-w-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#0F2942] truncate">{title}</h2>
            {subtitle && (
              <p className="text-xs text-[#475569] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between @[460px]:justify-end gap-1.5 min-w-0 max-w-full">
            {headerRightExtra}

            {/* Compact Container (< 460px): Accessible Dropdown Selector (zero overflow) */}
            <div className="flex @[460px]:hidden items-center gap-1.5 min-w-0">
              <div className="relative inline-flex items-center">
                <ActiveModeIcon className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#0284C7]" />
                <select
                  value={viewMode}
                  onChange={(e) => setViewMode(e.target.value as ChartViewMode)}
                  aria-label={`Tipo de gráfico para ${title}`}
                  className="rounded-xl border border-slate-200 bg-[#F1F5F9] pl-7 pr-6 py-1.5 text-[11px] font-semibold text-[#0F2942] focus:border-[#0284C7] focus:bg-white focus:outline-none min-h-[34px]"
                >
                  {visibleModes.map((m) => (
                    <option key={`sel-${m.id}`} value={m.id}>
                      {m.selectLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Medium / Wide Container (>= 460px): Inline Segmented Mode Track */}
            <div
              className="hidden @[460px]:inline-flex items-center rounded-xl border border-slate-200/80 bg-[#F1F5F9] p-0.5 max-w-full"
              role="group"
              aria-label={`Tipo de gráfico para ${title}`}
            >
              {visibleModes.map((m) => {
                const Icon = m.icon;
                const active = viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0F2942] text-white shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                    title={`Ver como ${m.selectLabel}`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span className={active ? 'inline' : 'hidden @[620px]:inline'}>
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {sortedData.length > 0 && (
              <button
                type="button"
                onClick={() => setIsExpandedModal(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#475569] hover:text-[#0F2942] hover:bg-slate-50 shrink-0"
                title="Ampliar gráfico"
                aria-label="Ampliar gráfico"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Main Interactive Plot */}
        {renderChartBody(chartHeightClassName)}

        {/* Interactive Legend Toggles & Sort */}
        {sortedData.length > 0 && renderInteractiveFooter()}

        {/* Optional Distribution Breakdown Strip */}
        {footerExtra}
      </div>

      {/* Expanded Fullscreen Modal View */}
      {isExpandedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 sirius-backdrop-in"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={() => setIsExpandedModal(false)}
        >
          <div
            className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl sirius-modal-arc"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-[#0F2942]">{title}</h3>
                {subtitle && <p className="text-xs text-[#475569]">{subtitle}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {headerRightExtra}
                <div className="inline-flex rounded-xl border border-slate-200/80 bg-[#F1F5F9] p-0.5 overflow-x-auto max-w-full">
                  {visibleModes.map((m) => {
                    const Icon = m.icon;
                    const active = viewMode === m.id;
                    return (
                      <button
                        key={`exp-${m.id}`}
                        type="button"
                        onClick={() => setViewMode(m.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#0F2942] text-white shadow-sm'
                            : 'text-[#475569] hover:text-[#0F2942]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setIsExpandedModal(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]"
                  aria-label="Cerrar vista ampliada"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {renderChartBody('h-[380px] sm:h-[440px]')}
            {renderInteractiveFooter()}
          </div>
        </div>
      )}
    </>
  );
};
