import { createContext, useContext } from 'react';

export const GOOGLE_MAPS_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? ''
).trim();

export const GMP_DEFAULT_MAP_ID = 'DEMO_MAP_ID';

export const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export const GMP_QUOTA_EVENT = 'gmp-quota-exceeded';

export const GoogleMapsProviderFlagContext = createContext<boolean>(false);

export function isGoogleMapsConfigured(isOnline = true): boolean {
  return Boolean(GOOGLE_MAPS_API_KEY && isOnline);
}

export function useGoogleMapsEnabled(isOnline = true): boolean {
  const insideProvider = useContext(GoogleMapsProviderFlagContext);
  return Boolean(insideProvider && GOOGLE_MAPS_API_KEY && isOnline);
}

/**
 * Tier 2: Detecta agotamiento de cuota / rate-limit en promesas o respuestas de SDK Google Maps
 * y notifica el banner global sin disparar falsos positivos por resultados vacíos.
 */
export function dispatchGmpQuotaIfNeeded(err: unknown): boolean {
  if (!err || typeof window === 'undefined') return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object'
      ? JSON.stringify(err)
      : String(err);

  const upper = text.toUpperCase();
  const isQuotaError =
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('QUOTAEXCEEDEDERROR') ||
    /\b429\b/.test(upper);

  if (isQuotaError) {
    window.dispatchEvent(new CustomEvent(GMP_QUOTA_EVENT));
    return true;
  }
  return false;
}
