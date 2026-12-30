import React, { useEffect, useRef } from 'react';

export interface SquaresProps {
  direction?: 'right' | 'left' | 'up' | 'down' | 'diagonal';
  speed?: number;
  borderColor?: string;
  squareSize?: number;
  hoverFillColor?: string;
  vignetteColor?: string;
  interactive?: boolean;
  className?: string;
}

/**
 * Componente inspirado en Squares de React Bits (github.com/DavidHDev/react-bits),
 * renderizado en <canvas> sin bloquear punteros ni lectura del contenido y respetando prefers-reduced-motion.
 */
export const Squares: React.FC<SquaresProps> = ({
  direction = 'diagonal',
  speed = 0.25,
  borderColor = 'rgba(56, 189, 248, 0.14)',
  squareSize = 46,
  hoverFillColor = 'rgba(2, 132, 199, 0.18)',
  vignetteColor = 'rgba(9, 26, 44, 0.45)',
  interactive = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const requestRef = useRef<number | null>(null);
  const gridOffset = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hoveredSquare = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let logicalWidth = 0;
    let logicalHeight = 0;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      logicalWidth = Math.max(1, Math.floor(rect.width));
      logicalHeight = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(logicalWidth * dpr);
      canvas.height = Math.floor(logicalHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawGrid = () => {
      ctx.clearRect(0, 0, logicalWidth, logicalHeight);

      const startX = Math.floor(gridOffset.current.x / squareSize) * squareSize;
      const startY = Math.floor(gridOffset.current.y / squareSize) * squareSize;

      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;

      for (let x = startX; x < logicalWidth + squareSize; x += squareSize) {
        for (let y = startY; y < logicalHeight + squareSize; y += squareSize) {
          const squareX = x - (gridOffset.current.x % squareSize);
          const squareY = y - (gridOffset.current.y % squareSize);

          if (
            hoveredSquare.current &&
            Math.floor((x - startX) / squareSize) === hoveredSquare.current.x &&
            Math.floor((y - startY) / squareSize) === hoveredSquare.current.y
          ) {
            ctx.fillStyle = hoverFillColor;
            ctx.fillRect(squareX, squareY, squareSize, squareSize);
          }

          ctx.strokeRect(squareX, squareY, squareSize, squareSize);
        }
      }

      if (vignetteColor) {
        const radius = Math.sqrt(logicalWidth ** 2 + logicalHeight ** 2) / 2;
        const gradient = ctx.createRadialGradient(
          logicalWidth / 2,
          logicalHeight / 2,
          0,
          logicalWidth / 2,
          logicalHeight / 2,
          radius
        );
        gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
        gradient.addColorStop(1, vignetteColor);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, logicalWidth, logicalHeight);
      }
    };

    const updateAnimation = () => {
      const effectiveSpeed = Math.max(speed, 0.05);
      switch (direction) {
        case 'right':
          gridOffset.current.x = (gridOffset.current.x - effectiveSpeed + squareSize) % squareSize;
          break;
        case 'left':
          gridOffset.current.x = (gridOffset.current.x + effectiveSpeed + squareSize) % squareSize;
          break;
        case 'up':
          gridOffset.current.y = (gridOffset.current.y + effectiveSpeed + squareSize) % squareSize;
          break;
        case 'down':
          gridOffset.current.y = (gridOffset.current.y - effectiveSpeed + squareSize) % squareSize;
          break;
        case 'diagonal':
        default:
          gridOffset.current.x = (gridOffset.current.x - effectiveSpeed + squareSize) % squareSize;
          gridOffset.current.y = (gridOffset.current.y - effectiveSpeed + squareSize) % squareSize;
          break;
      }

      drawGrid();
      requestRef.current = window.requestAnimationFrame(updateAnimation);
    };

    const handlePointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;

      if (mouseX < 0 || mouseY < 0 || mouseX > rect.width || mouseY > rect.height) {
        hoveredSquare.current = null;
        return;
      }

      const startX = Math.floor(gridOffset.current.x / squareSize) * squareSize;
      const startY = Math.floor(gridOffset.current.y / squareSize) * squareSize;

      hoveredSquare.current = {
        x: Math.floor((mouseX + gridOffset.current.x - startX) / squareSize),
        y: Math.floor((mouseY + gridOffset.current.y - startY) / squareSize),
      };
    };

    const handlePointerLeave = () => {
      hoveredSquare.current = null;
    };

    resizeCanvas();
    drawGrid();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resizeCanvas();
            drawGrid();
          })
        : null;
    resizeObserver?.observe(canvas);
    window.addEventListener('resize', resizeCanvas);

    if (interactive && !prefersReducedMotion) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      document.addEventListener('pointerleave', handlePointerLeave);
    }

    if (!prefersReducedMotion) {
      requestRef.current = window.requestAnimationFrame(updateAnimation);
    }

    return () => {
      if (requestRef.current !== null) {
        window.cancelAnimationFrame(requestRef.current);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resizeCanvas);
      if (interactive && !prefersReducedMotion) {
        window.removeEventListener('pointermove', handlePointerMove);
        document.removeEventListener('pointerleave', handlePointerLeave);
      }
    };
  }, [direction, speed, borderColor, squareSize, hoverFillColor, vignetteColor, interactive]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
};
