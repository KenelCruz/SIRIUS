import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Layers, LocateFixed, Map as MapIcon, Minus, Plus } from 'lucide-react';
import { ETIQUETA_TIPO_PARADA } from '../../domain';
import type { ParadaCartaRuta } from '../../types/domain';
import {
  dispatchGmpQuotaIfNeeded,
  GMP_ATTRIBUTION_IDS,
  GMP_DEFAULT_MAP_ID,
} from '../../utils/googleMaps';

interface GoogleCartaRutaMapProps {
  misionId: string;
  paradas: ParadaCartaRuta[];
  estadoAprobacion?: string;
  estadoRuta?: string;
  posicionActual?: { lat: number; lon: number };
  vehiculoEtiqueta?: string;
  choferNombre?: string;
  fallbackCenter: { lat: number; lon: number };
  onRouteMetrics?: (metrics: {
    distanciaTotalKm: number;
    duracionEstimadaMin: number;
  }) => void;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

function serializeWaypointKey(p: ParadaCartaRuta): string {
  return `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
}

interface StopMarkerProps {
  parada: ParadaCartaRuta;
  isFirst: boolean;
  isLast: boolean;
  isOpen: boolean;
  onSelect: () => void;
  onClose: () => void;
}

const StopAdvancedMarker: React.FC<StopMarkerProps> = ({
  parada,
  isFirst,
  isLast,
  isOpen,
  onSelect,
  onClose,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isDone = parada.estado === 'completada';
  const isActive = parada.estado === 'en_progreso';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: parada.lat, lng: parada.lon }}
        title={`#${parada.orden} · ${parada.nombre}`}
        zIndex={isFirst || isLast ? 30 : 20}
        onClick={onSelect}
      >
        {isFirst || isLast ? (
          <div className="flex flex-col items-center -translate-y-1 cursor-pointer select-none">
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0F2942] shadow-md whitespace-nowrap">
              {isFirst ? 'Base / Salida' : 'Destino'}
            </div>
            <div
              className="mt-1 h-3.5 w-3.5 rounded-full border-[3px] border-white shadow-md"
              style={{ backgroundColor: isFirst ? '#0F2942' : '#0284C7' }}
            />
          </div>
        ) : (
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full border-[2.5px] border-white font-mono text-[11px] font-extrabold text-white shadow-md cursor-pointer select-none"
            style={{
              backgroundColor: isDone
                ? '#15803D'
                : isActive
                ? '#0284C7'
                : '#F59E0B',
            }}
          >
            {isDone ? '✓' : parada.orden}
          </div>
        )}
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={230}>
          <div className="font-sans text-xs space-y-1 pr-2">
            <div className="font-bold text-[#0F2942]">
              #{parada.orden} · {parada.nombre}
            </div>
            <div className="text-[11px] text-[#475569]">
              {ETIQUETA_TIPO_PARADA[parada.tipo]}
            </div>
            <div className="text-[11px] text-[#0284C7]">{parada.motivo}</div>
            {parada.llegadaAST && (
              <div className="font-mono text-[10px] text-[#15803D]">
                Llegada: {parada.llegadaAST}
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const VehicleAdvancedMarker: React.FC<{
  position: { lat: number; lon: number };
  vehiculoEtiqueta?: string;
  choferNombre?: string;
  isOpen: boolean;
  onSelect: () => void;
  onClose: () => void;
}> = ({
  position,
  vehiculoEtiqueta,
  choferNombre,
  isOpen,
  onSelect,
  onClose,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: position.lat, lng: position.lon }}
        title={vehiculoEtiqueta || 'Vehículo de misión'}
        zIndex={100}
        onClick={onSelect}
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0284C7]/25 cursor-pointer">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border-2 border-white bg-[#0F2942] text-white shadow-lg">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
              <circle cx="7" cy="17" r="2" />
              <path d="M9 17h6" />
              <circle cx="17" cy="17" r="2" />
            </svg>
          </div>
        </div>
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={220}>
          <div className="font-sans text-xs space-y-0.5 pr-2">
            <div className="font-bold text-[#0F2942]">
              {vehiculoEtiqueta || 'Vehículo de misión'}
            </div>
            <div className="text-[11px] text-[#475569]">
              Chofer: {choferNombre || 'Por asignar'}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface RouteControllerProps {
  misionId: string;
  paradas: ParadaCartaRuta[];
  estadoAprobacion?: string;
  estadoRuta?: string;
  posicionActual?: { lat: number; lon: number };
  onZoomPctChange: (pct: number) => void;
  onRouteMetrics?: (metrics: {
    distanciaTotalKm: number;
    duracionEstimadaMin: number;
  }) => void;
  recenterSignal: number;
}

const CartaRutaGoogleController: React.FC<RouteControllerProps> = ({
  misionId,
  paradas,
  estadoAprobacion,
  estadoRuta,
  posicionActual,
  onZoomPctChange,
  onRouteMetrics,
  recenterSignal,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const progressPolylineRef = useRef<google.maps.Polyline | null>(null);
  const lastRouteViewportRef = useRef<google.maps.LatLngBounds | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(
    null
  );

  const paradasRef = useRef(paradas);
  const onRouteMetricsRef = useRef(onRouteMetrics);
  const posRef = useRef(posicionActual);
  const estadoAprobRef = useRef(estadoAprobacion);
  const estadoRutaRef = useRef(estadoRuta);

  useEffect(() => {
    paradasRef.current = paradas;
    onRouteMetricsRef.current = onRouteMetrics;
    posRef.current = posicionActual;
    estadoAprobRef.current = estadoAprobacion;
    estadoRutaRef.current = estadoRuta;
  });

  // Track zoom changes for the UI pill
  useEffect(() => {
    if (!map) return;
    const syncZoom = () => {
      const z = map.getZoom() ?? 10;
      onZoomPctChange(Math.round((z / 10) * 100));
    };
    syncZoom();
    const listener = map.addListener('zoom_changed', syncZoom);
    return () => {
      listener.remove();
    };
  }, [map, onZoomPctChange]);

  // Recenter when user taps recenter HUD button
  useEffect(() => {
    if (!map || recenterSignal === 0) return;
    if (lastRouteViewportRef.current) {
      map.fitBounds(lastRouteViewportRef.current, 44);
      return;
    }
    const pts = paradasRef.current;
    if (pts.length > 0 && typeof google !== 'undefined') {
      const bounds = new google.maps.LatLngBounds();
      pts.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lon }));
      map.fitBounds(bounds, 44);
    }
  }, [map, recenterSignal]);

