import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Download, Layers, MapPin, Ruler } from 'lucide-react';
import {
  generarGeoJsonParcelas,
  generarKmlParcelas,
  type VistaClienteParcelaMapa,
} from '../domain';
import type { AreaUnit } from '../types/domain';
import { formatArea, formatPerimeter } from '../utils/geodesy';
import { useGoogleMapsEnabled } from '../utils/googleMaps';
import { GooglePortalParcelasMap } from './maps/GooglePortalParcelasMap';

export { generarGeoJsonParcelas, generarKmlParcelas };

interface PortalParcelasMapProps {
  parcelas: VistaClienteParcelaMapa[];
  codigoContrato: string;
}

function triggerTextDownload(content: string, mimeType: string, fileName: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const PortalParcelasMap: React.FC<PortalParcelasMapProps> = ({
  parcelas,
  codigoContrato,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayRef = useRef<L.FeatureGroup | null>(null);

  const canUseGoogleMaps = useGoogleMapsEnabled(true);
  const [selectedId, setSelectedId] = useState<string>('ALL');
  const [areaUnit, setAreaUnit] = useState<AreaUnit>('tareas');
  const [baseMode, setBaseMode] = useState<'satelite' | 'calle'>('satelite');

  const parcelasActivas = useMemo(
    () =>
      selectedId === 'ALL'
        ? parcelas
        : parcelas.filter((p) => p.id === selectedId),
    [parcelas, selectedId]
  );

  const areaTotal = useMemo(
    () => parcelasActivas.reduce((acc, p) => acc + p.totalAreaM2, 0),
    [parcelasActivas]
  );
  const perimetroTotal = useMemo(
    () => parcelasActivas.reduce((acc, p) => acc + p.totalPerimeterM, 0),
    [parcelasActivas]
  );

  useEffect(() => {
    if (canUseGoogleMaps) return;
    const container = mapContainerRef.current;
    if (!container || parcelas.length === 0) return;

    const firstCenter = parcelas[0].centroid;
    const map = L.map(container, {
      center: [firstCenter.lat, firstCenter.lon],
      zoom: 15,
      zoomControl: true,
    });
    mapRef.current = map;

    const overlay = L.featureGroup().addTo(map);
    overlayRef.current = overlay;

    let rafId = 0;
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (rafId) window.cancelAnimationFrame(rafId);
            rafId = window.requestAnimationFrame(() => {
              rafId = 0;
              map.invalidateSize({ animate: false });
            });
          })
        : null;
    ro?.observe(container);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayRef.current = null;
    };
  }, [parcelas, canUseGoogleMaps]);

  useEffect(() => {
    if (canUseGoogleMaps) return;
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const layer =
      baseMode === 'satelite'
        ? L.tileLayer(
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            {
              attribution: 'Esri World Imagery',
              maxZoom: 19,
            }
          )
        : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
            maxZoom: 19,
          });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [baseMode, canUseGoogleMaps]);

  useEffect(() => {
    if (canUseGoogleMaps) return;
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !overlay) return;

    overlay.clearLayers();
    const bounds = L.latLngBounds([]);

    for (const p of parcelasActivas) {
      for (const ring of p.poligonos) {
        if (ring.length < 3) continue;
        const latLngs = ring.map((pt) => [pt.lat, pt.lon] as [number, number]);
        const poly = L.polygon(latLngs, {
          color: baseMode === 'satelite' ? '#38BDF8' : '#0284C7',
          weight: 2.5,
          fillColor: '#0284C7',
          fillOpacity: baseMode === 'satelite' ? 0.22 : 0.18,
        }).addTo(overlay);

        poly.bindPopup(
          `<div style="font-size:12px;line-height:1.4">
            <strong>${p.codigoParcela} — ${p.nombre}</strong><br/>
            <span>${p.provincia} · ${formatArea(p.totalAreaM2, areaUnit)}</span>
          </div>`
        );

        for (const ll of latLngs) bounds.extend(ll);
      }

      if (p.poligonos.length === 0 && p.centroid) {
        L.circleMarker([p.centroid.lat, p.centroid.lon], {
          radius: 7,
          color: '#0F2942',
          fillColor: '#38BDF8',
          fillOpacity: 0.9,
          weight: 2,
        }).addTo(overlay);
        bounds.extend([p.centroid.lat, p.centroid.lon]);
      }
    }

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 17 });
    }
  }, [parcelasActivas, baseMode, areaUnit, canUseGoogleMaps]);

  const cleanCode = (codigoContrato || 'parcelas')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .slice(0, 35);

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs">
      <div className="border-b border-slate-200/80 bg-[#F8FAFC] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#0284C7] shrink-0" />
            <h2 className="text-sm font-bold text-[#0F2942]">
              Mapa interactivo y polígonos ({parcelas.length})
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-[#475569] font-mono tabular-nums">
            Superficie: <strong className="text-[#0F2942]">{formatArea(areaTotal, areaUnit)}</strong>
            {' · '}Perímetro: <strong className="text-[#0F2942]">{formatPerimeter(perimetroTotal)}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
            {(['tareas', 'ha', 'm2'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setAreaUnit(u)}
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  areaUnit === u
                    ? 'bg-[#0F2942] text-white'
                    : 'text-[#475569] hover:text-[#0F2942]'
                }`}
              >
                {u === 'm2' ? 'm²' : u === 'ha' ? 'ha' : 'Tareas'}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setBaseMode('satelite')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition-colors ${
                baseMode === 'satelite'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <Layers className="h-3 w-3" />
              Satélite
            </button>
            <button
              type="button"
              onClick={() => setBaseMode('calle')}
              className={`rounded-lg px-2.5 py-1 transition-colors ${
                baseMode === 'calle'
                  ? 'bg-[#0284C7] text-white'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              Mapa
            </button>
          </div>
        </div>
      </div>

      {parcelas.length > 1 && (
        <div className="border-b border-slate-100 bg-white px-4 sm:px-5 py-2.5 flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSelectedId('ALL')}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              selectedId === 'ALL'
                ? 'border-[#0F2942] bg-[#0F2942] text-white'
                : 'border-slate-200 bg-[#F8FAFC] text-[#475569] hover:text-[#0F2942]'
            }`}
          >
            Todas ({parcelas.length})
          </button>
          {parcelas.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono font-semibold transition-colors ${
                selectedId === p.id
                  ? 'border-[#0284C7] bg-sky-50 text-[#0369A1]'
                  : 'border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              {p.codigoParcela}
            </button>
          ))}
        </div>
      )}

      {canUseGoogleMaps ? (
        <div
          className="h-[280px] sm:h-[340px] w-full bg-slate-100 z-0"
          aria-label="Mapa interactivo de parcelas del proyecto"
        >
          <GooglePortalParcelasMap
            parcelas={parcelasActivas}
            areaUnit={areaUnit}
            baseMode={baseMode}
          />
        </div>
      ) : (
        <div
          ref={mapContainerRef}
          className="h-[280px] sm:h-[340px] w-full bg-slate-100 z-0"
          aria-label="Mapa interactivo de parcelas del proyecto"
        />
      )}

      <div className="border-t border-slate-200/80 bg-[#F8FAFC] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-1.5 text-[11px] text-[#475569]">
          <Ruler className="h-3.5 w-3.5 text-[#0284C7]" />
          <span>Descarga la geometría oficial en formato estándar GIS/Google Earth:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                generarGeoJsonParcelas(parcelasActivas, codigoContrato),
                'application/geo+json;charset=utf-8',
                `${cleanCode || 'parcelas'}.geojson`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[36px]"
          >
            <Download className="h-3.5 w-3.5 text-[#0284C7]" />
            GeoJSON
          </button>
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                generarKmlParcelas(parcelasActivas, codigoContrato),
                'application/vnd.google-earth.kml+xml;charset=utf-8',
                `${cleanCode || 'parcelas'}.kml`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[36px]"
          >
            <Download className="h-3.5 w-3.5 text-[#0284C7]" />
            KML
          </button>
        </div>
      </div>
    </section>
  );
};
