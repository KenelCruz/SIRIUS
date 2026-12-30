import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

interface ThemeToggleButtonProps {
  variant?: 'header' | 'onDark' | 'menu';
  className?: string;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        aria-pressed={isDark}
        className={`w-full flex items-center justify-between gap-2.5 rounded-xl border border-[#0F2942]/[0.08] bg-[#FAFAFC] px-3.5 py-2.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] transition-colors min-h-[44px] ${className}`}
      >
        <span className="inline-flex items-center gap-2.5">
          {isDark ? (
            <Sun className="h-4 w-4 text-[#38BDF8]" />
          ) : (
            <Moon className="h-4 w-4 text-[#0284C7]" />
          )}
          <span>{isDark ? 'Modo oscuro' : 'Modo claro'}</span>
        </span>
        <span className="text-[11px] font-medium text-[#475569]">
          {isDark ? 'Activo' : 'Activar'}
        </span>
      </button>
    );
  }

  if (variant === 'onDark') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        title={label}
        aria-pressed={isDark}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white hover:bg-white/20 transition-colors shrink-0 ${className}`}
      >
        {isDark ? <Sun className="h-4 w-4 text-[#38BDF8]" /> : <Moon className="h-4 w-4" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={isDark}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] text-[#0F2942] hover:bg-[#F5F5F7] transition-colors shrink-0 ${className}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-[#38BDF8]" />
      ) : (
        <Moon className="h-4 w-4 text-[#0F2942]" />
      )}
    </button>
  );
};
