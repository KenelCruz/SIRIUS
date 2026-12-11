import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  Filter,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  calcularRangoFechaPreset,
  obtenerHoySantoDomingoIso,
  type PresetRangoFechasOperacion,
} from '../domain';

export interface StatusMultiSelectOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  dotClass?: string;
}

export interface DateRangeStatusFilterBarProps<T extends string = string> {
  // Búsqueda opcional (ej. Proyectos)
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;

  // Selector de rango de fechas (siempre visible)
  fechaDesde: string;
  fechaHasta: string;
  onFechaDesdeChange: (value: string) => void;
  onFechaHastaChange: (value: string) => void;
  onApplyPreset: (range: {
    preset: PresetRangoFechasOperacion;
    fechaDesde: string;
    fechaHasta: string;
  }) => void;
  onClearDateRange?: () => void;
  rangeError?: string | null;

  // Selector múltiple de estados
  statusLabel?: string;
  statusOptions: Array<StatusMultiSelectOption<T>>;
  selectedStatuses: T[];
  onToggleStatus: (status: T) => void;
  onClearStatuses: () => void;

  // Controles adicionales y barra de estado/resumen
  inlineControls?: React.ReactNode;
  secondaryRow?: React.ReactNode;
  actionsRight?: React.ReactNode;
  summaryContent?: React.ReactNode;
  hasActiveFilters: boolean;
  onClearAll: () => void;
  clearLabel?: string;
}

const PRESETS_RAPIDOS: Array<{ id: PresetRangoFechasOperacion; label: string }> = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ultimos_7', label: '7 días' },
  { id: 'ultimos_30', label: '30 días' },
  { id: 'este_mes', label: 'Este mes' },
  { id: 'mes_anterior', label: 'Mes ant.' },
];

