import { useCallback, useEffect, useState } from 'react';

export type SiriusTheme = 'light' | 'dark';

const STORAGE_KEY = 'sirius_theme';
const THEME_EVENT = 'sirius:theme-change';

export function readStoredTheme(): SiriusTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function applyThemeToDocument(theme: SiriusTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = theme === 'dark';
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#07111D' : '#0F2942');
  }
}

export function setGlobalTheme(theme: SiriusTheme): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
  applyThemeToDocument(theme);
  window.dispatchEvent(new CustomEvent<SiriusTheme>(THEME_EVENT, { detail: theme }));
}

export function useTheme() {
  const [theme, setThemeState] = useState<SiriusTheme>(() => readStoredTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    const handleCustom = (ev: Event) => {
      const next = (ev as CustomEvent<SiriusTheme>).detail;
      if (next === 'dark' || next === 'light') {
        setThemeState(next);
      }
    };
    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY && (ev.newValue === 'dark' || ev.newValue === 'light')) {
        setThemeState(ev.newValue);
        applyThemeToDocument(ev.newValue);
      }
    };
    window.addEventListener(THEME_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setTheme = useCallback((next: SiriusTheme) => {
    setThemeState(next);
    setGlobalTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  return {
    theme,
    isDark: theme === 'dark',
    setTheme,
    toggleTheme,
  };
}
