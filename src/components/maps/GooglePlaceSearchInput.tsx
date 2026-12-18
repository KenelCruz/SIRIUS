import React, { useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { useGooglePlaceAutocomplete } from '../../hooks/useGooglePlaceAutocomplete';

interface GooglePlaceSearchInputProps {
  placeholder?: string;
  compact?: boolean;
  onSelectPlace: (place: {
    name: string;
    formattedAddress: string;
    lat: number;
    lon: number;
  }) => void;
}

export const GooglePlaceSearchInput: React.FC<GooglePlaceSearchInputProps> = ({
  placeholder = 'Buscar lugar o dirección en RD con Google Maps...',
  compact = false,
  onSelectPlace,
}) => {
  const [query, setQuery] = useState('');
  const [isSelecting, setIsSelecting] = useState(false);
  const { items, isLoading, error, selectPrediction, resetSession } =
    useGooglePlaceAutocomplete(query, true);

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#0284C7]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className={`w-full rounded-xl border border-slate-200 bg-white pl-8 pr-8 text-[#0F2942] placeholder:text-[#94A3B8] focus:border-[#0284C7] focus:outline-none ${
            compact ? 'py-1.5 text-[11px] min-h-[34px]' : 'py-2 text-xs min-h-[40px]'
          }`}
        />
        {(query || isLoading) && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              resetSession();
            }}
            aria-label="Limpiar búsqueda"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F2942]"
          >
            {isLoading ? (
              <span className="font-mono text-[10px] text-[#0284C7]">...</span>
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {error && (
        <div className="text-[11px] text-amber-700">
          No se pudieron cargar sugerencias de Google Places en este momento.
        </div>
      )}

      {items.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 max-h-40 overflow-y-auto shadow-sm">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={isSelecting}
              onClick={async () => {
                setIsSelecting(true);
                try {
                  const selected = await selectPrediction(item);
                  if (selected) {
                    onSelectPlace(selected);
                    setQuery('');
                  }
                } finally {
                  setIsSelecting(false);
                }
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[#EFF6FF] transition-colors disabled:opacity-60"
            >
              <span className="flex items-center gap-2 min-w-0">
                <MapPin className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
                <span className="truncate text-[#0F2942]">{item.label}</span>
              </span>
              <span className="font-mono text-[10px] font-semibold text-[#0284C7] uppercase shrink-0">
                Google
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
