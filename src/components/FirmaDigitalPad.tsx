import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eraser, PenTool, Undo2 } from 'lucide-react';
import { etiquetaRolFirmanteViatico } from '../domain';
import type { FirmaDigitalViatico, RolFirmanteViatico } from '../types/domain';
import { formatSantoDomingoAST } from '../utils/geodesy';

interface PointNorm {
  x: number;
  y: number;
}

type StrokeNorm = PointNorm[];

interface FirmaDigitalPadProps {
  value?: FirmaDigitalViatico | null;
  onChange: (firma: FirmaDigitalViatico | null) => void;
  rolPorDefecto?: RolFirmanteViatico;
  permitirCambiarRol?: boolean;
  firmanteNombreInicial?: string;
  firmanteUsuarioId?: string;
  cargoEtiqueta?: string;
  titulo?: string;
  subtitulo?: string;
  alturaPx?: number;
  obligatorio?: boolean;
  ocultarCamposRolYNombre?: boolean;
  placeholderFirma?: string;
}

export const FirmaDigitalPad: React.FC<FirmaDigitalPadProps> = ({
  value = null,
  onChange,
  rolPorDefecto = 'supervisor',
  permitirCambiarRol = true,
  firmanteNombreInicial = '',
  firmanteUsuarioId,
  cargoEtiqueta,
  titulo = 'Firma digital de conformidad',
  subtitulo = 'Traza la firma con el dedo, lápiz óptico o ratón dentro del recuadro.',
  alturaPx = 148,
  obligatorio = false,
  ocultarCamposRolYNombre = false,
  placeholderFirma,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [rolFirmante, setRolFirmante] = useState<RolFirmanteViatico>(
    value?.rolFirmante ?? rolPorDefecto
  );
  const [firmanteNombre, setFirmanteNombre] = useState<string>(
    value?.firmanteNombre ?? firmanteNombreInicial
  );
  const [strokes, setStrokes] = useState<StrokeNorm[]>([]);
  const activeStrokeRef = useRef<StrokeNorm | null>(null);
  const isDrawingRef = useRef(false);

  // Sincroniza rol/nombre inicial cuando cambia externamente sin interferir con la escritura
  useEffect(() => {
    if (value) {
      setRolFirmante(value.rolFirmante);
      setFirmanteNombre((prev) =>
        prev.trim() === value.firmanteNombre ? prev : value.firmanteNombre
      );
    } else if (strokes.length === 0) {
      setRolFirmante(rolPorDefecto);
      if (firmanteNombreInicial) {
        setFirmanteNombre((prev) => (prev.trim() ? prev : firmanteNombreInicial));
      }
    }
  }, [value, rolPorDefecto, firmanteNombreInicial, strokes.length]);

  const redrawCanvas = useCallback(
    (strokesToDraw: StrokeNorm[], liveStroke?: StrokeNorm | null) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const cssWidth = Math.round(rect.width);
      const cssHeight = alturaPx;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.round(cssWidth * dpr);
      const targetH = Math.round(cssHeight * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      ctx.strokeStyle = '#0F2942';
      ctx.fillStyle = '#0F2942';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const drawStroke = (stroke: StrokeNorm) => {
        if (stroke.length === 0) return;
        const pts = stroke.map((p) => ({
          x: p.x * cssWidth,
          y: p.y * cssHeight,
        }));

        if (pts.length === 1) {
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, 1.4, 0, Math.PI * 2);
          ctx.fill();
          return;
        }

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i += 1) {
          const midX = (pts[i].x + pts[i + 1].x) / 2;
          const midY = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      };

      for (const s of strokesToDraw) {
        drawStroke(s);
      }
      if (liveStroke && liveStroke.length > 0) {
        drawStroke(liveStroke);
      }
    },
    [alturaPx]
  );

  useEffect(() => {
    redrawCanvas(strokes, null);
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        redrawCanvas(strokes, activeStrokeRef.current);
      });
    });
    observer.observe(container);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [redrawCanvas, strokes]);

  const emitFirmaFromStrokes = useCallback(
    (nextStrokes: StrokeNorm[], nextRol: RolFirmanteViatico, nextNombre: string) => {
      if (nextStrokes.length === 0) {
        onChange(null);
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) return;
      redrawCanvas(nextStrokes, null);
      const imagenDataUrl = canvas.toDataURL('image/png');
      const now = new Date();
      onChange({
        imagenDataUrl,
        firmanteNombre: nextNombre.trim(),
        firmanteUsuarioId,
        rolFirmante: nextRol,
        cargoEtiqueta,
        firmadoEnAST: formatSantoDomingoAST(now),
        firmadoEnIso: now.toISOString(),
      });
    },
    [cargoEtiqueta, firmanteUsuarioId, onChange, redrawCanvas]
  );

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): PointNorm => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getNormalizedPoint(e);
    activeStrokeRef.current = [pt];
    redrawCanvas(strokes, activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    const pt = getNormalizedPoint(e);
    const prev = activeStrokeRef.current[activeStrokeRef.current.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.002) {
      return;
    }
    activeStrokeRef.current.push(pt);
    redrawCanvas(strokes, activeStrokeRef.current);
  };

  const finishStroke = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignorar si el puntero ya fue liberado
      }
    }
    const completed = activeStrokeRef.current;
    activeStrokeRef.current = null;
    isDrawingRef.current = false;
    const nextStrokes = [...strokes, completed];
    setStrokes(nextStrokes);
    emitFirmaFromStrokes(nextStrokes, rolFirmante, firmanteNombre);
  };

  const handleUndo = () => {
    if (strokes.length === 0) return;
    const nextStrokes = strokes.slice(0, -1);
    setStrokes(nextStrokes);
    emitFirmaFromStrokes(nextStrokes, rolFirmante, firmanteNombre);
  };

  const handleClear = () => {
    activeStrokeRef.current = null;
    isDrawingRef.current = false;
    setStrokes([]);
    onChange(null);
  };

  const handleRolChange = (nextRol: RolFirmanteViatico) => {
    setRolFirmante(nextRol);
    if (strokes.length > 0) {
      emitFirmaFromStrokes(strokes, nextRol, firmanteNombre);
    } else if (value) {
      onChange({
        ...value,
        rolFirmante: nextRol,
      });
    }
  };

  const handleNombreChange = (nextNombre: string) => {
    setFirmanteNombre(nextNombre);
    if (strokes.length > 0) {
      emitFirmaFromStrokes(strokes, rolFirmante, nextNombre);
    } else if (value) {
      onChange({
        ...value,
        firmanteNombre: nextNombre.trim(),
      });
    }
  };

  const hayTrazoOImagen = strokes.length > 0 || Boolean(value?.imagenDataUrl);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-3.5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F2942]">
            <PenTool className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
            <span>{titulo}</span>
            {obligatorio && (
              <span className="text-[10px] font-semibold text-[#B45309]">· Obligatoria</span>
            )}
          </div>
          <p className="text-[11px] text-[#475569] mt-0.5">{subtitulo}</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed min-h-[36px] whitespace-nowrap shrink-0"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Deshacer
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hayTrazoOImagen}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/40 disabled:opacity-40 disabled:cursor-not-allowed min-h-[36px] whitespace-nowrap shrink-0"
          >
            <Eraser className="h-3.5 w-3.5" />
            Limpiar
          </button>
        </div>
      </div>

      {/* Selector de rol del firmante y nombre completo */}
      {!ocultarCamposRolYNombre && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <span className="block text-[11px] font-semibold text-[#334155] mb-1">
              Rol del firmante
            </span>
            {permitirCambiarRol ? (
              <div
                role="group"
                aria-label="Rol del firmante"
                className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1"
              >
                {(['supervisor', 'tecnico'] as const).map((r) => {
                  const activo = rolFirmante === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={activo}
                      onClick={() => handleRolChange(r)}
                      className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors min-h-[34px] whitespace-nowrap shrink-0 ${
                        activo
                          ? 'bg-[#0F2942] text-white'
                          : 'text-[#475569] hover:text-[#0F2942]'
                      }`}
                    >
                      {r === 'supervisor' ? 'Supervisor' : 'Técnico'}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] min-h-[42px]">
                {etiquetaRolFirmanteViatico(rolFirmante)}
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="firma-digital-nombre"
              className="block text-[11px] font-semibold text-[#334155] mb-1"
            >
              Nombre del firmante
            </label>
            <input
              id="firma-digital-nombre"
              type="text"
              value={firmanteNombre}
              onChange={(e) => handleNombreChange(e.target.value)}
              placeholder="Ej. Ing. Marcos Peña"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Área táctil de firma */}
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden rounded-xl border border-slate-300 bg-white"
        style={{ height: `${alturaPx}px` }}
      >
        {/* Guía visual de firma (no forma parte del PNG exportado) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 bottom-6 flex items-end gap-2 border-b border-dashed border-slate-300 pb-1"
        >
          <span className="font-serif text-sm font-bold text-slate-300 select-none">×</span>
            {!hayTrazoOImagen && (
            <span className="text-[11px] text-slate-400 select-none">
              {placeholderFirma ||
                `Firma de ${rolFirmante === 'supervisor' ? 'Supervisor / Aprobador' : 'Técnico de Campo'}`}
            </span>
          )}
        </div>

        {strokes.length === 0 && value?.imagenDataUrl && (
          <img
            src={value.imagenDataUrl}
            alt={`Firma previa de ${value.firmanteNombre}`}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain p-2"
          />
        )}

        <canvas
          ref={canvasRef}
          aria-label="Recuadro táctil para captura de firma digital"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="relative z-10 block h-full w-full cursor-crosshair touch-none select-none"
        />
      </div>

      {/* Estado de captura */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {hayTrazoOImagen && value ? (
          <div className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              {ocultarCamposRolYNombre
                ? 'Firma capturada correctamente'
                : `Firma capturada · ${etiquetaRolFirmanteViatico(value.rolFirmante)}${
                    value.firmanteNombre ? ` · ${value.firmanteNombre}` : ''
                  }`}
            </span>
          </div>
        ) : (
          <span className="text-[#475569]">
            Sin trazo capturado todavía.
          </span>
        )}
        {value?.firmadoEnAST && (
          <span className="font-mono text-[10px] text-[#475569] tabular-nums">
            {value.firmadoEnAST}
          </span>
        )}
      </div>
    </div>
  );
};
