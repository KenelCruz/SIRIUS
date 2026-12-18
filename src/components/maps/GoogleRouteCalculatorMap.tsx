import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type { GeoPoint, KmzFeature } from '../../types/geodesy';
import { formatArea, formatPerimeter } from '../../utils/geodesy';
import {
  dispatchGmpQuotaIfNeeded,
  GMP_ATTRIBUTION_IDS,
  GMP_DEFAULT_MAP_ID,
} from '../../utils/googleMaps';

export interface GoogleRouteCalcSummary {
  id: 'economica' | 'rapida';
  distanceOneWayKm: number;
  durationMin: number;
}

interface GoogleRouteCalculatorMapProps {
  features: KmzFeature[];
  centroid: GeoPoint;
  parcelTitle: string;
  manualAreaM2: number;
  perimeterM: number;
  visualizerFocus: 'poligono' | 'ruta';
  mapTypeId: 'roadmap' | 'hybrid' | 'terrain';
  selectedRouteId: 'economica' | 'rapida';
  originPoint: {
    lat: number;
    lon: number;
    label: string;
    source: 'empresa' | 'calle' | 'pin';
  };
  isPickingOriginPin: boolean;
  recenterSignal: number;
  onPickOrigin: (lat: number, lon: number) => void;
  onGoogleRoutesComputed?: (routes: GoogleRouteCalcSummary[]) => void;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

const RouteCalcController: React.FC<{
  features: KmzFeature[];
  centroid: GeoPoint;
  visualizerFocus: 'poligono' | 'ruta';
  selectedRouteId: 'economica' | 'rapida';
  originPoint: { lat: number; lon: number };
  recenterSignal: number;
  onSelectFeature: (feat: KmzFeature, position: google.maps.LatLngLiteral) => void;
  onGoogleRoutesComputed?: (routes: GoogleRouteCalcSummary[]) => void;
}> = ({
  features,
  centroid,
  visualizerFocus,
  selectedRouteId,
  originPoint,
  recenterSignal,
  onSelectFeature,
  onGoogleRoutesComputed,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const parcelOverlaysRef = useRef<Array<google.maps.Polygon | google.maps.Polyline>>([]);
  const routePolylinesRef = useRef<Array<{ id: 'economica' | 'rapida'; polylines: google.maps.Polyline[] }>>([]);
  const parcelBoundsRef = useRef<google.maps.LatLngBounds | null>(null);
  const routeViewportRef = useRef<google.maps.LatLngBounds | null>(null);

  const lastRouteKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const onSelectRef = useRef(onSelectFeature);
  const onComputedRef = useRef(onGoogleRoutesComputed);
  onSelectRef.current = onSelectFeature;
  onComputedRef.current = onGoogleRoutesComputed;

  const fitToFocus = (focus: 'poligono' | 'ruta') => {
    if (!map || typeof google === 'undefined') return;
    if (focus === 'poligono') {
      if (parcelBoundsRef.current && !parcelBoundsRef.current.isEmpty()) {
        map.fitBounds(parcelBoundsRef.current, 44);
      } else {
        map.setCenter({ lat: centroid.lat, lng: centroid.lon });
        map.setZoom(16);
      }
      return;
    }

    const combined = new google.maps.LatLngBounds();
    combined.extend({ lat: originPoint.lat, lng: originPoint.lon });
    combined.extend({ lat: centroid.lat, lng: centroid.lon });
    if (routeViewportRef.current) {
      combined.union(routeViewportRef.current);
    }
    if (parcelBoundsRef.current) {
      combined.union(parcelBoundsRef.current);
    }
    map.fitBounds(combined, 36);
  };

  // Parcel geometries
  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    parcelOverlaysRef.current.forEach((o) => o.setMap(null));
    parcelOverlaysRef.current = [];
    const pBounds = new google.maps.LatLngBounds();
    let hasGeo = false;

    features.forEach((feat) => {
      if (feat.geometryType === 'Polygon' && feat.points.length >= 3) {
        hasGeo = true;
        const path = feat.points.map((p) => {
          pBounds.extend({ lat: p.lat, lng: p.lon });
          return { lat: p.lat, lng: p.lon };
        });
        const poly = new google.maps.Polygon({
          paths: path,
          strokeColor: '#0284C7',
          strokeWeight: 3,
          strokeOpacity: 0.95,
          fillColor: '#0284C7',
          fillOpacity: visualizerFocus === 'poligono' ? 0.26 : 0.22,
          zIndex: 10,
          map,
        });
        poly.addListener('click', (e: google.maps.PolyMouseEvent) => {
          if (e.latLng) {
            onSelectRef.current(feat, {
              lat: e.latLng.lat(),
              lng: e.latLng.lng(),
            });
          }
        });
        parcelOverlaysRef.current.push(poly);
      } else if (feat.geometryType === 'LineString' && feat.points.length >= 2) {
        hasGeo = true;
        const path = feat.points.map((p) => {
          pBounds.extend({ lat: p.lat, lng: p.lon });
          return { lat: p.lat, lng: p.lon };
        });
        const line = new google.maps.Polyline({
          path,
          strokeColor: '#0284C7',
          strokeWeight: 3.5,
          strokeOpacity: 0.95,
          zIndex: 10,
          map,
        });
        line.addListener('click', (e: google.maps.PolyMouseEvent) => {
          if (e.latLng) {
            onSelectRef.current(feat, {
              lat: e.latLng.lat(),
              lng: e.latLng.lng(),
            });
          }
        });
        parcelOverlaysRef.current.push(line);
      }
    });

    parcelBoundsRef.current = hasGeo ? pBounds : null;
    if (visualizerFocus === 'poligono') {
      fitToFocus('poligono');
    }

    return () => {
      parcelOverlaysRef.current.forEach((o) => o.setMap(null));
      parcelOverlaysRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, features, centroid.lat, centroid.lon, visualizerFocus]);

  // Routes computation (Route.computeRoutes)
  const originKey = `${originPoint.lat.toFixed(5)},${originPoint.lon.toFixed(5)}`;
  const destKey = `${centroid.lat.toFixed(5)},${centroid.lon.toFixed(5)}`;

  useEffect(() => {
    if (!routesLib || !map) return;

    const reqKey = `${originKey}->${destKey}`;
    if (lastRouteKeyRef.current === reqKey) {
      routePolylinesRef.current.forEach((entry) => {
        const isSel = entry.id === selectedRouteId;
        entry.polylines.forEach((p) => {
          p.setOptions({
            strokeColor: isSel ? '#D97706' : '#475569',
            strokeWeight: isSel ? 5 : 3.5,
            strokeOpacity: isSel ? 0.95 : 0.6,
            zIndex: isSel ? 8 : 4,
          });
          p.setMap(visualizerFocus === 'ruta' ? map : null);
        });
      });
      if (visualizerFocus === 'ruta') {
        fitToFocus('ruta');
      }
      return;
    }

    let cancelled = false;
    const reuse = inFlightRef.current?.key === reqKey;
    let activePromise: ComputeRoutesPromise;

    if (reuse && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      routePolylinesRef.current.forEach((entry) =>
        entry.polylines.forEach((p) => p.setMap(null))
      );
      routePolylinesRef.current = [];
      lastRouteKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originPoint.lat, lng: originPoint.lon },
        destination: { lat: centroid.lat, lng: centroid.lon },
        travelMode: 'DRIVING',
        computeAlternativeRoutes: true,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: reqKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === reqKey) {
          inFlightRef.current = null;
        }
        lastRouteKeyRef.current = reqKey;
        if (!routes || routes.length === 0) return;

        const summaries: GoogleRouteCalcSummary[] = [];
        const entries: Array<{ id: 'economica' | 'rapida'; polylines: google.maps.Polyline[] }> = [];
        const ids: Array<'economica' | 'rapida'> = ['economica', 'rapida'];

        routes.slice(0, 2).forEach((route, idx) => {
          const id = ids[idx] ?? 'rapida';
          const isSel = id === selectedRouteId;
          const polys = route.createPolylines();
          polys.forEach((p: google.maps.Polyline) => {
            p.setOptions({
              strokeColor: isSel ? '#D97706' : '#475569',
              strokeWeight: isSel ? 5 : 3.5,
              strokeOpacity: isSel ? 0.95 : 0.6,
              zIndex: isSel ? 8 : 4,
            });
            p.setMap(visualizerFocus === 'ruta' ? map : null);
          });
          entries.push({ id, polylines: polys });
          if (idx === 0 && route.viewport) {
            routeViewportRef.current = route.viewport;
          }
          summaries.push({
            id,
            distanceOneWayKm: Number(((route.distanceMeters ?? 0) / 1000).toFixed(1)),
            durationMin: Math.max(1, Math.round((route.durationMillis ?? 0) / 60000)),
          });
        });

        routePolylinesRef.current = entries;
        if (summaries.length > 0) {
          onComputedRef.current?.(summaries);
        }
        if (visualizerFocus === 'ruta') {
          fitToFocus('ruta');
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === reqKey) {
          inFlightRef.current = null;
        }
        lastRouteKeyRef.current = reqKey;
        dispatchGmpQuotaIfNeeded(err);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routesLib, map, originKey, destKey, visualizerFocus, selectedRouteId]);

