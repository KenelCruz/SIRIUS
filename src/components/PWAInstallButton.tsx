import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { SiriusEmblem } from './SiriusLogo';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#0284C7] bg-[#0284C7]/10 px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-[#0284C7] hover:text-white transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
      >
        <Download className="w-3.5 h-3.5" />
        Instalar PWA
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
        title="Instalar en móvil o escritorio como PWA offline"
      >
        <Smartphone className="w-3.5 h-3.5 text-[#0284C7]" />
        <span className="hidden sm:inline">{isIOS ? 'Instalar en iOS' : 'Instalar App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/65 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-pwa-guide"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <SiriusEmblem size="lg" />
                <div className="min-w-0">
                  <h3 id="titulo-pwa-guide" className="text-base font-bold tracking-tight text-[#0F2942]">
                    Instalar SIRIUS en tu dispositivo
                  </h3>
                  <p className="mt-1 text-xs text-[#475569]">
                    Operación en campo sin señal y acceso directo desde la pantalla de inicio.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#475569] hover:bg-slate-100 transition-colors"
                aria-label="Cerrar guía"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-slate-700 list-decimal pl-5 leading-relaxed">
                <li>
                  Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.
                </li>
                <li>
                  Desliza hacia abajo y selecciona <strong>Agregar a inicio</strong>.
                </li>
                <li>
                  Confirma con <strong>Agregar</strong> para habilitar el modo independiente offline.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-sm text-slate-700 list-decimal pl-5 leading-relaxed">
                <li>
                  En Chrome o Edge móvil, abre el menú del navegador y toca{' '}
                  <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong>.
                </li>
                <li>
                  En escritorio, haz clic en el ícono de instalación en la barra de direcciones.
                </li>
                <li>
                  Todos los archivos KMZ cargados y gastos capturados se almacenan localmente ante pérdida de señal.
                </li>
              </ol>
            )}

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors min-h-[40px] whitespace-nowrap shadow-sm"
              >
                Cerrar guía
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
