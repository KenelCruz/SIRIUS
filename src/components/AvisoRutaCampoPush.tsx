import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  MapPin,
  Play,
  Radio,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  eventoCampoLeidoPor,
  formatearEtiquetaGeocercaPush,
  obtenerEventosCampoNoLeidos,
  type EventoCampoPush,
  type PreferenciasPushCampo,
  type TipoEventoCampoPush,
} from '../domain';

interface AlertaPushCampoOverlayProps {
  eventosActivos: EventoCampoPush[];
  usuarioId: string;
  onDismiss: (eventoId: string) => void;
  onAbrirRuta: (evento: EventoCampoPush) => void;
}

function extraerHoraAst(fechaAst: string, timestampIso: string): string {
  const match = fechaAst.match(/(\d{2}:\d{2})(?::\d{2})?/);
  if (match) return `${match[1]} AST`;
  const parsed = new Date(timestampIso);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleTimeString('es-DO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return '';
}

export const AlertaPushCampoOverlay: React.FC<AlertaPushCampoOverlayProps> = ({
  eventosActivos,
  usuarioId,
  onDismiss,
  onAbrirRuta,
}) => {
  const visibles = useMemo(() => eventosActivos.slice(0, 3), [eventosActivos]);
  if (visibles.length === 0) return null;

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label="Alertas push simuladas de rutas en campo"
      className="fixed top-[68px] sm:top-[76px] right-3 left-3 sm:left-auto sm:right-5 z-50 sm:w-[376px] max-w-sm ml-auto flex flex-col gap-2.5 pointer-events-none"
    >
      {visibles.map((ev) => {
        const esInicio = ev.tipo === 'inicio_campo';
        const geoTexto = formatearEtiquetaGeocercaPush(
          ev.estadoGeocerca,
          ev.distanciaParcelaM
        );
        const hora = extraerHoraAst(ev.fechaAst, ev.timestampIso);
        const noLeido = !eventoCampoLeidoPor(ev, usuarioId);

        return (
          <div
            key={ev.id}
            role="status"
            className="sirius-toast-pop pointer-events-auto rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden"
          >
            {/* Cabecera estilo notificación push */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-[#0F2942] px-3.5 py-2 text-white">
              <div className="flex items-center gap-2 min-w-0 text-[11px] font-semibold">
                <BellRing className="sirius-icon-follow h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
                <span className="truncate tracking-wide uppercase">
                  SIRIUS · Push de Campo
                </span>
                {ev.simulado && (
                  <span className="text-[10px] font-medium text-sky-200 whitespace-nowrap">
                    · Simulada
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {hora && (
                  <span className="font-mono text-[10px] text-slate-300 tabular-nums whitespace-nowrap">
                    {hora}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onDismiss(ev.id)}
                  aria-label="Cerrar alerta push"
                  className="inline-flex items-center justify-center rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white min-h-[28px] min-w-[28px]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Cuerpo */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    esInicio
                      ? 'bg-sky-50 text-[#0284C7]'
                      : 'bg-emerald-50 text-[#15803D]'
                  }`}
                >
                  {esInicio ? (
                    <Play className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`font-bold uppercase tracking-wide ${
                        esInicio ? 'text-[#0284C7]' : 'text-[#15803D]'
                      }`}
                    >
                      {esInicio ? 'Ruta iniciada' : 'Ruta finalizada'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-mono font-bold text-[#0F2942]">
                      {ev.codigoParcela}
                    </span>
                    {noLeido && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-semibold text-[#0284C7]">Nueva</span>
                      </>
                    )}
                  </div>

                  <p className="text-xs font-bold text-[#0F2942] leading-snug">
                    {ev.servicioNombre} — {ev.rutaNombre}
                  </p>

                  <p className="text-[11px] text-[#475569] leading-relaxed">
                    Técnico: <span className="font-semibold text-[#0F2942]">{ev.tecnicoNombre}</span>
                    {geoTexto ? ` · ${geoTexto}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onAbrirRuta(ev)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-2 text-[11px] font-semibold text-white hover:bg-[#0284C7] transition-colors min-h-[38px] whitespace-nowrap"
                >
                  <span>Ver ruta</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss(ev.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-[#475569] hover:bg-slate-50 hover:text-[#0F2942] min-h-[38px] whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Entendido</span>
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface AvisoVisualCampoBannerProps {
  eventos: EventoCampoPush[];
  usuarioId: string;
  enCampoCount: number;
  procesandoRecienteCount?: number;
  preferencias: PreferenciasPushCampo;
  permisoBrowser: 'granted' | 'denied' | 'default' | 'unsupported';
  onCambiarPreferencias: (prefs: PreferenciasPushCampo) => void;
  onSolicitarPermisoBrowser: () => void;
  onSimularPush: (tipo: TipoEventoCampoPush) => void;
  onMarcarLeido: (eventoId: string) => void;
  onMarcarTodosLeidos: () => void;
  onAbrirRuta: (evento: EventoCampoPush) => void;
}

export const AvisoVisualCampoBanner: React.FC<AvisoVisualCampoBannerProps> = ({
  eventos,
  usuarioId,
  enCampoCount,
  procesandoRecienteCount = 0,
  preferencias,
  permisoBrowser,
  onCambiarPreferencias,
  onSolicitarPermisoBrowser,
  onSimularPush,
  onMarcarLeido,
  onMarcarTodosLeidos,
  onAbrirRuta,
}) => {
  const [expandido, setExpandido] = useState(false);
  const [mostrarHistorial, setMostrarHistorial] = useState(false);

  const noLeidos = useMemo(
    () => obtenerEventosCampoNoLeidos(eventos, usuarioId),
    [eventos, usuarioId]
  );

  const ultimoEvento = eventos[0] ?? null;
  const hayActividadReciente = enCampoCount > 0 || noLeidos.length > 0;
  const eventosLista = useMemo(
    () => (mostrarHistorial ? eventos.slice(0, 8) : eventos.slice(0, 4)),
    [eventos, mostrarHistorial]
  );

  const ultimoEsInicio = ultimoEvento?.tipo === 'inicio_campo';

  return (
    <section
      aria-label="Aviso visual de rutas de levantamiento en campo"
      className={`rounded-[18px] border transition-colors ${
        noLeidos.length > 0
          ? ultimoEsInicio
            ? 'border-sky-200 bg-white'
            : 'border-emerald-200 bg-white'
          : 'border-[#0F2942]/[0.08] bg-white'
      }`}
    >
      {/* Barra resumen compacta (1 sola fila por defecto) */}
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setExpandido((prev) => !prev)}
          aria-expanded={expandido}
          className="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] ${
              noLeidos.length > 0
                ? ultimoEsInicio
                  ? 'bg-sky-50 text-[#0284C7]'
                  : 'bg-emerald-50 text-[#15803D]'
                : enCampoCount > 0
                ? 'bg-sky-50 text-[#0284C7]'
                : 'bg-[#F5F5F7] text-[#0F2942]'
            }`}
          >
            {noLeidos.length > 0 ? (
              <BellRing className="h-4 w-4" />
            ) : enCampoCount > 0 ? (
              <Radio className="h-4 w-4" />
            ) : (
              <Compass className="h-4 w-4" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-sm font-semibold text-[#0F2942] truncate">
                Monitor de campo
              </h3>
              {noLeidos.length > 0 && (
                <span className="font-mono text-[11px] font-semibold text-[#0284C7] tabular-nums whitespace-nowrap">
                  · {noLeidos.length} nuevo{noLeidos.length === 1 ? '' : 's'}
                </span>
              )}
            </div>

            <p className="text-xs text-[#475569] truncate">
              <span className="font-semibold text-[#0F2942] tabular-nums">
                {enCampoCount} en campo
              </span>
              {procesandoRecienteCount > 0 && (
                <>
                  {' '}
                  ·{' '}
                  <span className="font-semibold text-[#15803D] tabular-nums">
                    {procesandoRecienteCount} procesando
                  </span>
                </>
              )}
              {hayActividadReciente && ultimoEvento
                ? ` · Último: ${ultimoEvento.codigoParcela} (${ultimoEvento.tecnicoNombre})`
                : ' · Sin avisos pendientes'}
            </p>
          </div>
        </button>

        {/* Controles mínimos visibles en la barra */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onCambiarPreferencias({
                ...preferencias,
                sonidoActivo: !preferencias.sonidoActivo,
              })
            }
            aria-pressed={preferencias.sonidoActivo}
            aria-label={
              preferencias.sonidoActivo
                ? 'Silenciar tono de alerta push'
                : 'Activar tono de alerta push'
            }
            title={
              preferencias.sonidoActivo
                ? 'Silenciar alertas'
                : 'Activar sonido'
            }
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors shrink-0 ${
              preferencias.sonidoActivo
                ? 'border-[#0F2942]/[0.1] bg-[#FAFAFC] text-[#0284C7] hover:bg-[#F5F5F7]'
                : 'border-[#0F2942]/[0.08] bg-[#F5F5F7] text-[#64748B] hover:text-[#0F2942]'
            }`}
          >
            {preferencias.sonidoActivo ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setExpandido((prev) => !prev)}
            aria-expanded={expandido}
            className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] min-h-[36px] whitespace-nowrap shrink-0 transition-colors"
          >
            <span>{expandido ? 'Ocultar' : 'Detalles'}</span>
            {expandido ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#475569]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#475569]" />
            )}
          </button>
        </div>
      </div>

      {/* Panel desplegable con preferencias, simulación e historial */}
      {expandido && (
        <div className="border-t border-[#0F2942]/[0.06] px-4 py-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {permisoBrowser !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => {
                    if (permisoBrowser !== 'granted') {
                      onSolicitarPermisoBrowser();
                    } else {
                      onCambiarPreferencias({
                        ...preferencias,
                        notificacionBrowserActiva: !preferencias.notificacionBrowserActiva,
                      });
                    }
                  }}
                  aria-pressed={
                    permisoBrowser === 'granted' && preferencias.notificacionBrowserActiva
                  }
                  title={
                    permisoBrowser === 'denied'
                      ? 'Notificaciones del navegador bloqueadas en permisos del sitio'
                      : 'Activar notificaciones push del navegador'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold min-h-[34px] whitespace-nowrap transition-colors ${
                    permisoBrowser === 'granted' && preferencias.notificacionBrowserActiva
                      ? 'border-[#0284C7]/35 bg-sky-50 text-[#0369A1]'
                      : 'border-[#0F2942]/[0.1] bg-[#FAFAFC] text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>
                    {permisoBrowser === 'granted' && preferencias.notificacionBrowserActiva
                      ? 'Push web activo'
                      : 'Activar push web'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onSimularPush('inicio_campo')}
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50/70 px-3 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-sky-100 min-h-[34px] whitespace-nowrap transition-colors"
              >
                <Play className="h-3 w-3" />
                <span>Simular inicio</span>
              </button>

              <button
                type="button"
                onClick={() => onSimularPush('cierre_campo')}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-emerald-100 min-h-[34px] whitespace-nowrap transition-colors"
              >
                <CheckCircle2 className="h-3 w-3" />
                <span>Simular fin</span>
              </button>
            </div>

            {noLeidos.length > 0 && (
              <button
                type="button"
                onClick={onMarcarTodosLeidos}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:text-[#0F2942] min-h-[34px] whitespace-nowrap"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Marcar vistos</span>
              </button>
            )}
          </div>

          {eventosLista.length === 0 ? (
            <p className="text-xs text-[#475569] py-2">
              Aún no hay eventos registrados. Se mostrarán aquí cuando un técnico inicie o cierre ruta.
            </p>
          ) : (
            <div className="rounded-[14px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] overflow-hidden divide-y divide-[#0F2942]/[0.06]">
              {eventosLista.map((ev) => {
                const esInicio = ev.tipo === 'inicio_campo';
                const leido = eventoCampoLeidoPor(ev, usuarioId);
                const geoTexto = formatearEtiquetaGeocercaPush(
                  ev.estadoGeocerca,
                  ev.distanciaParcelaM
                );
                const hora = extraerHoraAst(ev.fechaAst, ev.timestampIso);

                return (
                  <div
                    key={ev.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 text-xs ${
                      leido ? 'bg-white' : 'bg-[#FAFAFC]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          esInicio
                            ? 'bg-sky-50 text-[#0284C7]'
                            : 'bg-emerald-50 text-[#15803D]'
                        }`}
                      >
                        {esInicio ? (
                          <Play className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                          <span
                            className={`font-semibold ${
                              esInicio ? 'text-[#0284C7]' : 'text-[#15803D]'
                            }`}
                          >
                            {esInicio ? 'Inicio en campo' : 'Finalizado'}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono font-semibold text-[#0F2942]">
                            {ev.codigoParcela}
                          </span>
                          {!leido && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-semibold text-[#0284C7]">Nuevo</span>
                            </>
                          )}
                          {ev.simulado && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-[#64748B]">Simulada</span>
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#475569]">
                          <span className="font-medium text-[#0F2942]">{ev.tecnicoNombre}</span>
                          {geoTexto && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-[#0284C7]" />
                              {geoTexto}
                            </span>
                          )}
                          {hora && (
                            <span className="font-mono text-[#64748B] tabular-nums">
                              {ev.fechaIso} {hora}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pl-9 sm:pl-0">
                      {!leido && (
                        <button
                          type="button"
                          onClick={() => onMarcarLeido(ev.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#475569] hover:text-[#0F2942] min-h-[30px] whitespace-nowrap"
                        >
                          <Check className="h-3 w-3" />
                          <span>Visto</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onAbrirRuta(ev)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-white px-3 py-1 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] min-h-[30px] whitespace-nowrap"
                      >
                        <span>Ver ruta</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {eventos.length > 4 && (
            <button
              type="button"
              onClick={() => setMostrarHistorial((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:text-[#0F2942]"
            >
              {mostrarHistorial ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Ver menos</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Ver más eventos ({eventos.length})</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </section>
  );
};
