import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import type { VistaClienteParcelaMapa } from '../../domain';
import type { AreaUnit } from '../../types/domain';
import { formatArea } from '../../utils/geodesy';
import { GMP_ATTRIBUTION_IDS, GMP_DEFAULT_MAP_ID } from '../../utils/googleMaps';

interface GooglePortalParcelasMapProps {
  parcelas: VistaClienteParcelaMapa[];
  areaUnit: AreaUnit;
  baseMode: 'satelite' | 'calle';
}

const PortalParcelasController: React.FC<{
  parcelas: VistaClienteParcelaMapa[];
  baseMode: 'satelite' | 'calle';
  onSelectParcela: (
    parcela: VistaClienteParcelaMapa,
    position: google.maps.LatLngLiteral
  ) => void;
}> = ({ parcelas, baseMode, onSelectParcela }) => {
  const map = useMap();
  const polysRef = useRef<google.maps.Polygon[]>([]);
  const onSelectRef = useRef(onSelectParcela);
  onSelectRef.current = onSelectParcela;

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    polysRef.current.forEach((p) => p.setMap(null));
    polysRef.current = [];

    const bounds = new google.maps.LatLngBounds();
    let hasPoint = false;

    for (const parcela of parcelas) {
      for (const ring of parcela.poligonos) {
        if (ring.length < 3) continue;
        const path = ring.map((pt) => {
          bounds.extend({ lat: pt.lat, lng: pt.lon });
          hasPoint = true;
          return { lat: pt.lat, lng: pt.lon };
        });
        const poly = new google.maps.Polygon({
          paths: path,
          strokeColor: baseMode === 'satelite' ? '#38BDF8' : '#0284C7',
          strokeWeight: 2.5,
          fillColor: '#0284C7',
          fillOpacity: baseMode === 'satelite' ? 0.24 : 0.18,
          map,
        });
        poly.addListener('click', (e: google.maps.PolyMouseEvent) => {
          if (e.latLng) {
            onSelectRef.current(parcela, {
              lat: e.latLng.lat(),
              lng: e.latLng.lng(),
            });
          }
        });
        polysRef.current.push(poly);
      }

      if (parcela.poligonos.length === 0 && parcela.centroid) {
        bounds.extend({
          lat: parcela.centroid.lat,
          lng: parcela.centroid.lon,
        });
        hasPoint = true;
      }
    }

    if (hasPoint) {
      map.fitBounds(bounds, 24);
    }

    return () => {
      polysRef.current.forEach((p) => p.setMap(null));
      polysRef.current = [];
    };
  }, [map, parcelas, baseMode]);

  return null;
};

export const GooglePortalParcelasMap: React.FC<GooglePortalParcelasMapProps> = ({
  parcelas,
  areaUnit,
  baseMode,
}) => {
  const [selectedInfo, setSelectedInfo] = useState<{
    parcela: VistaClienteParcelaMapa;
    position: google.maps.LatLngLiteral;
  } | null>(null);

  const firstCenter = parcelas[0]?.centroid ?? { lat: 18.4861, lon: -69.9312 };

  return (
    <GoogleMap
      mapId={GMP_DEFAULT_MAP_ID}
      defaultCenter={{ lat: firstCenter.lat, lng: firstCenter.lon }}
      defaultZoom={15}
      mapTypeId={baseMode === 'satelite' ? 'hybrid' : 'roadmap'}
      gestureHandling="greedy"
      streetViewControl={false}
      fullscreenControl={false}
      mapTypeControl={false}
      style={{ width: '100%', height: '100%' }}
      internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
      onClick={() => setSelectedInfo(null)}
    >
      <PortalParcelasController
        parcelas={parcelas}
        baseMode={baseMode}
        onSelectParcela={(parcela, position) =>
          setSelectedInfo({ parcela, position })
        }
      />

      {parcelas
        .filter((p) => p.poligonos.length === 0 && p.centroid)
        .map((p) => (
          <AdvancedMarker
            key={p.id}
            position={{ lat: p.centroid.lat, lng: p.centroid.lon }}
            title={`${p.codigoParcela} — ${p.nombre}`}
            onClick={() =>
              setSelectedInfo({
                parcela: p,
                position: { lat: p.centroid.lat, lng: p.centroid.lon },
              })
            }
          >
            <div className="h-4 w-4 rounded-full border-2 border-[#0F2942] bg-[#38BDF8] shadow cursor-pointer" />
          </AdvancedMarker>
        ))}

      {selectedInfo && (
        <InfoWindow
          position={selectedInfo.position}
          onCloseClick={() => setSelectedInfo(null)}
        >
          <div className="font-sans text-xs leading-snug pr-2">
            <div className="font-bold text-[#0F2942]">
              {selectedInfo.parcela.codigoParcela} — {selectedInfo.parcela.nombre}
            </div>
            <div className="text-[#475569]">
              {selectedInfo.parcela.provincia} ·{' '}
              {formatArea(selectedInfo.parcela.totalAreaM2, areaUnit)}
            </div>
          </div>
        </InfoWindow>
      )}
    </GoogleMap>
  );
};
