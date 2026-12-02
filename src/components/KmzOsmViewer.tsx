import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Box,
  Compass,
  Download,
  LocateFixed,
  Maximize2,
  Map as MapIcon,
  Mountain,
  Grid,
} from 'lucide-react';
import type { AreaUnit, GeoPoint, KmzFeature } from '../types/geodesy';
import { formatArea, formatPerimeter } from '../utils/geodesy';
import { Kmz3dDioramaViewer } from './Kmz3dDioramaViewer';

type BaseLayerMode = '3d' | 'osm' | 'topo' | 'grid';

interface KmzOsmViewerProps {
  parcelCode: string;
  fileName: string;
  features: KmzFeature[];
  centroid: GeoPoint;
  totalAreaM2: number;
  totalPerimeterM: number;
  areaUnit: AreaUnit;
  onChangeAreaUnit: (unit: AreaUnit) => void;
  liveGpsPoint?: GeoPoint | null;
  onCaptureLiveGps?: () => void;
  isCapturingGps?: boolean;
  compact?: boolean;
  onDropFile?: (file: File) => void;
}

export const KmzOsmViewer: React.FC<KmzOsmViewerProps> = ({
  parcelCode,
  fileName,
  features,
  centroid,
  totalAreaM2,
  totalPerimeterM,
  areaUnit,
  onChangeAreaUnit,
  liveGpsPoint,
  onCaptureLiveGps,
  isCapturingGps = false,
  compact = false,
  onDropFile,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const vectorGroupRef = useRef<L.FeatureGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<BaseLayerMode>('3d');
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number>(0);
  const [isDragOver, setIsDragOver] = useState(false);

  const is2dMapActive = baseLayer !== '3d';
  const primaryFeature = features[0];
  const activeVertex =
    primaryFeature?.points[selectedVertexIdx] ?? primaryFeature?.points[0] ?? centroid;

  // Reset selected vertex cleanly when feature set changes
  useEffect(() => {
    setSelectedVertexIdx(0);
  }, [features]);

  // Initialize Leaflet map only when a 2D map mode ('osm' | 'topo' | 'grid') is active
  useEffect(() => {
    if (!is2dMapActive || !mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [centroid.lat, centroid.lon],
      zoom: 16,
      zoomControl: true,
      attributionControl: true,
    });

    const vectorGroup = L.featureGroup().addTo(map);
    mapRef.current = map;
    vectorGroupRef.current = vectorGroup;

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      vectorGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is2dMapActive]);

  // Switch OpenStreetMap / OpenTopoMap / Offline Grid base layer
  useEffect(() => {
    const map = mapRef.current;
    if (!is2dMapActive || !map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    if (baseLayer === 'osm') {
      tileLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
      tileLayerRef.current.bringToBack();
    } else if (baseLayer === 'topo') {
      tileLayerRef.current = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxNativeZoom: 17,
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap, SRTM | OpenTopoMap',
      }).addTo(map);
      tileLayerRef.current.bringToBack();
    }

    if (vectorGroupRef.current) {
      vectorGroupRef.current.bringToFront();
    }
    map.invalidateSize();
  }, [baseLayer, is2dMapActive]);

  // Render KMZ geometries, vertices, popups, and live GPS point on Leaflet 2D map
  useEffect(() => {
    const map = mapRef.current;
    const group = vectorGroupRef.current;
    if (!is2dMapActive || !map || !group) return;

    group.clearLayers();

    features.forEach((feature, fIdx) => {
      if (feature.geometryType === 'Polygon' && feature.points.length >= 3) {
        const latlngs: L.LatLngExpression[] = feature.points.map((p) => [p.lat, p.lon]);
        const poly = L.polygon(latlngs, {
          color: '#0284C7',
          weight: 3,
          opacity: 0.95,
          fillColor: '#0284C7',
          fillOpacity: 0.22,
        }).addTo(group);

        const attrRows = feature.attributes
          ? Object.entries(feature.attributes)
              .slice(0, 4)
              .map(([k, v]) => `<div><strong>${k}:</strong> ${v}</div>`)
              .join('')
          : '';

        poly.bindPopup(
          `<div style="font-family: Plus Jakarta Sans, sans-serif; font-size: 12px; min-width: 180px;">
            <div style="font-weight: 700; color: #0F2942; margin-bottom: 4px;">${feature.name}</div>
            <div><strong>Área:</strong> ${formatArea(feature.areaM2, areaUnit)}</div>
            <div><strong>Perímetro:</strong> ${formatPerimeter(feature.perimeterM)}</div>
            ${attrRows}
          </div>`
        );

        // Plot clickable vertex markers for primary polygon
        if (fIdx === 0) {
          feature.points.forEach((pt, vIdx) => {
            const first = feature.points[0];
            const isClosingDuplicate =
              vIdx === feature.points.length - 1 &&
              feature.points.length > 3 &&
              Math.abs(pt.lat - first.lat) < 1e-6 &&
              Math.abs(pt.lon - first.lon) < 1e-6;
            if (isClosingDuplicate) return;

            const isSelected = vIdx === selectedVertexIdx;
            const marker = L.circleMarker([pt.lat, pt.lon], {
              radius: isSelected ? 7 : 5,
              color: isSelected ? '#D97706' : '#0F2942',
              weight: 2,
              fillColor: isSelected ? '#FEF08A' : '#FFFFFF',
              fillOpacity: 1,
            }).addTo(group);

            marker.bindTooltip(`V${vIdx + 1}`, {
              permanent: !compact && feature.points.length <= 18,
              direction: 'top',
              offset: [0, -6],
              className: 'font-mono text-[10px] font-bold',
            });

            marker.on('click', () => {
              setSelectedVertexIdx(vIdx);
            });
          });
        }
      } else if (feature.geometryType === 'LineString' && feature.points.length >= 2) {
        const latlngs: L.LatLngExpression[] = feature.points.map((p) => [p.lat, p.lon]);
        const line = L.polyline(latlngs, {
          color: '#D97706',
          weight: 3.5,
        }).addTo(group);
        line.bindPopup(
          `<div style="font-size:12px;"><strong>${feature.name}</strong><br/>Longitud: ${formatPerimeter(
            feature.perimeterM
          )}</div>`
        );
        if (fIdx === 0) {
          feature.points.forEach((pt, vIdx) => {
            const isSelected = vIdx === selectedVertexIdx;
            const marker = L.circleMarker([pt.lat, pt.lon], {
              radius: isSelected ? 6 : 4,
              color: isSelected ? '#0F2942' : '#B45309',
              weight: 2,
              fillColor: isSelected ? '#FEF08A' : '#FFFFFF',
              fillOpacity: 1,
            }).addTo(group);
            if (!compact && feature.points.length <= 18) {
              marker.bindTooltip(`V${vIdx + 1}`, {
                permanent: true,
                direction: 'top',
                offset: [0, -5],
                className: 'font-mono text-[10px] font-bold',
              });
            }
            marker.on('click', () => {
              setSelectedVertexIdx(vIdx);
            });
          });
        }
      } else {
        feature.points.forEach((pt) => {
          const pin = L.circleMarker([pt.lat, pt.lon], {
            radius: 6,
            color: '#FFFFFF',
            weight: 2,
            fillColor: '#16A34A',
            fillOpacity: 1,
          }).addTo(group);
          pin.bindPopup(
            `<div style="font-size:12px;"><strong>${feature.name}</strong><br/>UTM 19N: ${pt.easting.toFixed(
              2
            )}E, ${pt.northing.toFixed(2)}N</div>`
          );
        });
      }
    });

    if (liveGpsPoint) {
      const gpsPin = L.circleMarker([liveGpsPoint.lat, liveGpsPoint.lon], {
        radius: 8,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#16A34A',
        fillOpacity: 1,
      }).addTo(group);
      gpsPin.bindTooltip('GPS CAMPO', { permanent: true, direction: 'right' });
    }

    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 18 });
    } else {
      map.setView([centroid.lat, centroid.lon], 15);
    }
    setTimeout(() => map.invalidateSize(), 100);
  }, [features, centroid, liveGpsPoint, areaUnit, compact, is2dMapActive, selectedVertexIdx]);

  const handleFitBounds = () => {
    const map = mapRef.current;
    const group = vectorGroupRef.current;
    if (!map || !group) return;
    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 18 });
    }
  };

  const handleExportCsvVertices = () => {
    if (!primaryFeature) return;
    const header = 'Vertice,Este_X_m,Norte_Y_m,Elevacion_Z_m,Latitud,Longitud,Zona_UTM\n';
    const rows = primaryFeature.points
      .map(
        (p, idx) =>
          `V${idx + 1},${p.easting.toFixed(2)},${p.northing.toFixed(2)},${p.elev.toFixed(2)},${p.lat.toFixed(
            6
          )},${p.lon.toFixed(6)},${p.zone}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${parcelCode}_vertices_19N.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-[#F8FAFC] px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[#0284C7] shrink-0" />
            <span className="font-mono text-xs font-bold text-[#0F2942] truncate">{parcelCode}</span>
            <span className="text-xs text-[#43474D]">·</span>
            <span className="text-xs font-medium text-[#334155] truncate">{fileName}</span>
          </div>
          {!compact && (
            <p className="mt-0.5 text-[11px] text-[#43474D]">
              {baseLayer === '3d'
                ? 'Modelo Topográfico 3D Isométrico · Proyección WGS84 / UTM Zona 19N (EPSG:32619)'
                : 'Visualizador KMZ / KML / GeoJSON sobre OpenStreetMap · Proyección WGS84 / UTM Zona 19N (EPSG:32619)'}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher: Vista 3D / OSM / Topo / Vector */}
          <div className="inline-flex rounded-2xl border border-slate-200/70 bg-[#F1F5F9] p-1" role="group" aria-label="Modo de visualización espacial">
            <button
              type="button"
              onClick={() => setBaseLayer('3d')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === '3d' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <Box className="h-3 w-3" />
              Vista 3D
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('osm')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === 'osm' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <MapIcon className="h-3 w-3" />
              OSM
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('topo')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === 'topo' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <Mountain className="h-3 w-3" />
              Topo
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('grid')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === 'grid' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
              title="Solo polígono vectorial sin tiles externos"
            >
              <Grid className="h-3 w-3" />
              Vector
            </button>
          </div>

          {/* Dynamic Cadastral Unit Switcher */}
          <div className="inline-flex rounded-2xl border border-slate-200/70 bg-[#F1F5F9] p-1" role="group" aria-label="Unidad catastral">
            {(
              [
                { id: 'm2', label: 'm²' },
                { id: 'ha', label: 'ha' },
                { id: 'tareas', label: 'Tareas' },
              ] as const
            ).map((unit) => (
              <button
                key={unit.id}
                type="button"
                onClick={() => onChangeAreaUnit(unit.id)}
                className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  areaUnit === unit.id
                    ? 'bg-[#0F2942] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#0F2942]'
                }`}
              >
                {unit.label}
              </button>
            ))}
          </div>

          {!compact && baseLayer !== '3d' && (
            <button
              type="button"
              onClick={handleExportCsvVertices}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[38px] whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar vértices CSV
            </button>
          )}
        </div>
      </div>

      {/* Interactive 3D Diorama OR Leaflet 2D Map */}
      {baseLayer === '3d' ? (
        <Kmz3dDioramaViewer
          parcelCode={parcelCode}
          fileName={fileName}
          features={features}
          centroid={centroid}
          totalAreaM2={totalAreaM2}
          totalPerimeterM={totalPerimeterM}
          areaUnit={areaUnit}
          selectedVertexIdx={selectedVertexIdx}
          onSelectVertex={setSelectedVertexIdx}
          liveGpsPoint={liveGpsPoint}
          onCaptureLiveGps={onCaptureLiveGps}
          isCapturingGps={isCapturingGps}
          onExportCsvVertices={handleExportCsvVertices}
          compact={compact}
          onDropFile={onDropFile}
        />
      ) : (
        <div
          className="relative"
          onDragOver={(e) => {
            if (!onDropFile) return;
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            if (!onDropFile) return;
            e.preventDefault();
            setIsDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onDropFile(f);
          }}
        >
          <div
            ref={mapContainerRef}
            style={{ backgroundColor: baseLayer === 'grid' ? '#0B1C2E' : '#E6EEFF' }}
            className={`w-full ${
              compact ? 'h-[210px]' : 'h-[270px] sm:h-[420px]'
            } z-0`}
          />
          {isDragOver && onDropFile && (
            <div className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center bg-[#091A2C]/75 backdrop-blur-[2px] border-2 border-dashed border-[#5BB8FE] m-2 rounded-2xl">
              <div className="rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#0F2942] shadow-lg">
                Suelta aquí tu archivo .KMZ, .KML o .GeoJSON para visualizarlo
              </div>
            </div>
          )}

          {/* Map Utility Floating Controls (High-contrast dark frosted HUD) */}
          <div className="absolute top-3 right-3 z-[400] flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleFitBounds}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#091A2C]/92 backdrop-blur-md text-white border border-white/15 shadow-lg hover:bg-[#0284C7] transition-colors"
              title="Centrar en polígono KMZ"
              aria-label="Centrar en polígono KMZ"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>

          {onCaptureLiveGps && !compact && (
            <div className="absolute bottom-4 left-3 z-[400]">
              <button
                type="button"
                onClick={onCaptureLiveGps}
                disabled={isCapturingGps}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#091A2C]/92 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-[#0284C7] disabled:opacity-60 transition-colors min-h-[40px] whitespace-nowrap shrink-0"
              >
                <LocateFixed className="h-3.5 w-3.5 text-[#5BB8FE]" />
                {isCapturingGps ? 'Fijando GPS...' : 'Fijar posición GPS'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Geodetic Coordinate Matrix & Cadastral Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-t border-slate-200 bg-white">
        <div className="p-3 sm:p-3.5">
          <div className="text-[11px] font-medium text-[#43474D]">
            Superficie ({areaUnit === 'tareas' ? 'Tareas RD' : areaUnit})
          </div>
          <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[#0D1C2F] tabular-nums">
            {formatArea(totalAreaM2, areaUnit)}
          </div>
        </div>
        <div className="p-3 sm:p-3.5">
          <div className="text-[11px] font-medium text-[#43474D]">Perímetro Total</div>
          <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[#0D1C2F] tabular-nums">
            {formatPerimeter(totalPerimeterM)}
          </div>
        </div>
        <div className="p-3 sm:p-3.5">
          <div className="text-[11px] font-medium text-[#43474D]">
            X (Este) · V{selectedVertexIdx + 1}
          </div>
          <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[#0284C7] tabular-nums">
            {activeVertex.easting.toFixed(2)} m
          </div>
        </div>
        <div className="p-3 sm:p-3.5">
          <div className="text-[11px] font-medium text-[#43474D]">
            Y (Norte) · V{selectedVertexIdx + 1}
          </div>
          <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[#0284C7] tabular-nums">
            {activeVertex.northing.toFixed(2)} m
          </div>
        </div>
        <div className="p-3 sm:p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-medium text-[#43474D]">
            Z (Elevación) · {activeVertex.zone}
          </div>
          <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[#0D1C2F] tabular-nums">
            {activeVertex.elev.toFixed(2)} msnm
          </div>
        </div>
      </div>
    </div>
  );
};
