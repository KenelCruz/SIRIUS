import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowUpFromLine,
  Box,
  Compass,
  Download,
  Layers,
  LocateFixed,
  Maximize2,
  Map as MapIcon,
  Mountain,
  Grid,
} from 'lucide-react';
import type { AreaUnit, GeoPoint, KmzFeature } from '../types/geodesy';
import type {
  AnalisisSatelitalParcela,
  ConfiguracionSateliteVersion,
  Ruta,
} from '../types/domain';
import { formatArea, formatPerimeter } from '../utils/geodesy';
import {
  computeKmzRelativeElevation,
  normalizeElevationFactor,
} from '../utils/elevacionRelativa';
import { obtenerFechaHoyAST, type ServicioClimaInput } from '../domain';
import { ClimaOperativoCard } from './ClimaOperativoCard';
import { AnalisisSatelitalPanel } from './AnalisisSatelitalPanel';
import { Kmz3dDioramaViewer } from './Kmz3dDioramaViewer';
import { KmzD3PerspectiveViewer } from './KmzD3PerspectiveViewer';
import { useGoogleMapsEnabled } from '../utils/googleMaps';
import { GoogleKmzMap } from './maps/GoogleKmzMap';

type BaseLayerMode = 'd3' | '3d' | 'osm' | 'topo' | 'grid';