  const originKey = paradas[0] ? serializeWaypointKey(paradas[0]) : '';
  const destinationKey =
    paradas.length >= 2
      ? serializeWaypointKey(paradas[paradas.length - 1])
      : '';
  const intermediatesKey =
    paradas.length > 2
      ? paradas.slice(1, -1).map(serializeWaypointKey).join('|')
      : '';

  // Compute driving route using Route.computeRoutes() (modern Routes API)
  useEffect(() => {
    if (!originKey || !destinationKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      progressPolylineRef.current?.setMap(null);
      progressPolylineRef.current = null;
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      return;
    }

    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${misionId}::${originKey}->${intermediatesKey}->${destinationKey}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reuse = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reuse && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      progressPolylineRef.current?.setMap(null);
      progressPolylineRef.current = null;
      lastFetchedKeyRef.current = null;

      const list = paradasRef.current;
      const origin = { lat: list[0].lat, lng: list[0].lon };
      const destination = {
        lat: list[list.length - 1].lat,
        lng: list[list.length - 1].lon,
      };
      const intermediates =
        list.length > 2
          ? list.slice(1, -1).map((p) => ({
              location: { lat: p.lat, lng: p.lon },
            }))
          : undefined;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin,
        destination,
        ...(intermediates ? { intermediates } : {}),
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) return;

        const primaryRoute = routes[0];
        const isFinalized = estadoRutaRef.current === 'finalizada';
        const isPendingApproval =
          estadoAprobRef.current === 'pendiente_aprobacion';

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((poly: google.maps.Polyline) => {
          poly.setOptions({
            strokeColor: isFinalized ? '#0F2942' : '#0284C7',
            strokeOpacity: isPendingApproval ? 0.65 : 0.88,
            strokeWeight: isFinalized ? 6 : 5,
          });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;

        // Resaltado del tramo completado en azul marino cuando está en curso
        if (
          estadoRutaRef.current === 'en_curso' &&
          posRef.current &&
          newPolylines[0] &&
          typeof google !== 'undefined'
        ) {
          const pathPts = newPolylines[0].getPath().getArray();
          if (pathPts.length >= 2) {
            let bestIdx = 0;
            let bestDist = Infinity;
            for (let i = 0; i < pathPts.length; i++) {
              const dLat = pathPts[i].lat() - posRef.current.lat;
              const dLon = pathPts[i].lng() - posRef.current.lon;
              const d = dLat * dLat + dLon * dLon;
              if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
              }
            }
            const splitIdx = Math.max(1, Math.min(pathPts.length - 1, bestIdx));
            const completedPts = pathPts.slice(0, splitIdx + 1);
            if (completedPts.length >= 2) {
              progressPolylineRef.current?.setMap(null);
              progressPolylineRef.current = new google.maps.Polyline({
                path: completedPts,
                strokeColor: '#0F2942',
                strokeOpacity: 0.96,
                strokeWeight: 6,
                zIndex: 5,
                map,
              });
            }
          }
        }

        if (primaryRoute.viewport) {
          lastRouteViewportRef.current = primaryRoute.viewport;
          map.fitBounds(primaryRoute.viewport, 44);
        }

        const distanciaTotalKm = Number(
          ((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(1)
        );
        const duracionEstimadaMin = Math.max(
          1,
          Math.round((primaryRoute.durationMillis ?? 0) / 60000)
        );
        if (distanciaTotalKm > 0) {
          onRouteMetricsRef.current?.({
            distanciaTotalKm,
            duracionEstimadaMin,
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        dispatchGmpQuotaIfNeeded(err);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, misionId, originKey, destinationKey, intermediatesKey]);

  // Update styling & completed segment if approval/route status or vehicle position changes
  useEffect(() => {
    const isFinalized = estadoRuta === 'finalizada';
    const isPending = estadoAprobacion === 'pendiente_aprobacion';
    polylinesRef.current.forEach((poly) => {
      poly.setOptions({
        strokeColor: isFinalized ? '#0F2942' : '#0284C7',
        strokeOpacity: isPending ? 0.65 : 0.88,
        strokeWeight: isFinalized ? 6 : 5,
      });
    });

    progressPolylineRef.current?.setMap(null);
    progressPolylineRef.current = null;

    if (
      map &&
      estadoRuta === 'en_curso' &&
      posicionActual &&
      polylinesRef.current[0] &&
      typeof google !== 'undefined'
    ) {
      const pathPts = polylinesRef.current[0].getPath().getArray();
      if (pathPts.length >= 2) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < pathPts.length; i++) {
          const dLat = pathPts[i].lat() - posicionActual.lat;
          const dLon = pathPts[i].lng() - posicionActual.lon;
          const d = dLat * dLat + dLon * dLon;
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        const splitIdx = Math.max(1, Math.min(pathPts.length - 1, bestIdx));
        progressPolylineRef.current = new google.maps.Polyline({
          path: pathPts.slice(0, splitIdx + 1),
          strokeColor: '#0F2942',
          strokeOpacity: 0.96,
          strokeWeight: 6,
          zIndex: 5,
          map,
        });
      }
    }
  }, [map, estadoAprobacion, estadoRuta, posicionActual?.lat, posicionActual?.lon]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      progressPolylineRef.current?.setMap(null);
      progressPolylineRef.current = null;
    };
  }, []);

  return null;
};

const MapZoomHud: React.FC<{
  mapZoomPct: number;
  onRecenter: () => void;
}> = ({ mapZoomPct, onRecenter }) => {
  const map = useMap();

  return (
    <div className="absolute bottom-4 right-4 z-10 flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/95 backdrop-blur px-2 py-1.5 shadow-md">
      <button
        type="button"
        onClick={onRecenter}
        aria-label="Centrar ruta completa"
        className="h-8 w-8 rounded-xl flex items-center justify-center text-[#0F2942] hover:bg-slate-100"
      >
        <LocateFixed className="h-4 w-4 text-[#0284C7]" />
      </button>
      <div className="h-4 w-px bg-slate-200" />
      <button
        type="button"
        onClick={() => {
          if (!map) return;
          map.setZoom(Math.max(4, (map.getZoom() ?? 10) - 1));
        }}
        aria-label="Alejar mapa"
        className="h-8 w-8 rounded-xl flex items-center justify-center text-[#0F2942] hover:bg-slate-100"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="font-mono text-[11px] font-semibold text-[#0F2942] tabular-nums px-1">
        {mapZoomPct}%
      </span>
      <button
        type="button"
        onClick={() => {
          if (!map) return;
          map.setZoom(Math.min(20, (map.getZoom() ?? 10) + 1));
        }}
        aria-label="Acercar mapa"
        className="h-8 w-8 rounded-xl flex items-center justify-center text-[#0F2942] hover:bg-slate-100"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export const GoogleCartaRutaMap: React.FC<GoogleCartaRutaMapProps> = ({
  misionId,
  paradas,
  estadoAprobacion,
  estadoRuta,
  posicionActual,
  vehiculoEtiqueta,
  choferNombre,
  fallbackCenter,
  onRouteMetrics,
}) => {
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [mapZoomPct, setMapZoomPct] = useState(100);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [activeInfoKey, setActiveInfoKey] = useState<string | null>(null);

  const center = useMemo(
    () => ({
      lat: paradas[0]?.lat ?? fallbackCenter.lat ?? 18.4861,
      lng: paradas[0]?.lon ?? fallbackCenter.lon ?? -69.9312,
    }),
    [paradas, fallbackCenter.lat, fallbackCenter.lon]
  );

  const vehiclePosition =
    posicionActual ??
    (paradas[0] ? { lat: paradas[0].lat, lon: paradas[0].lon } : undefined);

  return (
    <div className="relative h-full w-full">
      <GoogleMap
        mapId={GMP_DEFAULT_MAP_ID}
        defaultCenter={center}
        defaultZoom={10}
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        disableDefaultUI={true}
        clickableIcons={false}
        style={{ width: '100%', height: '100%' }}
        internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
        onClick={() => setActiveInfoKey(null)}
      >
        <CartaRutaGoogleController
          misionId={misionId}
          paradas={paradas}
          estadoAprobacion={estadoAprobacion}
          estadoRuta={estadoRuta}
          posicionActual={posicionActual}
          onZoomPctChange={setMapZoomPct}
          onRouteMetrics={onRouteMetrics}
          recenterSignal={recenterSignal}
        />

        {paradas.map((p, idx) => (
          <StopAdvancedMarker
            key={p.id}
            parada={p}
            isFirst={idx === 0}
            isLast={idx === paradas.length - 1}
            isOpen={activeInfoKey === p.id}
            onSelect={() => setActiveInfoKey(p.id)}
            onClose={() => setActiveInfoKey(null)}
          />
        ))}

        {vehiclePosition && (
          <VehicleAdvancedMarker
            position={vehiclePosition}
            vehiculoEtiqueta={vehiculoEtiqueta}
            choferNombre={choferNombre}
            isOpen={activeInfoKey === '__vehicle__'}
            onSelect={() => setActiveInfoKey('__vehicle__')}
            onClose={() => setActiveInfoKey(null)}
          />
        )}

        <MapZoomHud
          mapZoomPct={mapZoomPct}
          onRecenter={() => setRecenterSignal((s) => s + 1)}
        />
      </GoogleMap>

      {/* Selector Mapa / Satélite arriba a la derecha */}
      <div className="absolute top-3 right-3 z-10 inline-flex rounded-xl border border-slate-200 bg-white/95 backdrop-blur p-1 shadow-md">
        <button
          type="button"
          onClick={() => setMapTypeId('roadmap')}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            mapTypeId === 'roadmap'
              ? 'bg-[#0F2942] text-white'
              : 'text-[#475569] hover:text-[#0F2942]'
          }`}
        >
          <MapIcon className="h-3 w-3" />
          Mapa
        </button>
        <button
          type="button"
          onClick={() => setMapTypeId('hybrid')}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            mapTypeId === 'hybrid'
              ? 'bg-[#0F2942] text-white'
              : 'text-[#475569] hover:text-[#0F2942]'
          }`}
        >
          <Layers className="h-3 w-3" />
          Satélite
        </button>
      </div>
    </div>
  );
};
