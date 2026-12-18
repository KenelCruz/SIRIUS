import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import type { AreaUnit, GeoPoint, KmzFeature } from '../../types/geodesy';
import { formatArea, formatPerimeter } from '../../utils/geodesy';
import { GMP_ATTRIBUTION_IDS, GMP_DEFAULT_MAP_ID } from '../../utils/googleMaps';

interface GoogleKmzMapProps {
  features: KmzFeature[];
  centroid: GeoPoint;
  areaUnit: AreaUnit;
  mapTypeId: 'roadmap' | 'hybrid' | 'terrain';
  selectedVertexIdx: number;
  onSelectVertex: (idx: number) => void;
  liveGpsPoint?: GeoPoint | null;
  compact?: boolean;
  recenterSignal: number;
}

const VertexMarker: React.FC<{
  point: GeoPoint;
  index: number;
  isSelected: boolean;
  showLabel: boolean;
  onSelect: () => void;
}> = ({ point, index, isSelected, showLabel, onSelect }) => {
  return (
    <AdvancedMarker
      position={{ lat: point.lat, lng: point.lon }}
      zIndex={isSelected ? 60 : 20}
      title={`Vértice V${index + 1}`}
      onClick={onSelect}
    >
      <div className="relative flex items-center justify-center cursor-pointer">
        {showLabel && (
          <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-[#0F2942] px-1 py-0.5 font-mono text-[9px] font-bold text-white shadow-sm whitespace-nowrap">
            V{index + 1}
          </span>
        )}
        <div
          className="h-4 w-4 rounded-full border-2 shadow-md transition-transform"
          style={{
            borderColor: isSelected ? '#D97706' : '#0F2942',
            backgroundColor: isSelected ? '#FEF08A' : '#FFFFFF',
            transform: isSelected ? 'scale(1.18)' : 'scale(1)',
          }}
        />
      </div>
    </AdvancedMarker>
  );
};

const LiveGpsMarker: React.FC<{ point: GeoPoint }> = ({ point }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: point.lat, lng: point.lon }}
        zIndex={100}
        title="GPS CAMPO"
        onClick={() => setOpen(true)}
      >
        <div className="flex items-center gap-1.5 cursor-pointer">
          <div className="h-4 w-4 rounded-full border-2 border-white bg-[#16A34A] shadow-md" />
          <span className="rounded bg-[#0F2942] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow">
            GPS CAMPO
          </span>
        </div>
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)}>
          <div className="font-mono text-[11px] text-[#0F2942]">
            <div>
              <strong>GPS Campo:</strong> {point.easting.toFixed(1)}E,{' '}
              {point.northing.toFixed(1)}N
            </div>
            <div>Elevación: {point.elev.toFixed(1)} msnm</div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

