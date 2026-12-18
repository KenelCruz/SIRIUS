import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { dispatchGmpQuotaIfNeeded } from '../utils/googleMaps';

export interface GooglePlacePredictionItem {
  id: string;
  label: string;
  secondaryText?: string;
  suggestion: google.maps.places.AutocompleteSuggestion;
}

export interface SelectedGooglePlaceResult {
  name: string;
  formattedAddress: string;
  lat: number;
  lon: number;
}

export function useGooglePlaceAutocomplete(
  inputString: string,
  enabled = true
): {
  items: GooglePlacePredictionItem[];
  isLoading: boolean;
  error: Error | null;
  selectPrediction: (
    item: GooglePlacePredictionItem
  ) => Promise<SelectedGooglePlaceResult | null>;
  resetSession: () => void;
} {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [items, setItems] = useState<GooglePlacePredictionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!enabled || !placesLib) {
      setItems([]);
      setIsLoading(false);
      return;
    }

    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setItems((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::do::es`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        includedRegionCodes: ['do'],
        language: 'es',
        region: 'DO',
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          const mapped: GooglePlacePredictionItem[] = (res.suggestions ?? [])
            .map((suggestion, index): GooglePlacePredictionItem | null => {
              const pred = suggestion.placePrediction;
              if (!pred) return null;
              return {
                id: pred.placeId || `${pred.text.text}-${index}`,
                label: pred.text.text,
                secondaryText: pred.secondaryText?.text,
                suggestion,
              };
            })
            .filter((x): x is GooglePlacePredictionItem => x !== null);
          setItems(mapped);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          lastFetchedKeyRef.current = requestKey;
          dispatchGmpQuotaIfNeeded(err);
          setItems([]);
          setIsLoading(false);
          setError(err instanceof Error ? err : new Error(String(err)));
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, enabled]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setItems([]);
    setError(null);
    setIsLoading(false);
  }, []);

  const selectPrediction = useCallback(
    async (
      item: GooglePlacePredictionItem
    ): Promise<SelectedGooglePlaceResult | null> => {
      if (!placesLib || !item.suggestion.placePrediction) return null;
      const place = item.suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const loc = place.location;
        if (!loc) return null;
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lon = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        resetSession();
        return {
          name:
            place.displayName ||
            item.label.split(',')[0] ||
            item.label,
          formattedAddress: place.formattedAddress || item.label,
          lat,
          lon,
        };
      } catch (err: unknown) {
        dispatchGmpQuotaIfNeeded(err);
        return null;
      }
    },
    [placesLib, resetSession]
  );

  return {
    items,
    isLoading,
    error,
    selectPrediction,
    resetSession,
  };
}