export function DateRangeStatusFilterBar<T extends string = string>({
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Buscar...',
  fechaDesde,
  fechaHasta,
  onFechaDesdeChange,
  onFechaHastaChange,
  onApplyPreset,
  onClearDateRange,
  rangeError,
  statusLabel = 'Estados',
  statusOptions,
  selectedStatuses,
  onToggleStatus,
  onClearStatuses,
  inlineControls,
  secondaryRow,
  actionsRight,
  summaryContent,
  hasActiveFilters,
  onClearAll,
  clearLabel = 'Limpiar filtros',
}: DateRangeStatusFilterBarProps<T>) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const desdeInputId = useId();
  const hastaInputId = useId();

  const hoyIso = useMemo(() => obtenerHoySantoDomingoIso(), []);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen]);

  const activePreset = useMemo(() => {
    if (!fechaDesde || !fechaHasta) return null;
    for (const p of PRESETS_RAPIDOS) {
      const calc = calcularRangoFechaPreset(p.id, hoyIso);
      if (calc.fechaDesde === fechaDesde && calc.fechaHasta === fechaHasta) {
        return p.id;
      }
    }
    return null;
  }, [fechaDesde, fechaHasta, hoyIso]);

  const statusButtonSummary = useMemo(() => {
    if (selectedStatuses.length === 0) return 'Todos los estados';
    if (selectedStatuses.length === 1) {
      return (
        statusOptions.find((o) => o.value === selectedStatuses[0])?.label ??
        selectedStatuses[0]
      );
    }
    return `${selectedStatuses.length} estados`;
  }, [selectedStatuses, statusOptions]);

  const selectedOptions = useMemo(
    () => statusOptions.filter((opt) => selectedStatuses.includes(opt.value)),
    [statusOptions, selectedStatuses]
  );

  const hasDateRange = Boolean(fechaDesde.trim() || fechaHasta.trim());

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 space-y-3">
      {/* Fila superior: Búsqueda (opcional) + Rango de fechas + Multi-select de estados + Acciones */}
      <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
        {onSearchChange && (
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-8 py-2 text-xs text-[#0F2942] placeholder:text-slate-400 focus:border-[#0284C7] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7]/25 min-h-[42px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-[#0F2942]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Selector de rango de fechas siempre accesible */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2942] shrink-0 mr-0.5">
            <Calendar className="h-4 w-4 text-[#0284C7]" />
            <span className="hidden sm:inline">Rango</span>
          </div>

          <label
            htmlFor={desdeInputId}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#475569] focus-within:border-[#0284C7] focus-within:bg-white min-h-[42px]"
          >
            <span className="font-medium text-[#475569]">Desde</span>
            <input
              id={desdeInputId}
              type="date"
              aria-label="Fecha desde"
              value={fechaDesde}
              max={fechaHasta || undefined}
              onChange={(e) => onFechaDesdeChange(e.target.value)}
              className="bg-transparent font-mono text-xs text-[#0F2942] tabular-nums focus:outline-none"
            />
          </label>

          <label
            htmlFor={hastaInputId}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs text-[#475569] focus-within:border-[#0284C7] focus-within:bg-white min-h-[42px]"
          >
            <span className="font-medium text-[#475569]">Hasta</span>
            <input
              id={hastaInputId}
              type="date"
              aria-label="Fecha hasta"
              value={fechaHasta}
              min={fechaDesde || undefined}
              onChange={(e) => onFechaHastaChange(e.target.value)}
              className="bg-transparent font-mono text-xs text-[#0F2942] tabular-nums focus:outline-none"
            />
          </label>

          {hasDateRange && onClearDateRange && (
            <button
              type="button"
              onClick={onClearDateRange}
              title="Quitar rango de fechas"
              aria-label="Quitar rango de fechas"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-2 text-slate-500 hover:border-slate-300 hover:text-[#0F2942] min-h-[42px] min-w-[38px] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Selector múltiple de estados */}
        <div ref={dropdownRef} className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={dropdownOpen}
            aria-controls={listboxId}
            aria-label={`Filtrar por ${statusLabel.toLowerCase()}`}
            onClick={() => setDropdownOpen((prev) => !prev)}
            className={`inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold min-h-[42px] min-w-[176px] whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7]/35 ${
              selectedStatuses.length > 0
                ? 'border-[#0284C7] bg-[#F0F9FF] text-[#0F2942]'
                : 'border-slate-200 bg-white text-[#334155] hover:border-slate-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Filter className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
              <span className="truncate">{statusButtonSummary}</span>
              {selectedStatuses.length > 1 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-[#0284C7] px-1.5 font-mono text-[11px] font-bold text-white tabular-nums">
                  {selectedStatuses.length}
                </span>
              )}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                dropdownOpen ? 'rotate-180 text-[#0284C7]' : ''
              }`}
            />
          </button>

          {dropdownOpen && (
            <div
              id={listboxId}
              role="listbox"
              aria-multiselectable="true"
              aria-label={statusLabel}
              className="absolute left-0 xl:left-auto xl:right-0 top-full z-40 mt-1.5 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg"
            >
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                  {statusLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearStatuses();
                  }}
                  disabled={selectedStatuses.length === 0}
                  className="text-[11px] font-semibold text-[#0284C7] hover:underline disabled:text-slate-300 disabled:no-underline"
                >
                  Todos
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto space-y-0.5">
                {statusOptions.map((opt) => {
                  const isSelected = selectedStatuses.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => onToggleStatus(opt.value)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors min-h-[38px] ${
                        isSelected
                          ? 'bg-[#F0F9FF] font-semibold text-[#0F2942]'
                          : 'text-[#334155] hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            isSelected
                              ? 'border-[#0284C7] bg-[#0284C7] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3 stroke-[2.5]" />}
                        </span>
                        {opt.dotClass && (
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full shrink-0 ${opt.dotClass}`}
                          />
                        )}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {typeof opt.count === 'number' && (
                        <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums shrink-0">
                          {opt.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Controles adicionales en línea (ej. Selector de unidad m2/ha/Tareas o mes) */}
        {inlineControls}

        {/* Acciones a la derecha (Limpiar / Exportar CSV) */}
        {(hasActiveFilters || actionsRight) && (
          <div className="flex flex-wrap items-center gap-2 xl:ml-auto shrink-0">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-slate-300 hover:text-[#0F2942] min-h-[42px] whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {clearLabel}
              </button>
            )}
            {actionsRight}
          </div>
        )}
      </div>

      {/* Fila de atajos de rango rápido + estados activos seleccionables */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#475569] mr-0.5">Atajos:</span>
          {PRESETS_RAPIDOS.map((preset) => {
            const isPresetActive = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isPresetActive}
                onClick={() => {
                  const calc = calcularRangoFechaPreset(preset.id, hoyIso);
                  onApplyPreset({
                    preset: preset.id,
                    fechaDesde: calc.fechaDesde,
                    fechaHasta: calc.fechaHasta,
                  });
                }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium min-h-[32px] whitespace-nowrap shrink-0 transition-colors ${
                  isPresetActive
                    ? 'border-[#0284C7] bg-[#0F2942] text-white'
                    : 'border-slate-200 bg-[#F8FAFC] text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {selectedOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[#475569]">Estados activos:</span>
            {selectedOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onToggleStatus(opt.value)}
                aria-label={`Quitar filtro ${opt.label}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0284C7]/35 bg-[#F0F9FF] px-2.5 py-1 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] min-h-[30px] whitespace-nowrap transition-colors"
              >
                {opt.dotClass && (
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full shrink-0 ${opt.dotClass}`}
                  />
                )}
                <span>{opt.label}</span>
                <X className="h-3 w-3 text-[#475569]" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Controles secundarios opcionales (ej. categoría o botones de acción) */}
      {secondaryRow}

      {/* Alerta de rango inválido */}
      {rangeError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2]/70 px-3 py-2 text-xs font-medium text-[#93000A]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{rangeError}</span>
        </div>
      )}

      {/* Línea de resumen y feedback */}
      {summaryContent && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-[#475569]">
          {summaryContent}
        </div>
      )}
    </div>
  );
}