const KmzOverlayController: React.FC<{
  features: KmzFeature[];
  centroid: GeoPoint;
  areaUnit: AreaUnit;
  recenterSignal: number;
  onSelectFeature: (feat: KmzFeature, latLng: google.maps.LatLng) => void;
}> = ({ features, centroid, recenterSignal, onSelectFeature }) => {
  const map = useMap();
  const overlaysRef = useRef<Array<google.maps.Polygon | google.maps.Polyline>>([]);
  const onSelectFeatureRef = useRef(onSelectFeature);
  onSelectFeatureRef.current = onSelectFeature;

  const fitBounds = () => {
    if (!map || typeof google === 'undefined') return;
    const bounds = new google.maps.LatLngBounds();
    let hasPoint = false;
    features.forEach((f) => {
      f.points.forEach((p) => {
        bounds.extend({ lat: p.lat, lng: p.lon });
        hasPoint = true;
      });
    });
    if (hasPoint) {
      map.fitBounds(bounds, 36);
    } else {
      map.setCenter({ lat: centroid.lat, lng: centroid.lon });
      map.setZoom(16);
    }
  };

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;

    overlaysRef.current.forEach((o) => o.setMap(null));
    overlaysRef.current = [];

    features.forEach((feature) => {
      if (feature.geometryType === 'Polygon' && feature.points.length >= 3) {
        const poly = new google.maps.Polygon({
          paths: feature.points.map((p) => ({ lat: p.lat, lng: p.lon })),
          strokeColor: '#0284C7',
          strokeOpacity: 0.95,
          strokeWeight: 3,
          fillColor: '#0284C7',
          fillOpacity: 0.24,
          map,
        });
        poly.addListener('click', (e: google.maps.PolyMouseEvent) => {
          if (e.latLng) onSelectFeatureRef.current(feature, e.latLng);
        });
        overlaysRef.current.push(poly);
      } else if (
        feature.geometryType === 'LineString' &&
        feature.points.length >= 2
      ) {
        const line = new google.maps.Polyline({
          path: feature.points.map((p) => ({ lat: p.lat, lng: p.lon })),
          strokeColor: '#D97706',
          strokeOpacity: 0.95,
          strokeWeight: 3.5,
          map,
        });
        line.addListener('click', (e: google.maps.PolyMouseEvent) => {
          if (e.latLng) onSelectFeatureRef.current(feature, e.latLng);
        });
        overlaysRef.current.push(line);
      }
    });

    fitBounds();

    return () => {
      overlaysRef.current.forEach((o) => o.setMap(null));
      overlaysRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, features, centroid.lat, centroid.lon]);

  useEffect(() => {
    if (recenterSignal > 0) fitBounds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  return null;
};

export const GoogleKmzMap: React.FC<GoogleKmzMapProps> = ({
  features,
  centroid,
  areaUnit,
  mapTypeId,
  selectedVertexIdx,
  onSelectVertex,
  liveGpsPoint,
  compact = false,
  recenterSignal,
}) => {
  const [featureInfo, setFeatureInfo] = useState<{
    feature: KmzFeature;
    position: google.maps.LatLngLiteral;
  } | null>(null);

  const primaryFeature = features[0];
  const vertices = useMemo(() => {
    if (!primaryFeature) return [];
    return primaryFeature.points.filter((pt, vIdx) => {
      if (primaryFeature.geometryType !== 'Polygon') return true;
      const first = primaryFeature.points[0];
      const isClosingDuplicate =
        vIdx === primaryFeature.points.length - 1 &&
        primaryFeature.points.length > 3 &&
        Math.abs(pt.lat - first.lat) < 1e-6 &&
        Math.abs(pt.lon - first.lon) < 1e-6;
      return !isClosingDuplicate;
    });
  }, [primaryFeature]);

  const pointFeatures = useMemo(
    () =>
      features.filter(
        (f) => f.geometryType !== 'Polygon' && f.geometryType !== 'LineString'
      ),
    [features]
  );

  return (
    <GoogleMap
      mapId={GMP_DEFAULT_MAP_ID}
      defaultCenter={{ lat: centroid.lat, lng: centroid.lon }}
      defaultZoom={16}
      mapTypeId={mapTypeId}
      gestureHandling="greedy"
      streetViewControl={false}
      fullscreenControl={false}
      mapTypeControl={false}
      style={{ width: '100%', height: '100%' }}
      internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
      onClick={() => setFeatureInfo(null)}
    >
      <KmzOverlayController
        features={features}
        centroid={centroid}
        areaUnit={areaUnit}
        recenterSignal={recenterSignal}
        onSelectFeature={(feature, latLng) => {
          setFeatureInfo({
            feature,
            position: { lat: latLng.lat(), lng: latLng.lng() },
          });
        }}
      />

      {vertices.map((pt, vIdx) => (
        <VertexMarker
          key={`${pt.lat}-${pt.lon}-${vIdx}`}
          point={pt}
          index={vIdx}
          isSelected={vIdx === selectedVertexIdx}
          showLabel={!compact && vertices.length <= 18}
          onSelect={() => onSelectVertex(vIdx)}
        />
      ))}

      {pointFeatures.flatMap((feat) =>
        feat.points.map((pt, idx) => (
          <AdvancedMarker
            key={`${feat.id}-${idx}`}
            position={{ lat: pt.lat, lng: pt.lon }}
            title={feat.name}
          >
            <div className="h-3.5 w-3.5 rounded-full border-2 border-white bg-[#16A34A] shadow" />
          </AdvancedMarker>
        ))
      )}

      {liveGpsPoint && <LiveGpsMarker point={liveGpsPoint} />}

      {featureInfo && (
        <InfoWindow
          position={featureInfo.position}
          onCloseClick={() => setFeatureInfo(null)}
          maxWidth={240}
        >
          <div className="font-sans text-xs space-y-1 pr-2">
            <div className="font-bold text-[#0F2942]">
              {featureInfo.feature.name}
            </div>
            <div>
              <strong>Área:</strong>{' '}
              {formatArea(featureInfo.feature.areaM2, areaUnit)}
            </div>
            <div>
              <strong>Perímetro:</strong>{' '}
              {formatPerimeter(featureInfo.feature.perimeterM)}
            </div>
          </div>
        </InfoWindow>
      )}
    </GoogleMap>
  );
};
