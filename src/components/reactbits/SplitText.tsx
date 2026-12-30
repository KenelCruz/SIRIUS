import React, { useEffect, useMemo, useState } from 'react';

export interface SplitTextProps {
  text: string;
  className?: string;
  delay?: number;
  duration?: number;
  splitType?: 'chars' | 'words';
  fromY?: number;
  onLetterAnimationComplete?: () => void;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mql.matches);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

/**
 * Componente inspirado en SplitText de React Bits (github.com/DavidHDev/react-bits).
 * Implementado con CSS compositor-only (transform/opacity) para evitar duplicación de instancias de React
 * y respetar prefers-reduced-motion con saltos de línea limpios.
 */
export const SplitText: React.FC<SplitTextProps> = ({
  text,
  className = '',
  delay = 30,
  duration = 0.5,
  splitType = 'chars',
  fromY = 18,
  onLetterAnimationComplete,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();

  const words = useMemo(() => text.split(' '), [text]);
  const totalChars = useMemo(() => text.replace(/ /g, '').length, [text]);
  const effectiveCharDelay = useMemo(
    () => Math.min(delay, Math.max(7, 360 / Math.max(totalChars, 1))),
    [delay, totalChars]
  );
  const effectiveWordDelay = useMemo(
    () => Math.min(delay, Math.max(24, 320 / Math.max(words.length, 1))),
    [delay, words.length]
  );

  if (prefersReducedMotion) {
    return <span className={className}>{text}</span>;
  }

  let charCounter = 0;

  return (
    <span className={`inline-block ${className}`} aria-label={text}>
      {words.map((word, wordIdx) => {
        const isLastWord = wordIdx === words.length - 1;

        if (splitType === 'words') {
          return (
            <React.Fragment key={`w-${wordIdx}`}>
              <span
                aria-hidden="true"
                className="sirius-split-unit inline-block will-change-transform"
                style={
                  {
                    '--sirius-split-from-y': `${fromY}px`,
                    animationDuration: `${duration}s`,
                    animationDelay: `${Math.round(wordIdx * effectiveWordDelay)}ms`,
                  } as React.CSSProperties
                }
                onAnimationEnd={isLastWord ? onLetterAnimationComplete : undefined}
              >
                {word}
              </span>
              {!isLastWord && <span aria-hidden="true"> </span>}
            </React.Fragment>
          );
        }

        return (
          <React.Fragment key={`w-${wordIdx}`}>
            <span className="inline-block whitespace-nowrap" aria-hidden="true">
              {Array.from(word).map((char, charIdx) => {
                const currentIndex = charCounter;
                charCounter += 1;
                const isVeryLast = currentIndex === totalChars - 1;

                return (
                  <span
                    key={`c-${wordIdx}-${charIdx}`}
                    className="sirius-split-unit inline-block will-change-transform"
                    style={
                      {
                        '--sirius-split-from-y': `${fromY}px`,
                        animationDuration: `${duration}s`,
                        animationDelay: `${Math.round(currentIndex * effectiveCharDelay)}ms`,
                      } as React.CSSProperties
                    }
                    onAnimationEnd={isVeryLast ? onLetterAnimationComplete : undefined}
                  >
                    {char}
                  </span>
                );
              })}
            </span>
            {!isLastWord && <span aria-hidden="true"> </span>}
          </React.Fragment>
        );
      })}
    </span>
  );
};