  useEffect(() => {
    if (recenterSignal > 0) {
      fitToFocus(visualizerFocus);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  useEffect(() => {
    return () => {
      parcelOverlaysRef.current.forEach((o) => o.setMap(null));
      parcelOverlaysRef.current = [];
      routePolylinesRef.current.forEach((e) =>
        e.polylines.forEach((p) => p.setMap(null))
      );
      routePolylinesRef.current = [];
    };
  }, []);

  return null;
};

const OriginDraggableMarker: React.FC<{
  originPoint: { lat: number; lon: number; label: string; source: 'empresa' | 'calle' | 'pin' };
  onDragOrigin: (lat: number, lon: number) => void;
}> = ({ originPoint, onDragOrigin }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: originPoint.lat, lng: originPoint.lon }}
        draggable={true}
        zIndex={90}
        title="Punto de partida (A)"
        onClick={() => setOpen(true)}
        onDragEnd={(ev) => {
          if (ev.latLng) {
            onDragOrigin(ev.latLng.lat(), ev.latLng.lng());
          }
        }}
      >
        <div className="flex h-7 w-7 items-center justify-center rounded-full border-[2.5px] border-white bg-[#0284C7] font-mono text-[11px] font-bold text-white shadow-md cursor-grab">
          A
        </div>
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)}>
          <div className="font-sans text-xs space-y-0.5 pr-2">
            <div className="font-bold text-[#0F2942]">
              Punto de Partida (
              {originPoint.source === 'empresa'
                ? 'Base'
                : originPoint.source === 'calle'
                ? 'Calle'
                : 'Pin mapa'}
              )
            </div>
            <div className="text-[#334155]">{originPoint.label}</div>
            <div className="text-[11px] text-[#475569]">
              Arrastra este pin para mover el origen
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const GoogleRouteCalculatorMap: React.FC<GoogleRouteCalculatorMapProps> = ({
  features,
  centroid,
  parcelTitle,
  manualAreaM2,
  perimeterM,
  visualizerFocus,
  mapTypeId,
  selectedRouteId,
  originPoint,
  isPickingOriginPin,
  recenterSignal,
  onPickOrigin,
  onGoogleRoutesComputed,
}) => {
  const [featureInfo, setFeatureInfo] = useState<{
    feature: KmzFeature;
    position: google.maps.LatLngLiteral;
  } | null>(null);

  const primaryFeature = features[0];
  const vertices =
    visualizerFocus === 'poligono' && primaryFeature
      ? primaryFeature.points.filter((pt, vIdx) => {
          if (primaryFeature.geometryType !== 'Polygon') return true;
          const first = primaryFeature.points[0];
          const isClosingDuplicate =
            vIdx === primaryFeature.points.length - 1 &&
            primaryFeature.points.length > 3 &&
            Math.abs(pt.lat - first.lat) < 1e-6 &&
            Math.abs(pt.lon - first.lon) < 1e-6;
          return !isClosingDuplicate;
        })
      : [];

  return (
    <div
      className={`w-full h-full ${isPickingOriginPin ? 'cursor-crosshair' : ''}`}
    >
      <GoogleMap
        mapId={GMP_DEFAULT_MAP_ID}
        defaultCenter={{ lat: centroid.lat, lng: centroid.lon }}
        defaultZoom={15}
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        streetViewControl={false}
        fullscreenControl={false}
        mapTypeControl={false}
        style={{ width: '100%', height: '100%' }}
        internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
        onClick={(ev) => {
          setFeatureInfo(null);
          if (isPickingOriginPin && ev.detail.latLng) {
            onPickOrigin(ev.detail.latLng.lat, ev.detail.latLng.lng);
          }
        }}
      >
        <RouteCalcController
          features={features}
          centroid={centroid}
          visualizerFocus={visualizerFocus}
          selectedRouteId={selectedRouteId}
          originPoint={originPoint}
          recenterSignal={recenterSignal}
          onSelectFeature={(feature, position) =>
            setFeatureInfo({ feature, position })
          }
          onGoogleRoutesComputed={onGoogleRoutesComputed}
        />

        {vertices.map((pt, idx) => (
          <AdvancedMarker
            key={`${pt.lat}-${pt.lon}-${idx}`}
            position={{ lat: pt.lat, lng: pt.lon }}
            zIndex={30}
            title={`V${idx + 1}`}
          >
            <div className="relative flex items-center justify-center">
              {vertices.length <= 16 && (
                <span className="absolute -top-4 left-1/2 -translate-x-1/2 rounded bg-white/95 px-1 font-mono text-[9px] font-bold text-[#0F2942] shadow-sm">
                  V{idx + 1}
                </span>
              )}
              <div className="h-2.5 w-2.5 rounded-full border-2 border-[#0F2942] bg-white shadow" />
            </div>
          </AdvancedMarker>
        ))}

        {visualizerFocus === 'ruta' && (
          <>
            <OriginDraggableMarker
              originPoint={originPoint}
              onDragOrigin={onPickOrigin}
            />
            <AdvancedMarker
              position={{ lat: centroid.lat, lng: centroid.lon }}
              zIndex={80}
              title={`Destino: ${parcelTitle}`}
            >
              <div className="h-4 w-4 rounded-full border-2 border-white bg-[#D97706] shadow-md" />
            </AdvancedMarker>
          </>
        )}

        {featureInfo && (
          <InfoWindow
            position={featureInfo.position}
            onCloseClick={() => setFeatureInfo(null)}
            maxWidth={220}
          >
            <div className="font-sans text-xs space-y-1 pr-2">
              <div className="font-bold text-[#0F2942]">
                {featureInfo.feature.name}
              </div>
              <div>
                <strong>Área:</strong>{' '}
                {formatArea(featureInfo.feature.areaM2 || manualAreaM2, 'm2')} (
                {formatArea(featureInfo.feature.areaM2 || manualAreaM2, 'tareas')})
              </div>
              <div>
                <strong>Perímetro:</strong>{' '}
                {formatPerimeter(featureInfo.feature.perimeterM || perimeterM)}
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
};
