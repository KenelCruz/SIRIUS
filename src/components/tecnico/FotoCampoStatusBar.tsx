import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  MAX_REINTENTOS_SUBIDA_FOTO,
  etiquetaFuenteGpsFoto,
  formatearBytesLegibles,
  formatearCoordenadasFoto,
} from '../../domain';
import type {
  FotoCampoColaRegistro,
  ResumenAlmacenamientoFotos,
} from '../../types/domain';

interface FotoCampoStatusBarProps {
  registros: FotoCampoColaRegistro[];
  resumen: ResumenAlmacenamientoFotos;
  isOnline: boolean;
  isUploading: boolean;
  ultimoEvento?: string;
  onReintentarTodo: () => void | Promise<void>;
  onReintentarUna: (id: string) => void | Promise<void>;
  onLiberarSubidas: () => void | Promise<void>;
}

export const FotoCampoStatusBar: React.FC<FotoCampoStatusBarProps> = ({
  registros,
  resumen,
  isOnline,
  isUploading,
  ultimoEvento,
  onReintentarTodo,
  onReintentarUna,
  onLiberarSubidas,
}) => {
  const [expandida, setExpandida] = useState(false);

  const enCola = resumen.pendientes + resumen.subiendo + resumen.conError;
  const hayError = resumen.conError > 0;
  const esCritico = resumen.superaLimite || resumen.porcentajeUso >= 95;
  const esAdvertencia = !esCritico && (resumen.enAdvertencia || hayError || (!isOnline && enCola > 0));

  const borderBgClass = esCritico
    ? 'border-rose-300 bg-rose-50/90 text-rose-950'
    : esAdvertencia
    ? 'border-amber-300 bg-amber-50/90 text-amber-950'
    : isUploading || enCola > 0
    ? 'border-sky-200 bg-sky-50/90 text-[#0F2942]'
    : 'border-slate-200/90 bg-white text-[#0F2942]';

  const barColorClass = esCritico
    ? 'bg-[#DC2626]'
    : resumen.enAdvertencia
    ? 'bg-[#D97706]'
    : 'bg-[#0284C7]';

  const estadoTexto = (() => {
    if (isUploading || resumen.subiendo > 0) {
      return `Subiendo fotos en segundo plano (${resumen.subiendo + resumen.pendientes} pendiente(s))...`;
    }
    if (!isOnline && enCola > 0) {
      return `Sin señal · ${enCola} foto(s) guardada(s) localmente para subir al reconectar`;
    }
    if (hayError) {
      return `${resumen.conError} foto(s) con error de subida · Reintento automático activo`;
    }
    if (resumen.pendientes > 0) {
      return `${resumen.pendientes} foto(s) en cola de subida automática`;
    }
    if (resumen.subidas > 0) {
      return `${resumen.subidas} foto(s) respaldada(s) en servidor`;
    }
    return 'Respaldo de fotos en segundo plano activo';
  })();

  const IconoEstado = !isOnline && enCola > 0
    ? WifiOff
    : hayError || esCritico
    ? AlertTriangle
    : isUploading || enCola > 0
    ? CloudUpload
    : CheckCircle2;

  const iconoColor = !isOnline && enCola > 0
    ? 'text-[#B45309]'
    : hayError || esCritico
    ? 'text-[#DC2626]'
    : isUploading || enCola > 0
    ? 'text-[#0284C7]'
    : 'text-[#15803D]';

  return (
    <section
      aria-label="Estado de respaldo y almacenamiento de fotos de campo"
      className={`rounded-2xl border px-3.5 py-3 sm:px-4 shadow-sm transition-colors ${borderBgClass}`}
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Resumen de cola en segundo plano */}
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <IconoEstado
            className={`h-4 w-4 shrink-0 mt-0.5 sm:mt-0 ${iconoColor} ${
              isUploading ? 'animate-pulse' : ''
            }`}
          />
          <div className="min-w-0">
            <div className="text-xs font-bold leading-snug">{estadoTexto}</div>
            {ultimoEvento && (
              <div className="text-[11px] opacity-80 truncate">{ultimoEvento}</div>
            )}
          </div>
        </div>

        {/* Medidor de almacenamiento local por dispositivo + acciones */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/85 px-2.5 py-1.5 min-w-[190px]">
            <HardDrive className="h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#0F2942] tabular-nums">
                <span>
                  {formatearBytesLegibles(resumen.bytesUsados)} /{' '}
                  {formatearBytesLegibles(resumen.limiteBytes)}
                </span>
                <span className="font-semibold">{resumen.porcentajeUso}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full transition-all duration-300 ${barColorClass}`}
                  style={{ width: `${Math.min(100, Math.max(0, resumen.porcentajeUso))}%` }}
                />
              </div>
            </div>
          </div>

          {isOnline && (resumen.pendientes > 0 || resumen.conError > 0) && (
            <button
              type="button"
              onClick={() => void onReintentarTodo()}
              disabled={isUploading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50 min-h-[38px] whitespace-nowrap transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isUploading ? 'animate-spin' : ''}`} />
              Reintentar ({resumen.pendientes + resumen.conError})
            </button>
          )}

          {resumen.subidas > 0 && (
            <button
              type="button"
              onClick={() => void onLiberarSubidas()}
              title="Elimina del almacenamiento local del dispositivo solo las copias ya subidas al servidor"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[38px] whitespace-nowrap transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5 text-[#475569]" />
              Liberar subidas ({resumen.subidas})
            </button>
          )}

          {resumen.totalFotos > 0 && (
            <button
              type="button"
              onClick={() => setExpandida((prev) => !prev)}
              aria-expanded={expandida}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[38px] whitespace-nowrap transition-colors"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#0284C7]" />
              <span>Cola ({resumen.totalFotos})</span>
              {expandida ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {(resumen.enAdvertencia || resumen.superaLimite) && (
        <div className="mt-2 rounded-xl border border-amber-300/80 bg-white/80 px-3 py-2 text-[11px] font-medium text-amber-950">
          {resumen.superaLimite
            ? `Espacio local lleno (${formatearBytesLegibles(resumen.limiteBytes)}). Libera fotos ya subidas o espera a que termine la cola pendiente.`
            : `Espacio local al ${resumen.porcentajeUso}% (${formatearBytesLegibles(resumen.bytesUsados)} de ${formatearBytesLegibles(resumen.limiteBytes)}). Al alcanzar el límite se depuran automáticamente solo copias ya respaldadas.`}
        </div>
      )}

      {expandida && registros.length > 0 && (
        <div className="mt-3 border-t border-slate-200/80 pt-3 space-y-2 max-h-64 overflow-y-auto pr-1">
          {registros.map((reg) => {
            const etiquetaEstado =
              reg.estadoSubida === 'subida'
                ? 'Subida'
                : reg.estadoSubida === 'subiendo'
                ? 'Subiendo...'
                : reg.estadoSubida === 'error'
                ? `Error (${reg.intentos}/${MAX_REINTENTOS_SUBIDA_FOTO})`
                : 'En cola';

            const colorEstado =
              reg.estadoSubida === 'subida'
                ? 'text-[#15803D]'
                : reg.estadoSubida === 'subiendo'
                ? 'text-[#0284C7]'
                : reg.estadoSubida === 'error'
                ? 'text-[#DC2626]'
                : 'text-[#B45309]';

            return (
              <div
                key={reg.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-white p-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={reg.previewDataUrl || reg.dataUrl}
                    alt={reg.meta.predioNombre}
                    className="h-11 w-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold text-[#0F2942] truncate">
                      {reg.meta.predioNombre} ({reg.meta.codigoParcela}) · {reg.meta.proyectoNombre}
                    </div>
                    <div className="text-[11px] text-[#475569] truncate font-mono">
                      {reg.meta.fechaAST} · {reg.meta.anchoPx}×{reg.meta.altoPx}px ·{' '}
                      {formatearBytesLegibles(reg.bytesAlmacenados)}
                    </div>
                    <div className="text-[11px] text-[#475569] truncate">
                      {etiquetaFuenteGpsFoto(reg.meta.gps.fuente)}:{' '}
                      {formatearCoordenadasFoto(reg.meta.gps)}
                    </div>
                    {reg.ultimoError && reg.estadoSubida === 'error' && (
                      <div className="text-[11px] font-medium text-[#DC2626] truncate">
                        {reg.ultimoError}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <span className={`text-[11px] font-bold whitespace-nowrap ${colorEstado}`}>
                    {etiquetaEstado}
                  </span>
                  {reg.estadoSubida === 'error' && isOnline && (
                    <button
                      type="button"
                      onClick={() => void onReintentarUna(reg.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[34px]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Reintentar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
