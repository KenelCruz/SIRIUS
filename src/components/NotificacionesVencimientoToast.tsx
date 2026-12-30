import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  X,
} from 'lucide-react';
import type { NotificacionVencimientoItem } from '../domain';

interface NotificacionesVencimientoToastProps {
  items: NotificacionVencimientoItem[];
  onAbrirItem: (item: NotificacionVencimientoItem) => void;
  onPosponer1Dia: (claveDedupe: string) => void;
  onEntendido: (claveDedupe: string) => void;
  onCerrar: () => void;
}

export const NotificacionesVencimientoToast: React.FC<NotificacionesVencimientoToastProps> = ({
  items,
  onAbrirItem,
  onPosponer1Dia,
  onEntendido,
  onCerrar,
}) => {
  const [pausado, setPausado] = useState(false);

  const principal = items[0] ?? null;
  const extras = Math.max(0, items.length - 1);

  useEffect(() => {
    if (!principal || pausado) return;
    const timer = window.setTimeout(() => {
      onCerrar();
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [principal, pausado, onCerrar]);

  if (!principal) return null;

  const esVencido = principal.urgencia === 'vencido';

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label="Aviso proactivo de vencimiento"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      className="fixed bottom-36 lg:bottom-[84px] right-3 left-3 sm:left-auto sm:right-5 z-40 sm:w-[392px] max-w-md ml-auto pointer-events-none"
    >
      <div
        role="status"
        className={`sirius-toast-pop pointer-events-auto rounded-[18px] border bg-white shadow-xl overflow-hidden ${
          esVencido ? 'border-rose-200' : 'border-amber-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2 bg-[#0F2942] px-3.5 py-2 text-white">
          <div className="flex items-center gap-2 min-w-0 text-[11px] font-semibold">
            {esVencido ? (
              <AlertTriangle className="h-3.5 w-3.5 text-rose-300 shrink-0" />
            ) : (
              <CalendarClock className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" />
            )}
            <span className="truncate tracking-wide uppercase">
              Vencimiento {esVencido ? 'crítico' : 'próximo'}
            </span>
            {extras > 0 && (
              <span className="font-mono text-[10px] font-bold text-sky-200 whitespace-nowrap">
                · +{extras} más
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar aviso de vencimiento"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`rounded-full border px-2 py-0.5 font-mono font-bold tabular-nums ${
                  esVencido
                    ? 'border-rose-200 bg-rose-50 text-[#DC2626]'
                    : 'border-amber-200 bg-amber-50 text-[#B45309]'
                }`}
              >
                {principal.etiquetaPlazo}
              </span>
              <span className="font-mono text-[#475569] truncate">
                {principal.referenciaCodigo}
              </span>
            </div>
            <p className="text-xs font-semibold text-[#0F2942] leading-snug">
              {principal.titulo}
            </p>
            <p className="text-[11px] text-[#475569] leading-snug">
              {principal.entidadNombre} · {principal.subtitulo}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#0F2942]/[0.06]">
            <button
              type="button"
              onClick={() => onAbrirItem(principal)}
              className="inline-flex items-center gap-1 rounded-full bg-[#0F2942] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
            >
              <span>{principal.accionEtiqueta}</span>
              <ArrowRight className="h-3 w-3" />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onPosponer1Dia(principal.claveDedupe)}
                className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-2.5 py-1.5 text-[11px] font-medium text-[#475569] hover:text-[#0F2942] whitespace-nowrap"
              >
                <AlarmClock className="h-3 w-3" />
                <span>Posponer 1d</span>
              </button>
              <button
                type="button"
                onClick={() => onEntendido(principal.claveDedupe)}
                className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-2.5 py-1.5 text-[11px] font-medium text-[#475569] hover:text-[#15803D] whitespace-nowrap"
              >
                <Check className="h-3 w-3" />
                <span>Entendido</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
