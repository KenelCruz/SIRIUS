import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  FileSignature,
  Gavel,
  RotateCcw,
  Truck,
} from 'lucide-react';
import {
  resumenConteoVencimientos,
  type CategoriaNotificacionVencimiento,
  type NotificacionVencimientoItem,
  type PreferenciasVencimientos,
} from '../domain';
import { formatRD } from '../utils/geodesy';

interface VencimientosProactivosPanelProps {
  itemsActivos: NotificacionVencimientoItem[];
  itemsPospuestos: NotificacionVencimientoItem[];
  vistasClaves: Set<string>;
  pospuestasHasta: Record<string, string>;
  ventanaDiasUsada: number;
  ventanaConfigDefault: number;
  preferencias: PreferenciasVencimientos;
  permisoBrowser: 'granted' | 'denied' | 'default' | 'unsupported';
  moneda?: string;
  onAbrirItem: (item: NotificacionVencimientoItem) => void;
  onPosponer: (claveDedupe: string, dias: number) => void;
  onReactivar: (claveDedupe: string) => void;
  onMarcarVista: (claveDedupe: string) => void;
  onCambiarPreferencias: (next: PreferenciasVencimientos) => void;
  onSolicitarPermisoBrowser: () => void;
  onProbarAlerta?: () => void;
}

type FiltroVista = 'todos' | 'licitaciones' | 'contratos' | 'pospuestos';

const ETIQUETA_CATEGORIA: Record<CategoriaNotificacionVencimiento, string> = {
  licitacion: 'Licitación',
  contrato_formalizacion: 'Contrato marco',
  contrato_renta: 'Renta',
};

const ICONO_CATEGORIA: Record<
  CategoriaNotificacionVencimiento,
  React.FC<{ className?: string }>
> = {
  licitacion: Gavel,
  contrato_formalizacion: FileSignature,
  contrato_renta: Truck,
};

