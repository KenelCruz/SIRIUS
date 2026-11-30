import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export interface PwaUpdateStatus {
  buildId: string;
  isChecking: boolean;
  updateAvailable: boolean;
  lastCheckedAt?: string;
}

const listeners = new Set<() => void>();
let initialized = false;
let isReloading = false;
let activeRegistration: ServiceWorkerRegistration | undefined;
let statusState: PwaUpdateStatus = {
  buildId: typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev',
  isChecking: false,
  updateAvailable: false,
};

function emit() {
  for (const fn of listeners) fn();
}

function setStatus(patch: Partial<PwaUpdateStatus>) {
  statusState = { ...statusState, ...patch };
  emit();
}

function triggerCleanReload() {
  if (typeof window === 'undefined' || isReloading) return;
  isReloading = true;
  window.location.reload();
}

function promoteWaitingWorker(reg: ServiceWorkerRegistration | undefined) {
  if (!reg) return;
  if (reg.waiting) {
    setStatus({ updateAvailable: true });
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  }
}

export async function checkForPwaUpdate(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  setStatus({ isChecking: true });
  try {
    const reg = activeRegistration ?? (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      return false;
    }
    activeRegistration = reg;
    await reg.update();
    promoteWaitingWorker(reg);
    const hasPending = Boolean(reg.installing || reg.waiting);
    if (hasPending) {
      setStatus({ updateAvailable: true });
    }
    setStatus({ lastCheckedAt: new Date().toISOString() });
    return hasPending;
  } catch {
    return false;
  } finally {
    setStatus({ isChecking: false });
  }
}

export async function forceRefreshPwaView(): Promise<void> {
  if (typeof window === 'undefined') return;
  setStatus({ isChecking: true });
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        await reg.update().catch(() => {});
        promoteWaitingWorker(reg);
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => !k.includes('osm-tiles') && !k.includes('opentopo-tiles'))
          .map((k) => caches.delete(k))
      );
    }
  } finally {
    triggerCleanReload();
  }
}

export function initPwaAutoUpdater(): void {
  if (initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  initialized = true;

  let hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    setStatus({ updateAvailable: true });
    triggerCleanReload();
  });

  registerSW({
    immediate: true,
    onNeedRefresh() {
      setStatus({ updateAvailable: true });
      promoteWaitingWorker(activeRegistration);
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      activeRegistration = registration;

      promoteWaitingWorker(registration);
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            setStatus({ updateAvailable: true });
            promoteWaitingWorker(registration);
          }
        });
      });

      void checkForPwaUpdate();
    },
  });

  const handleResumeCheck = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void checkForPwaUpdate();
    }
  };

  document.addEventListener('visibilitychange', handleResumeCheck);
  window.addEventListener('focus', handleResumeCheck);
  window.addEventListener('online', () => {
    void checkForPwaUpdate();
  });

  window.setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void checkForPwaUpdate();
    }
  }, 60_000);
}

export function usePwaUpdateStatus() {
  const [state, setState] = useState<PwaUpdateStatus>(statusState);

  useEffect(() => {
    const onChange = () => setState(statusState);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return {
    ...state,
    checkForUpdate: checkForPwaUpdate,
    forceRefreshView: forceRefreshPwaView,
  };
}
