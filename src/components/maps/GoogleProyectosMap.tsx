import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import { Layers, Map as MapIcon } from 'lucide-react';
import type { AreaUnit, Ruta } from '../../types/domain';
import { formatArea, formatRD } from '../../utils/geodesy';
import { SANTO_DOMINGO_ORIGIN } from '../../utils/routingEngine';
import { GMP_ATTRIBUTION_IDS, GMP_DEFAULT_MAP_ID } from '../../utils/googleMaps';

export interface GoogleProyectoPinItem {
  proyectoId: string;
  codigoContrato: string;
  rutasProy: Ruta[];
  lat: number;
  lon: number;
  totalAreaM2: number;
  valorContratoRD: number;
}

interface GoogleProyectosMapProps {
  items: GoogleProyectoPinItem[];
  selectedProyectoId: string;
  canViewFinances: boolean;
  moneda: string;
  areaUnit: AreaUnit;
  focusRequest: { proyectoId: string; nonce: number } | null;
  onSelectProyecto: (proyectoId: string) => void;
}

const ProyectosOverlayController: React.FC<{
  items: GoogleProyectoPinItem[];
  selectedProyectoId: string;
  focusRequest: { proyectoId: string; nonce: number } | null;
  onSelectProyecto: (proyectoId: string) => void;
}> = ({ items, selectedProyectoId, focusRequest, onSelectProyecto }) => {
  const map = useMap();
  const overlaysRef = useRef<Array<google.maps.Polygon | google.maps.Polyline>>([]);
  const lastBoundsKeyRef = useRef<string>('');
  const onSelectRef = useRef(onSelectProyecto);
  onSelectRef.current = onSelectProyecto;

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    overlaysRef.current.forEach((o) => o.setMap(null));
    overlaysRef.current = [];

    const bounds = new google.maps.LatLngBounds();
    let hasPoint = false;

    items.forEach((proj) => {
      const isSelected = proj.proyectoId === selectedProyectoId;
      bounds.extend({ lat: proj.lat, lng: proj.lon });
      hasPoint = true;

      proj.rutasProy.forEach((ruta) => {
        ruta.features.forEach((feat) => {
          if (feat.geometryType === 'Polygon' && feat.points.length >= 3) {
            const poly = new google.maps.Polygon({
              paths: feat.points.map((p) => ({ lat: p.lat, lng: p.lon })),
              strokeColor: isSelected ? '#0284C7' : '#0F2942',
              strokeWeight: isSelected ? 3 : 1.5,
              strokeOpacity: 0.9,
              fillColor: isSelected ? '#0284C7' : '#64748B',
              fillOpacity: isSelected ? 0.28 : 0.12,
              map,
            });
            poly.addListener('click', () =>
              onSelectRef.current(proj.proyectoId)
            );
            overlaysRef.current.push(poly);
          } else if (
            feat.geometryType === 'LineString' &&
            feat.points.length >= 2
          ) {
            const line = new google.maps.Polyline({
              path: feat.points.map((p) => ({ lat: p.lat, lng: p.lon })),
              strokeColor: isSelected ? '#0284C7' : '#0F2942',
              strokeWeight: isSelected ? 3.5 : 2,
              strokeOpacity: isSelected ? 0.95 : 0.6,
              map,
            });
            line.addListener('click', () =>
              onSelectRef.current(proj.proyectoId)
            );
            overlaysRef.current.push(line);
          }
        });
      });
    });

    const boundsKey = items.map((i) => i.proyectoId).join(',');
    if (hasPoint && boundsKey !== lastBoundsKeyRef.current) {
      lastBoundsKeyRef.current = boundsKey;
      map.fitBounds(bounds, 48);
    }

    return () => {
      overlaysRef.current.forEach((o) => o.setMap(null));
      overlaysRef.current = [];
    };
  }, [map, items, selectedProyectoId]);

  useEffect(() => {
    if (!map || !focusRequest || typeof google === 'undefined') return;
    const geo = items.find((i) => i.proyectoId === focusRequest.proyectoId);
    if (!geo) return;

    const pts = geo.rutasProy.flatMap((r) =>
      r.features.flatMap((f) => f.points.map((p) => ({ lat: p.lat, lng: p.lon })))
    );
    if (pts.length >= 2) {
      const b = new google.maps.LatLngBounds();
      pts.forEach((pt) => b.extend(pt));
      const ne = b.getNorthEast();
      const sw = b.getSouthWest();
      if (
        Math.abs(ne.lat() - sw.lat()) >= 1e-6 ||
        Math.abs(ne.lng() - sw.lng()) >= 1e-6
      ) {
        map.fitBounds(b, 56);
        return;
      }
    }
    map.panTo({ lat: geo.lat, lng: geo.lon });
    map.setZoom(14);
  }, [map, focusRequest, items]);

  return null;
};