export const VencimientosProactivosPanel: React.FC<VencimientosProactivosPanelProps> = ({
  itemsActivos,
  itemsPospuestos,
  vistasClaves,
  pospuestasHasta,
  ventanaDiasUsada,
  ventanaConfigDefault,
  preferencias,
  permisoBrowser,
  moneda = 'RD$',
  onAbrirItem,
  onPosponer,
  onReactivar,
  onMarcarVista,
  onCambiarPreferencias,
  onSolicitarPermisoBrowser,
  onProbarAlerta,
}) => {
  const [expandido, setExpandido] = useState(false);
  const [filtro, setFiltro] = useState<FiltroVista>('todos');

  const conteos = useMemo(
    () => resumenConteoVencimientos(itemsActivos),
    [itemsActivos]
  );

  const destacado = itemsActivos[0] ?? null;

  const itemsVisibles = useMemo(() => {
    if (filtro === 'pospuestos') return itemsPospuestos;
    if (filtro === 'licitaciones') {
      return itemsActivos.filter((i) => i.categoria === 'licitacion');
    }
    if (filtro === 'contratos') {
      return itemsActivos.filter((i) => i.categoria !== 'licitacion');
    }
    return itemsActivos;
  }, [filtro, itemsActivos, itemsPospuestos]);

  const resumenTexto = useMemo(() => {
    if (conteos.total === 0) {
      return itemsPospuestos.length > 0
        ? `Sin alertas activas · ${itemsPospuestos.length} pospuesta(s)`
        : `Sin vencimientos en los próximos ${ventanaDiasUsada} días`;
    }
    const partes: string[] = [];
    if (conteos.vencidos > 0) partes.push(`${conteos.vencidos} venc.`);
    if (conteos.criticos > 0) partes.push(`${conteos.criticos} crít.`);
    if (conteos.proximos > 0) partes.push(`${conteos.proximos} próx.`);
    return partes.join(' · ');
  }, [conteos, itemsPospuestos.length, ventanaDiasUsada]);

  const tonoIcono =
    conteos.vencidos > 0
      ? 'bg-rose-50 text-[#DC2626]'
      : conteos.criticos > 0
      ? 'bg-amber-50 text-[#B45309]'
      : conteos.proximos > 0
      ? 'bg-sky-50 text-[#0284C7]'
      : 'bg-emerald-50 text-[#15803D]';

  const bordePanel =
    conteos.vencidos > 0
      ? 'border-rose-200'
      : conteos.criticos > 0
      ? 'border-amber-200'
      : 'border-[#0F2942]/[0.08]';

  return (
    <section
      aria-label="Notificaciones proactivas de licitaciones y contratos por vencer"
      className={`rounded-[18px] border bg-white transition-colors ${bordePanel}`}
    >
      {/* Fila compacta única por defecto */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setExpandido((prev) => !prev)}
          aria-expanded={expandido}
          className="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] ${tonoIcono}`}
          >
            {conteos.vencidos > 0 || conteos.criticos > 0 ? (
              <CalendarClock className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-semibold text-[#0F2942] whitespace-nowrap">
                Vencimientos próximos
              </h2>
              <span
                className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                  conteos.vencidos > 0
                    ? 'text-[#DC2626]'
                    : conteos.criticos > 0
                    ? 'text-[#B45309]'
                    : 'text-[#0284C7]'
                }`}
              >
                · {resumenTexto}
              </span>
            </div>

            {destacado ? (
              <p className="text-xs text-[#475569] truncate">
                <span className="font-semibold text-[#0F2942]">
                  {destacado.etiquetaPlazo}:
                </span>{' '}
                {destacado.titulo}{' '}
                <span className="hidden sm:inline font-mono text-[11px] text-[#64748B]">
                  ({destacado.referenciaCodigo})
                </span>
              </p>
            ) : (
              <p className="text-xs text-[#475569] truncate">
                Monitoreo activo de licitaciones, contratos marco y rentas
              </p>
            )}
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {destacado && (
            <button
              type="button"
              onClick={() => onAbrirItem(destacado)}
              className="hidden md:inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] min-h-[34px] whitespace-nowrap transition-colors"
            >
              <span>{destacado.accionEtiqueta}</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#0284C7]" />
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onCambiarPreferencias({
                ...preferencias,
                toastAutomaticoActivo: !preferencias.toastAutomaticoActivo,
              })
            }
            aria-label={
              preferencias.toastAutomaticoActivo
                ? 'Silenciar aviso automático al abrir el tablero'
                : 'Activar aviso automático al abrir el tablero'
            }
            title={
              preferencias.toastAutomaticoActivo
                ? 'Aviso proactivo automático activo'
                : 'Aviso proactivo automático desactivado'
            }
            className={`inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border transition-colors ${
              preferencias.toastAutomaticoActivo
                ? 'border-sky-200 bg-sky-50 text-[#0284C7]'
                : 'border-[#0F2942]/[0.1] bg-[#FAFAFC] text-[#475569] hover:text-[#0F2942]'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setExpandido((prev) => !prev)}
            aria-expanded={expandido}
            className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] min-h-[34px] whitespace-nowrap transition-colors"
          >
            <span>{expandido ? 'Ocultar' : 'Ver'}</span>
            {expandido ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#475569]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#475569]" />
            )}
          </button>
        </div>
      </div>

      {/* Panel expandible */}
      {expandido && (
        <div className="border-t border-[#0F2942]/[0.06] px-4 py-3 space-y-3">
          {/* Controles de filtro y ventana de anticipación */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#0F2942]/[0.08] bg-[#F5F5F7] p-0.5">
              {(
                [
                  { id: 'todos', label: `Todos (${conteos.total})` },
                  { id: 'licitaciones', label: `Licitaciones (${conteos.licitaciones})` },
                  { id: 'contratos', label: `Contratos (${conteos.contratos})` },
                  ...(itemsPospuestos.length > 0
                    ? [{ id: 'pospuestos', label: `Pospuestos (${itemsPospuestos.length})` }]
                    : []),
                ] as Array<{ id: FiltroVista; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiltro(tab.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    filtro === tab.id
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#475569] font-medium">Ventana:</span>
              {([null, 7, 15, 30] as Array<number | null>).map((dias) => {
                const activo = preferencias.ventanaDiasOverride === dias;
                const etiqueta = dias === null ? `Config (${ventanaConfigDefault}d)` : `${dias}d`;
                return (
                  <button
                    key={String(dias)}
                    type="button"
                    onClick={() =>
                      onCambiarPreferencias({
                        ...preferencias,
                        ventanaDiasOverride: dias,
                      })
                    }
                    className={`rounded-full border px-2.5 py-0.5 font-mono font-semibold transition-colors whitespace-nowrap ${
                      activo
                        ? 'border-[#0284C7] bg-sky-50 text-[#0284C7]'
                        : 'border-[#0F2942]/[0.08] bg-white text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    {etiqueta}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista de vencimientos */}
          {itemsVisibles.length === 0 ? (
            <div className="rounded-[14px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] px-4 py-6 text-center text-xs text-[#475569]">
              No hay {filtro === 'pospuestos' ? 'notificaciones pospuestas' : 'vencimientos'} para
              este filtro en los próximos <span className="font-mono font-semibold">{ventanaDiasUsada}</span> días.
            </div>
          ) : (
            <div className="divide-y divide-[#0F2942]/[0.06] rounded-[14px] border border-[#0F2942]/[0.08] overflow-hidden">
              {itemsVisibles.map((item) => {
                const IconoCat = ICONO_CATEGORIA[item.categoria];
                const visto = vistasClaves.has(item.claveDedupe);
                const pospuestaHasta = pospuestasHasta[item.claveDedupe];
                const enPospuestos = filtro === 'pospuestos';

                const badgePlazoClass =
                  item.urgencia === 'vencido'
                    ? 'bg-rose-50 text-[#DC2626] border-rose-200'
                    : item.urgencia === 'critico'
                    ? 'bg-amber-50 text-[#B45309] border-amber-200'
                    : 'bg-sky-50 text-[#0284C7] border-sky-200';

                const iconWrapClass =
                  item.urgencia === 'vencido'
                    ? 'bg-rose-50 text-[#DC2626]'
                    : item.urgencia === 'critico'
                    ? 'bg-amber-50 text-[#B45309]'
                    : 'bg-sky-50 text-[#0284C7]';

                return (
                  <div
                    key={item.claveDedupe}
                    className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white px-3.5 py-3 text-xs transition-colors ${
                      visto && !enPospuestos ? 'opacity-80' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${iconWrapClass}`}
                      >
                        {item.urgencia === 'vencido' ? (
                          <AlertTriangle className="h-4 w-4" />
                        ) : (
                          <IconoCat className="h-4 w-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums whitespace-nowrap ${badgePlazoClass}`}
                          >
                            {item.etiquetaPlazo}
                          </span>
                          <span className="text-[11px] font-semibold text-[#475569]">
                            {ETIQUETA_CATEGORIA[item.categoria]}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono text-[11px] text-[#475569] truncate">
                            {item.referenciaCodigo}
                          </span>
                          {!visto && !enPospuestos && (
                            <span className="text-[10px] font-bold uppercase tracking-wide text-[#0284C7]">
                              Nuevo
                            </span>
                          )}
                        </div>

                        <div className="font-semibold text-[#0F2942] leading-snug">
                          {item.titulo}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#475569]">
                          <span>{item.entidadNombre}</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{item.subtitulo}</span>
                          {typeof item.valorRD === 'number' && item.valorRD > 0 && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span className="font-mono font-semibold text-[#0F2942] tabular-nums">
                                {formatRD(item.valorRD, moneda)}
                              </span>
                            </>
                          )}
                        </div>

                        {enPospuestos && pospuestaHasta && (
                          <div className="text-[11px] font-medium text-[#0284C7]">
                            Recordar nuevamente el <span className="font-mono">{pospuestaHasta}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-10 lg:pl-0">
                      {enPospuestos ? (
                        <button
                          type="button"
                          onClick={() => onReactivar(item.claveDedupe)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-[#F5F5F7] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3 w-3 text-[#0284C7]" />
                          <span>Reactivar</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onPosponer(item.claveDedupe, 1)}
                            title="Posponer 1 día"
                            className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569] hover:text-[#0F2942] hover:bg-[#F5F5F7] whitespace-nowrap"
                          >
                            <AlarmClock className="h-3 w-3" />
                            <span>+1d</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onPosponer(item.claveDedupe, 3)}
                            title="Posponer 3 días"
                            className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569] hover:text-[#0F2942] hover:bg-[#F5F5F7] whitespace-nowrap"
                          >
                            <span>+3d</span>
                          </button>
                          {!visto && (
                            <button
                              type="button"
                              onClick={() => onMarcarVista(item.claveDedupe)}
                              title="Marcar como vista"
                              className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569] hover:text-[#15803D] whitespace-nowrap"
                            >
                              <Check className="h-3 w-3" />
                              <span className="hidden sm:inline">Vista</span>
                            </button>
                          )}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => onAbrirItem(item)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#0F2942] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0284C7] whitespace-nowrap transition-colors"
                      >
                        <span>{item.accionEtiqueta}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Barra compacta de configuración proactiva */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#475569]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onCambiarPreferencias({
                    ...preferencias,
                    toastAutomaticoActivo: !preferencias.toastAutomaticoActivo,
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                  preferencias.toastAutomaticoActivo
                    ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                    : 'border-[#0F2942]/[0.1] bg-[#FAFAFC] text-[#475569]'
                }`}
              >
                <Bell className="h-3 w-3" />
                <span>
                  Aviso al abrir: {preferencias.toastAutomaticoActivo ? 'Activo' : 'Inactivo'}
                </span>
              </button>

              {permisoBrowser !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => {
                    if (permisoBrowser === 'granted') {
                      onCambiarPreferencias({
                        ...preferencias,
                        notificacionBrowserActiva: !preferencias.notificacionBrowserActiva,
                      });
                    } else {
                      onSolicitarPermisoBrowser();
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                    permisoBrowser === 'granted' && preferencias.notificacionBrowserActiva
                      ? 'border-sky-200 bg-sky-50 text-[#0284C7]'
                      : 'border-[#0F2942]/[0.1] bg-[#FAFAFC] text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  <BellRing className="h-3 w-3" />
                  <span>
                    {permisoBrowser === 'granted'
                      ? preferencias.notificacionBrowserActiva
                        ? 'Alertas navegador: Activas'
                        : 'Alertas navegador: Pausadas'
                      : permisoBrowser === 'denied'
                      ? 'Navegador bloqueó alertas'
                      : 'Activar alertas navegador'}
                  </span>
                </button>
              )}
            </div>

            {onProbarAlerta && itemsActivos.length > 0 && (
              <button
                type="button"
                onClick={onProbarAlerta}
                className="font-semibold text-[#0284C7] hover:text-[#0F2942] whitespace-nowrap"
              >
                Probar aviso proactivo
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
