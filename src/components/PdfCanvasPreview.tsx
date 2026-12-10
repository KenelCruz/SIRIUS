import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { FileText, Loader2, ZoomIn, ZoomOut } from 'lucide-react';

let workerConfigured = false;
function ensurePdfWorkerConfigured() {
  if (workerConfigured) return;
  try {
    if (typeof window !== 'undefined' && pdfWorkerUrl) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      workerConfigured = true;
    }
  } catch {
    // PDF.js usará modo sin worker si no es posible asignarlo
  }
}

interface PdfCanvasPreviewProps {
  pdfBytes: Uint8Array | null;
  fileName: string;
  onDownload?: () => void;
  fallbackContent?: React.ReactNode;
}

const ZOOM_STEPS = [0.75, 1, 1.25, 1.5] as const;

export const PdfCanvasPreview: React.FC<PdfCanvasPreviewProps> = ({
  pdfBytes,
  fileName,
  onDownload,
  fallbackContent,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pageCount, setPageCount] = useState<number>(0);
  const [rendering, setRendering] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host || !pdfBytes || pdfBytes.byteLength === 0) {
      setPageCount(0);
      return;
    }

    ensurePdfWorkerConfigured();

    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
    const activeRenderTasks: Array<{ cancel: () => void }> = [];

    const renderPdf = async () => {
      setRendering(true);
      setRenderError(null);

      try {
        // Copia defensiva porque PDF.js transfiere/desacopla el buffer hacia el Worker
        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(pdfBytes),
          verbosity: pdfjsLib.VerbosityLevel?.ERRORS ?? 0,
        });
        pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        setPageCount(pdfDoc.numPages);

        const availableWidth = Math.max(320, (host.clientWidth || 680) - 32);
        const dpr =
          typeof window !== 'undefined'
            ? Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5)
            : 1;

        const fragment = document.createDocumentFragment();

        for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = Math.min(1.35, availableWidth / baseViewport.width);
          const displayScale = Math.max(0.45, fitScale * zoom);
          const viewport = page.getViewport({ scale: displayScale });

          const pageWrap = document.createElement('div');
          pageWrap.className =
            'mx-auto bg-white shadow-sm border border-slate-300/90 rounded-lg overflow-hidden';
          pageWrap.style.width = `${Math.floor(viewport.width)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
          canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.style.display = 'block';
          canvas.setAttribute('aria-label', `Página ${pageNumber} de ${pdfDoc.numPages}`);

          const footerLabel = document.createElement('div');
          footerLabel.className =
            'border-t border-slate-100 bg-[#F8FAFC] px-3 py-1 text-[10px] font-mono text-[#475569] flex items-center justify-between';
          const nameSpan = document.createElement('span');
          nameSpan.textContent = fileName;
          const pageSpan = document.createElement('span');
          pageSpan.textContent = `Página ${pageNumber} / ${pdfDoc.numPages}`;
          footerLabel.appendChild(nameSpan);
          footerLabel.appendChild(pageSpan);

          pageWrap.appendChild(canvas);
          pageWrap.appendChild(footerLabel);
          fragment.appendChild(pageWrap);

          const renderTask = page.render({
            canvas,
            viewport,
            transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          });
          activeRenderTasks.push(renderTask);
          await renderTask.promise;
        }

        if (!cancelled && host) {
          host.innerHTML = '';
          host.appendChild(fragment);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'RenderingCancelledException'
            ? null
            : 'No se pudo renderizar el visor integrado en este navegador.';
        if (msg) {
          setRenderError(msg);
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    void renderPdf();

    return () => {
      cancelled = true;
      for (const task of activeRenderTasks) {
        try {
          task.cancel();
        } catch {
          // ignore cancellation errors
        }
      }
      if (pdfDoc) {
        void pdfDoc.cleanup().catch(() => {});
      }
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [pdfBytes, zoom, fileName]);

  const zoomIdx = ZOOM_STEPS.indexOf(zoom as (typeof ZOOM_STEPS)[number]);
  const canZoomOut = zoomIdx > 0;
  const canZoomIn = zoomIdx < ZOOM_STEPS.length - 1;

  if (renderError && fallbackContent) {
    return (
      <div className="flex-1 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          <span>
            Visor gráfico alternativo activado. El archivo PDF sigue listo para descargarse.
          </span>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="rounded-lg bg-[#0F2942] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0284C7] whitespace-nowrap shrink-0"
            >
              Descargar PDF
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto rounded-xl border border-slate-300 bg-white p-4">
          {fallbackContent}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col rounded-xl border border-slate-300 bg-[#E2E8F0] overflow-hidden min-h-[340px] sm:min-h-[430px]">
      {/* Barra de controles del visor PDF sin iframe */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/80 bg-white px-3 py-2 text-xs">
        <div className="inline-flex items-center gap-1.5 text-[#0F2942] font-medium">
          <FileText className="h-3.5 w-3.5 text-[#0284C7]" />
          <span className="truncate max-w-[220px] sm:max-w-[320px] font-mono text-[11px]">
            {fileName}
          </span>
          {pageCount > 0 && (
            <span className="text-[11px] text-[#475569] font-mono tabular-nums">
              · {pageCount} {pageCount === 1 ? 'página' : 'páginas'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {rendering && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#0284C7] mr-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Renderizando
            </span>
          )}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              aria-label="Alejar vista previa PDF"
              disabled={!canZoomOut}
              onClick={() => canZoomOut && setZoom(ZOOM_STEPS[zoomIdx - 1])}
              className="rounded-md p-1.5 text-[#0F2942] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] font-semibold text-[#0F2942] tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Acercar vista previa PDF"
              disabled={!canZoomIn}
              onClick={() => canZoomIn && setZoom(ZOOM_STEPS[zoomIdx + 1])}
              className="rounded-md p-1.5 text-[#0F2942] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Área de hojas renderizadas en canvas */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto p-3 sm:p-4 space-y-4 max-h-[520px]"
      />
    </div>
  );
};
