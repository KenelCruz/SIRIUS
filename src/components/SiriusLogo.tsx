import React, { useState } from 'react';
import { Compass } from 'lucide-react';

export const SIRIUS_EMBLEM_SRC = '/src/assets/images/sirius_logo_emblem_1796903507157.jpg';
export const SIRIUS_WORDMARK_SRC = '/src/assets/images/sirius_logo_wordmark_1796903506992.jpg';

interface SiriusEmblemProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<NonNullable<SiriusEmblemProps['size']>, string> = {
  sm: 'h-8 w-8 rounded-xl',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-10 w-10 rounded-xl',
  xl: 'h-11 w-11 rounded-2xl',
};

export const SiriusEmblem: React.FC<SiriusEmblemProps> = ({
  size = 'lg',
  className = '',
  alt = 'Logotipo SIRIUS Topografía y Geodesia',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[#0F2942] to-[#0284C7] text-white shadow-sm shrink-0 ${SIZE_CLASSES[size]} ${className}`}
      >
        <Compass className={size === 'xl' || size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden border border-[#0F2942]/20 bg-[#0F2942] shadow-sm shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={SIRIUS_EMBLEM_SRC}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-full w-full object-cover scale-[1.12]"
      />
    </div>
  );
};

interface SiriusWordmarkProps {
  className?: string;
  heightClassName?: string;
}

export const SiriusWordmark: React.FC<SiriusWordmarkProps> = ({
  className = '',
  heightClassName = 'h-10',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div className={`flex items-center gap-2.5 ${className}`}>
        <SiriusEmblem size="md" />
        <span className="text-base font-bold tracking-tight text-[#0F2942]">SIRIUS</span>
      </div>
    );
  }

  return (
    <div className={`sirius-wordmark-frame inline-flex items-center overflow-hidden ${className}`}>
      <img
        src={SIRIUS_WORDMARK_SRC}
        alt="SIRIUS — Topografía, Geodesia y Operaciones en Campo"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${heightClassName} w-auto object-contain select-none`}
      />
    </div>
  );
};