interface KmzOsmViewerProps {
  parcelCode: string;
  fileName: string;
  features: KmzFeature[];
  centroid: GeoPoint;
  totalAreaM2: number;
  totalPerimeterM: number;
  areaUnit: AreaUnit;
  onChangeAreaUnit: (unit: AreaUnit) => void;
  /** Escala o habilita el desplazamiento CSS en eje Y según la elevación relativa del terreno (true/1 por defecto, false/0 desactiva) */
  elevacionRelativa?: number | boolean;
  liveGpsPoint?: GeoPoint | null;
  onCaptureLiveGps?: () => void;
  isCapturingGps?: boolean;
  compact?: boolean;
  onDropFile?: (file: File) => void;
  serviciosPrevistos?: ServicioClimaInput[];
  catalogoServicios?: Array<{ codigo: string; nombre: string; subtitulo?: string }>;
  ubicacionLabel?: string;
  sessionToken?: string;
  isOnline?: boolean;
  mostrarClima?: boolean;
  satelitePanelProps?: {
    parcelaId: string;
    ruta: Ruta;
    analisisGuardado?: AnalisisSatelitalParcela;
    historialSatelital?: AnalisisSatelitalParcela[];
    proyectoNombre?: string;
    codigoContrato?: string;
    clienteNombre?: string;
    clienteRnc?: string;
    empresaNombre?: string;
    empresaRnc?: string;
    empresaTelefono?: string;
    sateliteConfig: ConfiguracionSateliteVersion | null;
    isOnline: boolean;
    credencialesDisponibles: boolean;
    consultasHoy?: number;
    canCalculate: boolean;
    sessionToken: string;
    onGuardarAnalisis?: (analisis: AnalisisSatelitalParcela) => Promise<void>;
    onConsultasActualizadas?: (consultasHoy: number) => void;
  };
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
  elevacionRelativa = 1,
  liveGpsPoint,
  onCaptureLiveGps,
  isCapturingGps = false,
  compact = false,
  onDropFile,
  serviciosPrevistos,
  catalogoServicios,
  ubicacionLabel,
  sessionToken,
  isOnline,
  mostrarClima,
  satelitePanelProps,
}) => {
  const fechaActualHoyIso = useMemo(() => obtenerFechaHoyAST(), []);
  const debeMostrarClima = mostrarClima ?? !compact;
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const vectorGroupRef = useRef<L.FeatureGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<BaseLayerMode>('d3');
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number>(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [googleRecenterSignal, setGoogleRecenterSignal] = useState(0);
  const [relElevFactor, setRelElevFactor] = useState<number>(() =>
    normalizeElevationFactor(elevacionRelativa)
  );
  const canUseGoogleMaps = useGoogleMapsEnabled(isOnline ?? satelitePanelProps?.isOnline ?? true);

  useEffect(() => {
    setRelElevFactor(normalizeElevationFactor(elevacionRelativa));
  }, [elevacionRelativa]);

  const relElevMap = useMemo(
    () => computeKmzRelativeElevation(features, centroid, relElevFactor, 26),
    [features, centroid, relElevFactor]
  );

  const is2dMapActive = baseLayer === 'osm' || baseLayer === 'topo' || baseLayer === 'grid';
  const isGoogle2dActive = canUseGoogleMaps && (baseLayer === 'osm' || baseLayer === 'topo');
  const primaryFeature = features[0];
  const activeVertex =
    primaryFeature?.points[selectedVertexIdx] ?? primaryFeature?.points[0] ?? centroid;
  const activeVertexRel = relElevMap.getVertexElevation(activeVertex);

  // Reset selected vertex cleanly when feature set changes
  useEffect(() => {
    setSelectedVertexIdx(0);
  }, [features]);

  // Initialize Leaflet map only when a Leaflet 2D map mode is active
  useEffect(() => {
    if (!is2dMapActive || isGoogle2dActive || !mapContainerRef.current) return;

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
  }, [is2dMapActive, isGoogle2dActive]);

  // Switch OpenStreetMap / OpenTopoMap / Offline Grid base layer
  useEffect(() => {
    const map = mapRef.current;
    if (!is2dMapActive || isGoogle2dActive || !map) return;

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
  }, [baseLayer, is2dMapActive, isGoogle2dActive]);

  // Render KMZ geometries, elevated vertices (CSS translate3d Y-offset), popups, and live GPS point on Leaflet 2D map
  useEffect(() => {
    const map = mapRef.current;
    const group = vectorGroupRef.current;
    if (!is2dMapActive || isGoogle2dActive || !map || !group) return;

    group.clearLayers();

    // Sort features ascending by relative elevation so higher terrain layers sit cleanly above lower layers
    const orderedFeatures = features
      .map((feature, originalIdx) => ({ feature, originalIdx }))
      .sort((a, b) => {
        const ra = relElevMap.byFeatureId[a.feature.id]?.elevacionRelativa ?? 0;
        const rb = relElevMap.byFeatureId[b.feature.id]?.elevacionRelativa ?? 0;
        return ra - rb;
      });

    orderedFeatures.forEach(({ feature, originalIdx }) => {
      const featRel = relElevMap.byFeatureId[feature.id];
      const offsetYPx = featRel?.offsetYPx ?? 0;
      const cssTransform = featRel?.cssTransform ?? 'translate3d(0px, 0px, 0px)';

      if (feature.geometryType === 'Polygon' && feature.points.length >= 3) {
        const latlngs: L.LatLngExpression[] = feature.points.map((p) => [p.lat, p.lon]);

        // Ground shadow footprint when Y-axis elevation offset is active
        if (Math.abs(offsetYPx) >= 1) {
          L.polygon(latlngs, {
            color: '#0F2942',
            weight: 1.5,
            opacity: 0.25,
            dashArray: '4 4',
            fillColor: '#0F2942',
            fillOpacity: 0.08,
            interactive: false,
          }).addTo(group);
        }

        const poly = L.polygon(latlngs, {
          color: '#0284C7',
          weight: 3,
          opacity: 0.95,
          fillColor: '#0284C7',
          fillOpacity: 0.24,
        }).addTo(group);

        const polyEl = poly.getElement() as SVGElement | undefined;
        if (polyEl) {
          polyEl.setAttribute('data-elevacion-relativa', String(featRel?.elevacionRelativa ?? 0));
          polyEl.style.transform = cssTransform;
          polyEl.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        }

        const attrRows = feature.attributes
          ? Object.entries(feature.attributes)
              .slice(0, 4)
              .map(([k, v]) => `<div><strong>${k}:</strong> ${v}</div>`)
              .join('')
          : '';

        poly.bindPopup(
          `<div style="font-family: Plus Jakarta Sans, sans-serif; font-size: 12px; min-width: 190px;">
            <div style="font-weight: 700; color: #0F2942; margin-bottom: 4px;">${feature.name}</div>
            <div><strong>Área:</strong> ${formatArea(feature.areaM2, areaUnit)}</div>
            <div><strong>Perímetro:</strong> ${formatPerimeter(feature.perimeterM)}</div>
            <div><strong>Elev. Relativa:</strong> +${(featRel?.elevacionRelativaM ?? 0).toFixed(1)} m (${offsetYPx} px)</div>
            ${attrRows}
          </div>`
        );

        // Plot clickable vertex markers with relative elevation CSS Y-offset & plumb stem
        if (originalIdx === 0) {
          feature.points.forEach((pt, vIdx) => {
            const first = feature.points[0];
            const isClosingDuplicate =
              vIdx === feature.points.length - 1 &&
              feature.points.length > 3 &&
              Math.abs(pt.lat - first.lat) < 1e-6 &&
              Math.abs(pt.lon - first.lon) < 1e-6;
            if (isClosingDuplicate) return;

            const isSelected = vIdx === selectedVertexIdx;
            const vRel = relElevMap.getVertexElevation(pt);
            const liftPx = Math.abs(vRel.offsetYPx);
            const showLabel = !compact && feature.points.length <= 18;

            const icon = L.divIcon({
              className: 'sirius-elev-marker',
              iconSize: [20, 20],
              iconAnchor: [10, 10],
              html: `
                <div style="position:relative;width:20px;height:20px;">
                  <div style="position:absolute;left:7px;top:7px;width:6px;height:6px;border-radius:9999px;background:#0F2942;opacity:0.35;"></div>
                  ${
                    liftPx >= 2
                      ? `<div style="position:absolute;left:9.5px;bottom:10px;width:1px;height:${liftPx}px;background:#0284C7;opacity:0.65;"></div>`
                      : ''
                  }
                  <div
                    data-elevacion-relativa="${vRel.elevacionRelativa}"
                    style="position:relative;width:16px;height:16px;margin:2px;border-radius:9999px;border:2px solid ${
                      isSelected ? '#D97706' : '#0F2942'
                    };background:${
                isSelected ? '#FEF08A' : '#FFFFFF'
              };box-shadow:0 ${Math.max(2, Math.round(liftPx * 0.35))}px ${Math.max(
                4,
                Math.round(liftPx * 0.5)
              )}px rgba(15,41,66,0.28);transform:${
                vRel.cssTransform
              };transition:transform 220ms cubic-bezier(0.22, 1, 0.36, 1);"
                  >
                    ${
                      showLabel
                        ? `<span style="position:absolute;left:50%;top:-17px;transform:translateX(-50%);background:#0F2942;color:#FFFFFF;font-family:JetBrains Mono,monospace;font-size:9px;font-weight:700;padding:1px 4px;border-radius:4px;white-space:nowrap;">V${
                            vIdx + 1
                          }</span>`
                        : ''
                    }
                  </div>
                </div>
              `,
            });

            const marker = L.marker([pt.lat, pt.lon], {
              icon,
              zIndexOffset: vRel.zIndex + (isSelected ? 1000 : 0),
            }).addTo(group);

            marker.on('click', () => {
              setSelectedVertexIdx(vIdx);
            });
          });
        }
      } else if (feature.geometryType === 'LineString' && feature.points.length >= 2) {
        const latlngs: L.LatLngExpression[] = feature.points.map((p) => [p.lat, p.lon]);

        if (Math.abs(offsetYPx) >= 1) {
          L.polyline(latlngs, {
            color: '#0F2942',
            weight: 2,
            opacity: 0.25,
            dashArray: '4 4',
            interactive: false,
          }).addTo(group);
        }

        const line = L.polyline(latlngs, {
          color: '#D97706',
          weight: 3.5,
        }).addTo(group);

        const lineEl = line.getElement() as SVGElement | undefined;
        if (lineEl) {
          lineEl.setAttribute('data-elevacion-relativa', String(featRel?.elevacionRelativa ?? 0));
          lineEl.style.transform = cssTransform;
          lineEl.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        }

        line.bindPopup(
          `<div style="font-size:12px;"><strong>${feature.name}</strong><br/>Longitud: ${formatPerimeter(
            feature.perimeterM
          )}<br/>Elev. Relativa: +${(featRel?.elevacionRelativaM ?? 0).toFixed(1)} m (${offsetYPx} px)</div>`
        );

        if (originalIdx === 0) {
          feature.points.forEach((pt, vIdx) => {
            const isSelected = vIdx === selectedVertexIdx;
            const vRel = relElevMap.getVertexElevation(pt);
            const liftPx = Math.abs(vRel.offsetYPx);
            const icon = L.divIcon({
              className: 'sirius-elev-marker',
              iconSize: [16, 16],
              iconAnchor: [8, 8],
              html: `
                <div style="position:relative;width:16px;height:16px;">
                  ${
                    liftPx >= 2
                      ? `<div style="position:absolute;left:7.5px;bottom:8px;width:1px;height:${liftPx}px;background:#B45309;opacity:0.65;"></div>`
                      : ''
                  }
                  <div
                    data-elevacion-relativa="${vRel.elevacionRelativa}"
                    style="width:12px;height:12px;margin:2px;border-radius:9999px;border:2px solid ${
                      isSelected ? '#0F2942' : '#B45309'
                    };background:${isSelected ? '#FEF08A' : '#FFFFFF'};transform:${
                vRel.cssTransform
              };transition:transform 220ms cubic-bezier(0.22, 1, 0.36, 1);"
                  ></div>
                </div>
              `,
            });
            const marker = L.marker([pt.lat, pt.lon], {
              icon,
              zIndexOffset: vRel.zIndex + (isSelected ? 1000 : 0),
            }).addTo(group);
            marker.on('click', () => {
              setSelectedVertexIdx(vIdx);
            });
          });
        }
      } else {
        feature.points.forEach((pt) => {
          const pRel = relElevMap.getVertexElevation(pt);
          const liftPx = Math.abs(pRel.offsetYPx);
          const pinIcon = L.divIcon({
            className: 'sirius-elev-marker',
            iconSize: [20, 20],
            iconAnchor: [10, 10],
            html: `
              <div style="position:relative;width:20px;height:20px;">
                <div style="position:absolute;left:7px;top:7px;width:6px;height:6px;border-radius:9999px;background:#0F2942;opacity:0.35;"></div>
                ${
                  liftPx >= 2
                    ? `<div style="position:absolute;left:9.5px;bottom:10px;width:1px;height:${liftPx}px;background:#16A34A;opacity:0.75;"></div>`
                    : ''
                }
                <div
                  data-elevacion-relativa="${pRel.elevacionRelativa}"
                  style="width:14px;height:14px;margin:3px;border-radius:9999px;border:2px solid #FFFFFF;background:#16A34A;box-shadow:0 3px 8px rgba(15,41,66,0.3);transform:${
                    pRel.cssTransform
                  };transition:transform 220ms cubic-bezier(0.22, 1, 0.36, 1);"
                ></div>
              </div>
            `,
          });
          const pin = L.marker([pt.lat, pt.lon], {
            icon: pinIcon,
            zIndexOffset: pRel.zIndex + 200,
          }).addTo(group);
          pin.bindPopup(
            `<div style="font-size:12px;"><strong>${feature.name}</strong><br/>UTM 19N: ${pt.easting.toFixed(
              2
            )}E, ${pt.northing.toFixed(2)}N<br/>Elev. Relativa: +${pRel.elevacionRelativaM.toFixed(
              1
            )} m (${pRel.offsetYPx} px)</div>`
          );
        });
      }
    });

    if (liveGpsPoint) {
      const gpsRel = relElevMap.getVertexElevation(liveGpsPoint);
      const gpsPin = L.circleMarker([liveGpsPoint.lat, liveGpsPoint.lon], {
        radius: 8,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#16A34A',
        fillOpacity: 1,
      }).addTo(group);
      const gpsEl = gpsPin.getElement() as SVGElement | undefined;
      if (gpsEl) {
        gpsEl.style.transform = gpsRel.cssTransform;
        gpsEl.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      }
      gpsPin.bindTooltip('GPS CAMPO', { permanent: true, direction: 'right' });
    }

    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 18 });
    } else {
      map.setView([centroid.lat, centroid.lon], 15);
    }
    setTimeout(() => map.invalidateSize(), 100);
  }, [
    features,
    centroid,
    liveGpsPoint,
    areaUnit,
    compact,
    is2dMapActive,
    isGoogle2dActive,
    selectedVertexIdx,
    relElevMap,
  ]);

  const handleFitBounds = () => {
    if (isGoogle2dActive) {
      setGoogleRecenterSignal((s) => s + 1);
      return;
    }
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
    const header =
      'Vertice,Este_X_m,Norte_Y_m,Elevacion_Z_m,Elevacion_Relativa_m,Latitud,Longitud,Zona_UTM\n';
    const rows = primaryFeature.points
      .map((p, idx) => {
        const vRel = relElevMap.getVertexElevation(p);
        return `V${idx + 1},${p.easting.toFixed(2)},${p.northing.toFixed(2)},${p.elev.toFixed(
          2
        )},${vRel.elevacionRelativaM.toFixed(2)},${p.lat.toFixed(6)},${p.lon.toFixed(6)},${p.zone}`;
      })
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
              {baseLayer === 'd3'
                ? 'Perspectiva y Sombreado 3D Interactivo (D3) · Proyección WGS84 / UTM Zona 19N (EPSG:32619)'
                : baseLayer === '3d'
                ? 'Modelo Topográfico 3D Isométrico · Proyección WGS84 / UTM Zona 19N (EPSG:32619)'
                : canUseGoogleMaps && baseLayer !== 'grid'
                ? 'Visualizador KMZ / KML / GeoJSON sobre Google Maps · Proyección WGS84 / UTM Zona 19N (EPSG:32619)'
                : 'Visualizador KMZ / KML / GeoJSON · Proyección WGS84 / UTM Zona 19N (EPSG:32619)'}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher: Perspectiva D3 / Diorama 3D / Google Satélite|OSM / Relieve|Topo / Vector */}
          <div className="inline-flex rounded-2xl border border-slate-200/70 bg-[#F1F5F9] p-1" role="group" aria-label="Modo de visualización espacial">
            <button
              type="button"
              onClick={() => setBaseLayer('d3')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === 'd3' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <Layers className="h-3 w-3" />
              Perspectiva D3
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('3d')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === '3d' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <Box className="h-3 w-3" />
              Diorama 3D
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('osm')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === 'osm' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <MapIcon className="h-3 w-3" />
              {canUseGoogleMaps ? 'Google Satélite' : 'OSM'}
            </button>
            <button
              type="button"
              onClick={() => setBaseLayer('topo')}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                baseLayer === 'topo' ? 'bg-[#0F2942] text-white shadow-sm' : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              <Mountain className="h-3 w-3" />
              {canUseGoogleMaps ? 'Google Mapa' : 'Topo'}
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

          {/* Relative Elevation Y-Offset Toggle */}
          <button
            type="button"
            onClick={() => setRelElevFactor((f) => (f > 0 ? 0 : 1))}
            aria-pressed={relElevFactor > 0}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors min-h-[34px] whitespace-nowrap shrink-0 ${
              relElevFactor > 0
                ? 'border-[#0284C7] bg-[#E0F2FE] text-[#0F2942]'
                : 'border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]'
            }`}
            title="Aplicar desplazamiento en el eje Y según la elevación relativa del terreno"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5 text-[#0284C7]" />
            Elevación relativa
          </button>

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

          {!compact && is2dMapActive && (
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

      {/* Interactive D3 Perspective Viewer, 3D Diorama OR Leaflet 2D Map */}
      {baseLayer === 'd3' ? (
        <KmzD3PerspectiveViewer
          parcelCode={parcelCode}
          fileName={fileName}
          features={features}
          centroid={centroid}
          totalAreaM2={totalAreaM2}
          totalPerimeterM={totalPerimeterM}
          areaUnit={areaUnit}
          selectedVertexIdx={selectedVertexIdx}
          onSelectVertex={setSelectedVertexIdx}
          elevacionRelativa={relElevFactor}
          liveGpsPoint={liveGpsPoint}
          onCaptureLiveGps={onCaptureLiveGps}
          isCapturingGps={isCapturingGps}
          onExportCsvVertices={handleExportCsvVertices}
          compact={compact}
          onDropFile={onDropFile}
        />
      ) : baseLayer === '3d' ? (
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
          {isGoogle2dActive ? (
            <div
              className={`w-full ${
                compact ? 'h-[210px]' : 'h-[270px] sm:h-[420px]'
              } z-0`}
            >
              <GoogleKmzMap
                features={features}
                centroid={centroid}
                areaUnit={areaUnit}
                mapTypeId={baseLayer === 'osm' ? 'hybrid' : 'roadmap'}
                selectedVertexIdx={selectedVertexIdx}
                onSelectVertex={setSelectedVertexIdx}
                liveGpsPoint={liveGpsPoint}
                compact={compact}
                recenterSignal={googleRecenterSignal}
              />
            </div>
          ) : (
            <div
              ref={mapContainerRef}
              style={{ backgroundColor: baseLayer === 'grid' ? '#0B1C2E' : '#E6EEFF' }}
              className={`w-full ${
                compact ? 'h-[210px]' : 'h-[270px] sm:h-[420px]'
              } z-0`}
            />
          )}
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

      {/* Visual Elevation Hierarchy Strip (Elements ordered & offset via CSS transform translateY) */}
      {!compact && relElevMap.hierarchy.length > 0 && (
        <div className="border-t border-slate-200 bg-[#F8FAFC] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-[11px] font-bold text-[#0F2942]">
              Jerarquía Visual por Elevación Relativa
            </span>
            <span className="font-mono text-[11px] text-[#475569] tabular-nums">
              Base {relElevMap.terrainMinElevM.toFixed(1)} m · Techo {relElevMap.terrainMaxElevM.toFixed(1)} m (ΔZ {relElevMap.terrainSpanElevM.toFixed(1)} m)
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-2.5 pt-2 pb-1">
            {relElevMap.hierarchy.map((item) => {
              const cardOffsetY = Number((item.offsetYPx * 0.35).toFixed(2));
              return (
                <div
                  key={item.featureId}
                  data-elevacion-relativa={item.elevacionRelativa.toFixed(3)}
                  style={{
                    transform: `translate3d(0px, ${cardOffsetY}px, 0px)`,
                    zIndex: item.zIndex,
                    transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="relative rounded-xl border border-slate-200/90 bg-white px-3 py-2 shadow-sm min-w-[165px] max-w-[240px]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#0F2942] truncate">{item.name}</span>
                    <span className="font-mono font-semibold text-[#0284C7] tabular-nums shrink-0">
                      +{item.elevacionRelativaM.toFixed(1)} m
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] font-mono text-[#475569] tabular-nums">
                    <span>{item.avgElevM.toFixed(1)} msnm</span>
                    <span>Offset Y: {item.offsetYPx} px</span>
                  </div>
                </div>
              );
            })}
          </div>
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
            Z (Elevación) · +{activeVertexRel.elevacionRelativaM.toFixed(1)} m rel
          </div>
          <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold text-[#0D1C2F] tabular-nums">
            {activeVertex.elev.toFixed(2)} msnm
          </div>
        </div>
      </div>

      {debeMostrarClima && (
        <div className="border-t border-slate-200 bg-[#F8FAFC] p-3 sm:p-4">
          <ClimaOperativoCard
            modo="visor"
            centroid={centroid}
            fechaIso={fechaActualHoyIso}
            serviciosAEvaluar={serviciosPrevistos ?? []}
            catalogoServicios={catalogoServicios}
            ubicacionLabel={ubicacionLabel}
            parcelaCodigo={parcelCode}
            sessionToken={sessionToken ?? satelitePanelProps?.sessionToken}
            isOnline={isOnline ?? satelitePanelProps?.isOnline ?? true}
            compact
          />
        </div>
      )}

      {satelitePanelProps && (
        <div className="border-t border-slate-200 bg-[#F8FAFC] p-3 sm:p-4">
          <AnalisisSatelitalPanel
            compact
            titulo={`Análisis satelital NDVI · ${satelitePanelProps.ruta.codigoParcela}`}
            parcelas={[satelitePanelProps.ruta]}
            defaultParcelaId={satelitePanelProps.parcelaId}
            analisisGuardado={satelitePanelProps.analisisGuardado}
            historialSatelital={satelitePanelProps.historialSatelital}
            proyectoNombre={satelitePanelProps.proyectoNombre}
            codigoContrato={satelitePanelProps.codigoContrato}
            clienteNombre={satelitePanelProps.clienteNombre}
            clienteRnc={satelitePanelProps.clienteRnc}
            empresaNombre={satelitePanelProps.empresaNombre}
            empresaRnc={satelitePanelProps.empresaRnc}
            empresaTelefono={satelitePanelProps.empresaTelefono}
            areaUnit={areaUnit}
            sateliteConfig={satelitePanelProps.sateliteConfig}
            isOnline={satelitePanelProps.isOnline}
            credencialesDisponibles={satelitePanelProps.credencialesDisponibles}
            consultasHoy={satelitePanelProps.consultasHoy}
            canCalculate={satelitePanelProps.canCalculate}
            sessionToken={satelitePanelProps.sessionToken}
            onGuardarAnalisis={satelitePanelProps.onGuardarAnalisis}
            onConsultasActualizadas={satelitePanelProps.onConsultasActualizadas}
          />
        </div>
      )}
    </div>
  );
};