export const GoogleProyectosMap: React.FC<GoogleProyectosMapProps> = ({
  items,
  selectedProyectoId,
  canViewFinances,
  moneda,
  areaUnit,
  focusRequest,
  onSelectProyecto,
}) => {
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');

  return (
    <div className="relative h-full w-full min-h-[300px] sm:min-h-[440px]">
      <GoogleMap
        mapId={GMP_DEFAULT_MAP_ID}
        defaultCenter={{
          lat: SANTO_DOMINGO_ORIGIN.lat,
          lng: SANTO_DOMINGO_ORIGIN.lon,
        }}
        defaultZoom={8}
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        streetViewControl={false}
        fullscreenControl={false}
        mapTypeControl={false}
        style={{ width: '100%', height: '100%', minHeight: 'inherit' }}
        internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
      >
        <ProyectosOverlayController
          items={items}
          selectedProyectoId={selectedProyectoId}
          focusRequest={focusRequest}
          onSelectProyecto={onSelectProyecto}
        />

        {items.map((proj) => {
          const isSelected = proj.proyectoId === selectedProyectoId;
          const valorTexto = canViewFinances
            ? formatRD(proj.valorContratoRD, moneda).replace('.00', '')
            : formatArea(proj.totalAreaM2, areaUnit);

          return (
            <AdvancedMarker
              key={proj.proyectoId}
              position={{ lat: proj.lat, lng: proj.lon }}
              zIndex={isSelected ? 50 : 10}
              title={proj.codigoContrato}
              onClick={() => onSelectProyecto(proj.proyectoId)}
            >
              <div className="flex flex-col items-center cursor-pointer select-none -translate-y-1">
                <div
                  className="flex items-center gap-2 rounded-xl border px-2.5 py-1.5 shadow-lg whitespace-nowrap"
                  style={{
                    backgroundColor: isSelected ? '#0F2942' : '#FFFFFF',
                    color: isSelected ? '#FFFFFF' : '#0F2942',
                    borderColor: isSelected ? '#0284C7' : '#CBD5E1',
                  }}
                >
                  <div
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-bold"
                    style={{
                      backgroundColor: isSelected ? '#0284C7' : '#EFF6FF',
                      color: isSelected ? '#FFFFFF' : '#0284C7',
                    }}
                  >
                    {proj.rutasProy.length}R
                  </div>
                  <div className="leading-tight text-left">
                    <div className="text-[11px] font-bold max-w-[140px] truncate">
                      {proj.codigoContrato}
                    </div>
                    <div
                      className="font-mono text-[10px] font-bold"
                      style={{ color: isSelected ? '#7DD3FC' : '#0284C7' }}
                    >
                      {valorTexto}
                    </div>
                  </div>
                </div>
                <div
                  className="mt-1 h-2.5 w-2.5 rounded-full border-2 border-white shadow"
                  style={{
                    backgroundColor: isSelected ? '#0284C7' : '#0F2942',
                  }}
                />
              </div>
            </AdvancedMarker>
          );
        })}
      </GoogleMap>

      <div className="absolute top-3 right-3 z-10 inline-flex rounded-xl border border-slate-200 bg-white/95 backdrop-blur p-1 shadow-md">
        <button
          type="button"
          onClick={() => setMapTypeId('roadmap')}
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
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
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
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
