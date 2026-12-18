import React, { useEffect, useRef } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import { GMP_ATTRIBUTION_IDS, GMP_DEFAULT_MAP_ID } from '../../utils/googleMaps';

interface GoogleOriginPinMapProps {
  originLat: number;
  originLon: number;
  destLat?: number;
  destLon?: number;
  fallbackRouteCoords?: [number, number][];
  onPickCoords: (lat: number, lon: number) => void;
}

const OriginPinRouteController: React.FC<{
  originLat: number;
  originLon: number;
  destLat?: number;
  destLon?: number;
}> = ({ originLat, originLon, destLat, destLon }) => {
  const map = useMap();
  const lineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    lineRef.current?.setMap(null);
    lineRef.current = null;

    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: originLat, lng: originLon });

    if (
      typeof destLat === 'number' &&
      typeof destLon === 'number' &&
      Number.isFinite(destLat) &&
      Number.isFinite(destLon)
    ) {
      bounds.extend({ lat: destLat, lng: destLon });
      lineRef.current = new google.maps.Polyline({
        path: [
          { lat: originLat, lng: originLon },
          { lat: destLat, lng: destLon },
        ],
        strokeColor: '#D97706',
        strokeWeight: 3.5,
        strokeOpacity: 0.85,
        map,
      });
    }

    map.fitBounds(bounds, 24);
    return () => {
      lineRef.current?.setMap(null);
      lineRef.current = null;
    };
  }, [map, originLat, originLon, destLat, destLon]);

  return null;
};

export const GoogleOriginPinMap: React.FC<GoogleOriginPinMapProps> = ({
  originLat,
  originLon,
  destLat,
  destLon,
  onPickCoords,
}) => {
  return (
    <GoogleMap
      mapId={GMP_DEFAULT_MAP_ID}
      defaultCenter={{ lat: originLat, lng: originLon }}
      defaultZoom={11}
      gestureHandling="greedy"
      streetViewControl={false}
      fullscreenControl={false}
      mapTypeControl={false}
      style={{ width: '100%', height: '100%' }}
      internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
      onClick={(ev) => {
        if (ev.detail.latLng) {
          onPickCoords(ev.detail.latLng.lat, ev.detail.latLng.lng);
        }
      }}
    >
      <OriginPinRouteController
        originLat={originLat}
        originLon={originLon}
        destLat={destLat}
        destLon={destLon}
      />

      <AdvancedMarker
        position={{ lat: originLat, lng: originLon }}
        draggable={true}
        title="Punto de partida (A)"
        onDragEnd={(ev) => {
          if (ev.latLng) {
            onPickCoords(ev.latLng.lat(), ev.latLng.lng());
          }
        }}
      >
        <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#0284C7] font-mono text-[10px] font-bold text-white shadow cursor-grab">
          A
        </div>
      </AdvancedMarker>

      {typeof destLat === 'number' &&
        typeof destLon === 'number' &&
        Number.isFinite(destLat) &&
        Number.isFinite(destLon) && (
          <AdvancedMarker
            position={{ lat: destLat, lng: destLon }}
            title="Destino parcela"
          >
            <div className="h-3.5 w-3.5 rounded-full border-2 border-white bg-[#D97706] shadow" />
          </AdvancedMarker>
        )}
    </GoogleMap>
  );
};
