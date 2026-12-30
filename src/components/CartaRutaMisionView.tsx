import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SplitText } from './reactbits/SplitText';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Fuel,
  LocateFixed,
  MapPin,
  MessageSquare,
  Minus,
  Navigation,
  Phone,
  Play,
  Plus,
  Radio,
  Receipt,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  calcularCombustibleCartaRuta,
  calcularDistanciaTotalDesdeParadasKm,
  calcularProgresoCartaRuta,
  construirOrigenDesdeEmpresa,
  ETIQUETA_ESTADO_APROBACION,
  ETIQUETA_ESTADO_RUTA,
  ETIQUETA_TIPO_PARADA,
  hidratarCartaRutaMision,
  MARGEN_COMBUSTIBLE_DEFAULT_PCT,
  MARGEN_COMBUSTIBLE_MAX_PCT,
  MARGEN_COMBUSTIBLE_MIN_PCT,
  normalizarOrdenParadas,
  reordenarParadasCartaRuta,
} from '../domain';
import type {
  Empresa,
  EmpresaTecnico,
  Mision,
  MisionTecnico,
  ParadaCartaRuta,
  Personal,
  RolEmpresa,
  Ruta,
  RutaTecnico,
  TipoParadaCartaRuta,
  Vehiculo,
  VehiculoTecnico,
  Viatico,
} from '../types/domain';
import { formatRD, haversineMeters } from '../utils/geodesy';
import { searchAddressOSM, type AddressSearchResult } from '../utils/osmGeocode';
import { fetchMultiWaypointRouteOSM } from '../utils/routingEngine';
import { useGoogleMapsEnabled } from '../utils/googleMaps';
import { GoogleCartaRutaMap } from './maps/GoogleCartaRutaMap';
import { GooglePlaceSearchInput } from './maps/GooglePlaceSearchInput';
import { SolicitudCartaRutaModal } from './SolicitudCartaRutaModal';

type MisionViewItem = Mision | MisionTecnico;

interface CartaRutaMisionViewProps {
  rol: RolEmpresa;
  empresa: Pick<
    Empresa | EmpresaTecnico,
    'id' | 'nombre' | 'direccionBase' | 'baseLat' | 'baseLon' | 'moneda'
  >;
  misiones: MisionViewItem[];
  rutas: Array<Ruta | RutaTecnico>;
  vehiculos: Array<Vehiculo | VehiculoTecnico>;
  personal: Personal[];
  isOnline: boolean;
  usuarioActualId: string;
  onGuardarSolicitud: (datos: {
    id?: string;
    nombre: string;
    zona: string;
    provincia: string;
    fechaInicio: string;
    fechaFin: string;
    rutaIds: string[];
    notas?: string;
    choferPersonalId?: string;
    vehiculoId?: string;
    origen?: Mision['origen'];
    paradas: ParadaCartaRuta[];
    margenCombustiblePct: number;
    distanciaTotalKm?: number;
    duracionEstimadaMin?: number;
    geometriaRuta?: [number, number][];
    aprobarInmediatamente?: boolean;
  }) => Promise<Mision>;
  onAprobarCartaRuta?: (params: {
    misionId: string;
    margenCombustiblePct: number;
    paradas?: ParadaCartaRuta[];
    distanciaTotalKm?: number;
    duracionEstimadaMin?: number;
    geometriaRuta?: [number, number][];
  }) => Promise<Mision>;
  onNegarCartaRuta?: (params: { misionId: string; motivoNegacion: string }) => Promise<Mision>;
  onIniciarRuta: (params: {
    misionId: string;
    gpsActual?: { lat: number; lon: number };
  }) => Promise<Mision>;
  onRegistrarParada: (params: {
    misionId: string;
    paradaId: string;
    notaChofer?: string;
    omitir?: boolean;
    gpsActual?: { lat: number; lon: number };
  }) => Promise<Mision>;
  onFinalizarRuta: (params: { misionId: string; notaCierre?: string }) => Promise<Mision>;
  onAgregarComentario: (params: { misionId: string; mensaje: string }) => Promise<Mision>;
  viaticos?: Viatico[];
  onActualizarPosicionGps?: (params: {
    misionId: string;
    gpsActual: { lat: number; lon: number };
  }) => Promise<Mision>;
  onRegistrarViaticoDesdeRuta?: (params: {
    rutaId?: string;
    proyectoId?: string;
    misionId: string;
    categoria: 'Combustible' | 'Peaje' | 'Dieta';
    notaSugerida?: string;
  }) => void;
}

const PRESETS_PARADA_RAPIDA: Array<{
  tipo: TipoParadaCartaRuta;
  nombre: string;
  direccion: string;
  lat: number;
  lon: number;
  motivo: string;
}> = [
  {
    tipo: 'combustible',
    nombre: 'Estación Texaco Las Américas',
    direccion: 'Autopista Las Américas Km 18',
    lat: 18.4652,
    lon: -69.7285,
    motivo: 'Abastecimiento combustible corredor Este',
  },
  {
    tipo: 'peaje',
    nombre: 'Peaje Autovía del Este',
    direccion: 'Autovía del Este Km 32, RD Vial',
    lat: 18.4488,
    lon: -69.5912,
    motivo: 'Paso estación RD Vial',
  },
  {
    tipo: 'recogida_equipo',
    nombre: 'Punto Acopio Bonao',
    direccion: 'Autopista Duarte Km 85, Bonao',
    lat: 18.9369,
    lon: -70.4092,
    motivo: 'Recoger equipo RTK auxiliar',
  },
];

function obtenerIniciales(nombre?: string): string {
  if (!nombre) return 'CH';
  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function splitRouteAtPosition(
  coords: [number, number][],
  pos: { lat: number; lon: number } | undefined,
  estadoRuta?: string
): { completed: [number, number][]; remaining: [number, number][] } {
  if (coords.length < 2) {
    return { completed: [], remaining: coords };
  }
  if (estadoRuta === 'finalizada') {
    return { completed: coords, remaining: [] };
  }
  if (!pos || estadoRuta !== 'en_curso') {
    return { completed: [], remaining: coords };
  }

  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const dLat = coords[i][0] - pos.lat;
    const dLon = coords[i][1] - pos.lon;
    const d = dLat * dLat + dLon * dLon;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  const splitIdx = Math.max(1, Math.min(coords.length - 1, bestIdx));
  return {
    completed: coords.slice(0, splitIdx + 1),
    remaining: coords.slice(splitIdx),
  };
}

function buildGoogleMapsMultiStopUrl(paradas: ParadaCartaRuta[]): string {
  if (paradas.length === 0) return 'https://www.google.com/maps';
  const orig = paradas[0];
  const dest = paradas[paradas.length - 1];
  const waypoints = paradas
    .slice(1, -1)
    .map((p) => `${p.lat},${p.lon}`)
    .join('|');
  const base = `https://www.google.com/maps/dir/?api=1&origin=${orig.lat},${orig.lon}&destination=${dest.lat},${dest.lon}&travelmode=driving`;
  return waypoints ? `${base}&waypoints=${encodeURIComponent(waypoints)}` : base;
}

export const CartaRutaMisionView: React.FC<CartaRutaMisionViewProps> = ({
  rol,
  empresa,
  misiones,
  rutas,
  vehiculos,
  personal,
  isOnline,
  onGuardarSolicitud,
  onAprobarCartaRuta,
  onNegarCartaRuta,
  onIniciarRuta,
  onRegistrarParada,
  onFinalizarRuta,
  onAgregarComentario,
  viaticos = [],
  onActualizarPosicionGps,
  onRegistrarViaticoDesdeRuta,
}) => {
  const esAprobador = rol === 'admin' || rol === 'coordinador';
  const canUseGoogleMaps = useGoogleMapsEnabled(isOnline);
  const [filtroEstado, setFiltroEstado] = useState<'todas' | 'pendiente_aprobacion' | 'activas' | 'finalizadas'>('todas');
  const [selectedMisionId, setSelectedMisionId] = useState<string>('');
  const [isModalSolicitudOpen, setIsModalSolicitudOpen] = useState(false);

  // Panel editable cuando la misión está pendiente o en revisión antes de aprobar
  const [draftParadas, setDraftParadas] = useState<ParadaCartaRuta[]>([]);
  const [draftMargenPct, setDraftMargenPct] = useState<number>(MARGEN_COMBUSTIBLE_DEFAULT_PCT);
  const [draftTrazo, setDraftTrazo] = useState<{
    distanciaTotalKm: number;
    duracionEstimadaMin: number;
    geometriaRuta: [number, number][];
    source: 'google' | 'osrm' | 'offline';
  }>({ distanciaTotalKm: 0, duracionEstimadaMin: 0, geometriaRuta: [], source: 'offline' });
  const [isRecalcDraft, setIsRecalcDraft] = useState(false);
  const [mostrarEditorParadas, setMostrarEditorParadas] = useState(false);

  // Controles de nueva parada dentro del editor inline
  const [inlineTipo, setInlineTipo] = useState<TipoParadaCartaRuta>('combustible');
  const [inlineNombre, setInlineNombre] = useState('');
  const [inlineMotivo, setInlineMotivo] = useState('');
  const [inlineLat, setInlineLat] = useState('18.5500');
  const [inlineLon, setInlineLon] = useState('-69.8500');
  const [inlineOsmQuery, setInlineOsmQuery] = useState('');
  const [inlineOsmResults, setInlineOsmResults] = useState<AddressSearchResult[]>([]);
  const [isSearchingOsm, setIsSearchingOsm] = useState(false);

  // Negación, comentarios, notas de parada y feedback
  const [isNegarOpen, setIsNegarOpen] = useState(false);
  const [motivoNegacion, setMotivoNegacion] = useState('');
  const [comentarioTexto, setComentarioTexto] = useState('');
  const [notaParada, setNotaParada] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mobilePanelTab, setMobilePanelTab] = useState<'ruta' | 'combustible' | 'actividad'>('ruta');
  const [liveGpsActive, setLiveGpsActive] = useState(false);
  const [gpsStatusText, setGpsStatusText] = useState<string | null>(null);
  const lastGpsPushRef = useRef<{ ts: number; lat: number; lon: number } | null>(null);

  // Mapa Leaflet
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.FeatureGroup | null>(null);
  const [mapZoomPct, setMapZoomPct] = useState(100);

  const misionesHidratadas = useMemo(
    () =>
      misiones.map((m) =>
        hidratarCartaRutaMision(m as Mision, {
          empresa,
          rutas: rutas as Ruta[],
          vehiculos: vehiculos as Vehiculo[],
        })
      ),
    [misiones, empresa, rutas, vehiculos]
  );

  const misionesFiltradas = useMemo(() => {
    return misionesHidratadas.filter((m) => {
      if (filtroEstado === 'pendiente_aprobacion') {
        return m.estadoAprobacion === 'pendiente_aprobacion';
      }
      if (filtroEstado === 'activas') {
        return m.estadoAprobacion === 'aprobada' && m.estadoRuta !== 'finalizada';
      }
      if (filtroEstado === 'finalizadas') {
        return m.estadoRuta === 'finalizada' || m.estadoAprobacion === 'negada';
      }
      return true;
    });
  }, [misionesHidratadas, filtroEstado]);

  const misionActiva = useMemo(() => {
    const match = misionesFiltradas.find((m) => m.id === selectedMisionId);
    if (match) return match;
    return misionesFiltradas[0] ?? misionesHidratadas[0] ?? null;
  }, [misionesFiltradas, misionesHidratadas, selectedMisionId]);

  useEffect(() => {
    if (!misionActiva) return;
    if (selectedMisionId !== misionActiva.id) {
      setSelectedMisionId(misionActiva.id);
    }
    setDraftParadas(misionActiva.paradas ?? []);
    setDraftMargenPct(misionActiva.margenCombustiblePct ?? MARGEN_COMBUSTIBLE_DEFAULT_PCT);
    setDraftTrazo({
      distanciaTotalKm: misionActiva.distanciaTotalKm ?? 0,
      duracionEstimadaMin: misionActiva.duracionEstimadaMin ?? 0,
      geometriaRuta: misionActiva.geometriaRuta ?? [],
      source: 'offline',
    });
    setMostrarEditorParadas(
      esAprobador && misionActiva.estadoAprobacion === 'pendiente_aprobacion'
    );
    setIsNegarOpen(false);
    setMotivoNegacion('');
    setActionError(null);
    setNotaParada('');
  }, [misionActiva?.id, esAprobador]);

  // Recalcular trazo offline/OSRM cuando no se usa Google Routes (el trazo Google actualiza vía callback)
  useEffect(() => {
    if (!misionActiva || draftParadas.length < 2) return;
    let active = true;
    const origen = misionActiva.origen ?? construirOrigenDesdeEmpresa(empresa);
    const offline = calcularDistanciaTotalDesdeParadasKm(origen, draftParadas);
    setDraftTrazo((prev) => ({
      distanciaTotalKm: offline.distanciaTotalKm,
      duracionEstimadaMin: offline.duracionEstimadaMin,
      geometriaRuta:
        prev.geometriaRuta.length >= 2 && draftParadas === misionActiva.paradas
          ? prev.geometriaRuta
          : offline.geometriaRuta,
      source: canUseGoogleMaps ? 'google' : 'offline',
    }));

    if (canUseGoogleMaps) {
      setIsRecalcDraft(false);
      return;
    }

    setIsRecalcDraft(true);
    fetchMultiWaypointRouteOSM(draftParadas.map((p) => ({ lat: p.lat, lon: p.lon })))
      .then((res) => {
        if (!active) return;
        setDraftTrazo({
          distanciaTotalKm: res.distanceTotalKm,
          duracionEstimadaMin: res.durationMin,
          geometriaRuta: res.coordinates,
          source: res.source,
        });
      })
      .finally(() => {
        if (active) setIsRecalcDraft(false);
      });
    return () => {
      active = false;
    };
  }, [misionActiva?.id, draftParadas, empresa, canUseGoogleMaps]);

  const puedeEditarParadasYMargen = Boolean(
    esAprobador &&
      misionActiva &&
      misionActiva.estadoRuta !== 'en_curso' &&
      misionActiva.estadoRuta !== 'finalizada'
  );

  const paradasVisibles = useMemo(
    () => (puedeEditarParadasYMargen ? draftParadas : misionActiva?.paradas ?? []),
    [puedeEditarParadasYMargen, draftParadas, misionActiva]
  );

  const geometriaVisible = useMemo(
    () =>
      draftTrazo.geometriaRuta.length >= 2
        ? draftTrazo.geometriaRuta
        : misionActiva?.geometriaRuta ?? [],
    [draftTrazo.geometriaRuta, misionActiva]
  );

  const vehiculoAsignado = useMemo(
    () =>
      vehiculos.find((v) => v.id === misionActiva?.vehiculoId) ??
      vehiculos.find((v) => v.estado === 'disponible') ??
      vehiculos[0],
    [vehiculos, misionActiva?.vehiculoId]
  );

  const kmPorGal =
    vehiculoAsignado && 'kmPorGal' in vehiculoAsignado && typeof vehiculoAsignado.kmPorGal === 'number'
      ? vehiculoAsignado.kmPorGal
      : 32;
  const precioGalonRD =
    vehiculoAsignado &&
    'precioGalonRD' in vehiculoAsignado &&
    typeof vehiculoAsignado.precioGalonRD === 'number'
      ? vehiculoAsignado.precioGalonRD
      : 239.1;

  const combustibleCalculado = useMemo(() => {
    const dist =
      draftTrazo.distanciaTotalKm > 0
        ? draftTrazo.distanciaTotalKm
        : misionActiva?.distanciaTotalKm ?? 0;
    const margen = puedeEditarParadasYMargen
      ? draftMargenPct
      : misionActiva?.margenCombustiblePct ?? MARGEN_COMBUSTIBLE_DEFAULT_PCT;
    return calcularCombustibleCartaRuta({
      distanciaTotalKm: dist,
      kmPorGal,
      precioGalonRD,
      margenCombustiblePct: margen,
    });
  }, [
    draftTrazo.distanciaTotalKm,
    misionActiva?.distanciaTotalKm,
    misionActiva?.margenCombustiblePct,
    puedeEditarParadasYMargen,
    draftMargenPct,
    kmPorGal,
    precioGalonRD,
  ]);

  // Rastreo GPS en vivo del chofer mientras la misión está en curso
  useEffect(() => {
    if (
      !liveGpsActive ||
      !misionActiva ||
      misionActiva.estadoRuta !== 'en_curso' ||
      !onActualizarPosicionGps
    ) {
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatusText('GPS no disponible en este navegador');
      setLiveGpsActive(false);
      return;
    }

    setGpsStatusText('Rastreo GPS en vivo activo...');
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const now = Date.now();
        const prev = lastGpsPushRef.current;
        const movedM = prev ? haversineMeters(prev.lat, prev.lon, lat, lon) : Infinity;
        if (!prev || now - prev.ts >= 8000 || movedM >= 35) {
          lastGpsPushRef.current = { ts: now, lat, lon };
          onActualizarPosicionGps({
            misionId: misionActiva.id,
            gpsActual: { lat, lon },
          }).catch(() => {});
          setGpsStatusText(
            `GPS en vivo (${Math.round(pos.coords.accuracy)} m precisión · ${new Date(
              now
            ).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })})`
          );
        }
      },
      () => {
        setGpsStatusText('Esperando señal GPS del dispositivo');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [liveGpsActive, misionActiva?.id, misionActiva?.estadoRuta, onActualizarPosicionGps]);

  const viaticosMision = useMemo(() => {
    if (!misionActiva) return [];
    return viaticos.filter(
      (v) =>
        v.estadoAprobacion !== 'rechazado' &&
        (v.misionId === misionActiva.id ||
          (v.rutaId ? misionActiva.rutaIds.includes(v.rutaId) : false))
    );
  }, [viaticos, misionActiva]);

  const resumenViaticosMision = useMemo(() => {
    let combustibleRD = 0;
    let galonesRegistrados = 0;
    let peajeYOtrosRD = 0;
    for (const v of viaticosMision) {
      const monto =
        v.estadoAprobacion === 'aprobado' ? v.montoAprobadoEmpresaRD ?? v.montoRD : v.montoRD;
      if (v.categoria === 'Combustible') {
        combustibleRD += monto;
        galonesRegistrados += v.galonesCargados ?? 0;
      } else {
        peajeYOtrosRD += monto;
      }
    }
    const autorizadoRD = combustibleCalculado.combustibleTotalAutorizadoRD;
    const pctCombustible =
      autorizadoRD > 0 ? Math.min(200, Math.round((combustibleRD / autorizadoRD) * 100)) : 0;
    return {
      totalComprobantes: viaticosMision.length,
      combustibleRD,
      galonesRegistrados: Number(galonesRegistrados.toFixed(2)),
      peajeYOtrosRD,
      restanteCombustibleRD: autorizadoRD - combustibleRD,
      pctCombustible,
      excedido: autorizadoRD > 0 && combustibleRD > autorizadoRD,
    };
  }, [viaticosMision, combustibleCalculado.combustibleTotalAutorizadoRD]);

  const abrirViaticoParaMision = (
    categoria: 'Combustible' | 'Peaje' | 'Dieta',
    notaSugerida?: string
  ) => {
    if (!misionActiva || !onRegistrarViaticoDesdeRuta) return;
    const primeraRutaId = misionActiva.rutaIds[0];
    const rutaObj = primeraRutaId ? rutas.find((r) => r.id === primeraRutaId) : undefined;
    onRegistrarViaticoDesdeRuta({
      rutaId: primeraRutaId,
      proyectoId: rutaObj?.proyectoId,
      misionId: misionActiva.id,
      categoria,
      notaSugerida:
        notaSugerida ||
        `Carta de ruta ${misionActiva.codigoCarta ?? misionActiva.nombre} (${categoria})`,
    });
  };

  // Inicializar Leaflet map solo en modo respaldo offline/sin API key
  useEffect(() => {
    if (canUseGoogleMaps || !mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [empresa.baseLat || 18.4861, empresa.baseLon || -69.9312],
      zoom: 10,
      zoomControl: false,
      attributionControl: true,
    });

    const lightTiles = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
      {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap &copy; CARTO',
      }
    );
    lightTiles.on('tileerror', () => {
      // Fallback silencioso a OSM clásico si Carto no responde
      if (!map.hasLayer(osmFallback)) {
        osmFallback.addTo(map);
      }
    });
    const osmFallback = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    });
    lightTiles.addTo(map);

    const group = L.featureGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on('zoomend', () => {
      const z = map.getZoom();
      setMapZoomPct(Math.round((z / 10) * 100));
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, [empresa.baseLat, empresa.baseLon, canUseGoogleMaps]);

  // Renderizar trazo, paradas y vehículo en Leaflet (solo si Google Maps no está activo)
  useEffect(() => {
    if (canUseGoogleMaps) return;
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || !misionActiva) return;

    group.clearLayers();

    const coords =
      geometriaVisible.length >= 2
        ? geometriaVisible
        : paradasVisibles.map((p): [number, number] => [p.lat, p.lon]);

    const { completed, remaining } = splitRouteAtPosition(
      coords,
      misionActiva.posicionActual,
      misionActiva.estadoRuta
    );

    if (remaining.length >= 2) {
      L.polyline(remaining, {
        color: '#0284C7',
        weight: 5,
        opacity: 0.72,
        dashArray: misionActiva.estadoAprobacion === 'pendiente_aprobacion' ? '8 6' : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);
    }

    if (completed.length >= 2) {
      L.polyline(completed, {
        color: '#0F2942',
        weight: 6,
        opacity: 0.96,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);
    }

    // Pines de paradas
    paradasVisibles.forEach((p, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === paradasVisibles.length - 1;
      const isDone = p.estado === 'completada';
      const isActive = p.estado === 'en_progreso';

      if (isFirst || isLast) {
        const tagText = isFirst ? 'Base / Salida' : 'Destino';
        const dotColor = isFirst ? '#0F2942' : '#0284C7';
        const chipIcon = L.divIcon({
          className: 'sirius-route-chip-marker',
          html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-82%);pointer-events:auto;">
            <div style="background:#FFFFFF;color:#0F2942;border:1px solid #E2E8F0;box-shadow:0 6px 16px rgba(15,41,66,0.14);border-radius:10px;padding:3px 9px;font-size:11px;font-weight:700;white-space:nowrap;font-family:system-ui,sans-serif;">${tagText}</div>
            <div style="margin-top:4px;width:14px;height:14px;border-radius:9999px;background:${dotColor};border:3px solid #FFFFFF;box-shadow:0 2px 6px rgba(15,41,66,0.35);"></div>
          </div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker([p.lat, p.lon], { icon: chipIcon })
          .bindPopup(
            `<div style="font-family:system-ui,sans-serif;min-width:170px;">
              <div style="font-weight:700;color:#0F2942;font-size:12px;">#${p.orden} · ${p.nombre}</div>
              <div style="color:#475569;font-size:11px;margin-top:2px;">${ETIQUETA_TIPO_PARADA[p.tipo]}</div>
              <div style="color:#0284C7;font-size:11px;margin-top:4px;">${p.motivo}</div>
            </div>`
          )
          .addTo(group);
      } else {
        const bg = isDone ? '#15803D' : isActive ? '#0284C7' : '#F59E0B';
        const stopIcon = L.divIcon({
          className: 'sirius-stop-marker',
          html: `<div style="transform:translate(-50%,-50%);width:28px;height:28px;border-radius:9999px;background:${bg};color:#FFFFFF;border:2.5px solid #FFFFFF;box-shadow:0 4px 10px rgba(15,41,66,0.28);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;font-family:monospace;">${
            isDone ? '✓' : p.orden
          }</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        L.marker([p.lat, p.lon], { icon: stopIcon })
          .bindPopup(
            `<div style="font-family:system-ui,sans-serif;min-width:170px;">
              <div style="font-weight:700;color:#0F2942;font-size:12px;">Parada #${p.orden} · ${p.nombre}</div>
              <div style="color:#475569;font-size:11px;margin-top:2px;">${ETIQUETA_TIPO_PARADA[p.tipo]}</div>
              <div style="color:#0F2942;font-size:11px;margin-top:4px;">${p.motivo}</div>
              ${p.llegadaAST ? `<div style="color:#15803D;font-size:10px;margin-top:4px;font-family:monospace;">Llegada: ${p.llegadaAST}</div>` : ''}
            </div>`
          )
          .addTo(group);
      }
    });

    // Marcador de vehículo con halo azul Uber-style
    const pos = misionActiva.posicionActual ??
      (paradasVisibles[0] ? { lat: paradasVisibles[0].lat, lon: paradasVisibles[0].lon } : undefined);
    if (pos) {
      const carIcon = L.divIcon({
        className: 'sirius-car-marker',
        html: `<div style="transform:translate(-50%,-50%);width:44px;height:44px;border-radius:9999px;background:rgba(2,132,199,0.22);display:flex;align-items:center;justify-content:center;">
          <div style="width:28px;height:28px;border-radius:9px;background:#0F2942;border:2.5px solid #FFFFFF;box-shadow:0 4px 12px rgba(15,41,66,0.4);display:flex;align-items:center;justify-content:center;color:#FFFFFF;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>
          </div>
        </div>`,
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      });
      L.marker([pos.lat, pos.lon], { icon: carIcon, zIndexOffset: 500 })
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;">
            <div style="font-weight:700;color:#0F2942;font-size:12px;">${misionActiva.vehiculoEtiqueta || 'Vehículo de misión'}</div>
            <div style="color:#475569;font-size:11px;">Chofer: ${misionActiva.choferNombre || 'Por asignar'}</div>
          </div>`
        )
        .addTo(group);
    }

    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 13 });
    }
    setTimeout(() => {
      map.invalidateSize();
    }, 80);
  }, [misionActiva, paradasVisibles, geometriaVisible, canUseGoogleMaps]);

  const recenterMap = () => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 13 });
    }
  };

  const paradaActiva = useMemo(() => {
    if (!misionActiva) return null;
    const list = misionActiva.paradas ?? [];
    return (
      list.find((p) => p.estado === 'en_progreso') ??
      list.find((p) => p.estado === 'pendiente') ??
      null
    );
  }, [misionActiva]);

  const capturaGpsNavegador = (): Promise<{ lat: number; lon: number } | undefined> =>
    new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve(undefined);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        () => resolve(undefined),
        { enableHighAccuracy: true, timeout: 3500 }
      );
    });

  const handleIniciarRuta = async () => {
    if (!misionActiva) return;
    setActionError(null);
    setActionSuccess(null);
    setIsSubmitting(true);
    try {
      const gpsActual = await capturaGpsNavegador();
      await onIniciarRuta({ misionId: misionActiva.id, gpsActual });
      setActionSuccess('Ruta de misión iniciada. Navegación activa.');
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudo iniciar la ruta.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegistrarParada = async (omitir = false) => {
    if (!misionActiva || !paradaActiva) return;
    setActionError(null);
    setActionSuccess(null);
    setIsSubmitting(true);
    try {
      const gpsActual = await capturaGpsNavegador();
      await onRegistrarParada({
        misionId: misionActiva.id,
        paradaId: paradaActiva.id,
        notaChofer: notaParada.trim() || undefined,
        omitir,
        gpsActual: gpsActual ?? { lat: paradaActiva.lat, lon: paradaActiva.lon },
      });
      setNotaParada('');
      setActionSuccess(
        omitir
          ? `Parada #${paradaActiva.orden} marcada como omitida.`
          : `Llegada registrada en parada #${paradaActiva.orden}.`
      );
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudo registrar la parada.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinalizarRuta = async () => {
    if (!misionActiva) return;
    setActionError(null);
    setActionSuccess(null);
    setIsSubmitting(true);
    try {
      await onFinalizarRuta({
        misionId: misionActiva.id,
        notaCierre: notaParada.trim() || undefined,
      });
      setNotaParada('');
      setActionSuccess('Carta de ruta finalizada correctamente.');
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudo finalizar la ruta.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAprobarConMargenYParadas = async () => {
    if (!misionActiva || !onAprobarCartaRuta) return;
    setActionError(null);
    setActionSuccess(null);
    setIsSubmitting(true);
    try {
      await onAprobarCartaRuta({
        misionId: misionActiva.id,
        margenCombustiblePct: draftMargenPct,
        paradas: draftParadas,
        distanciaTotalKm: combustibleCalculado.distanciaTotalKm,
        duracionEstimadaMin: draftTrazo.duracionEstimadaMin,
        geometriaRuta: geometriaVisible,
      });
      setMostrarEditorParadas(false);
      setActionSuccess(
        `Carta de ruta aprobada con +${draftMargenPct}% de combustible y ${draftParadas.length} paradas.`
      );
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudo aprobar la carta de ruta.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGuardarCambiosPendiente = async () => {
    if (!misionActiva) return;
    setActionError(null);
    setActionSuccess(null);
    setIsSubmitting(true);
    try {
      await onGuardarSolicitud({
        id: misionActiva.id,
        nombre: misionActiva.nombre,
        zona: misionActiva.zona,
        provincia: misionActiva.provincia,
        fechaInicio: misionActiva.fechaInicio,
        fechaFin: misionActiva.fechaFin,
        rutaIds: misionActiva.rutaIds,
        notas: misionActiva.notas,
        choferPersonalId: misionActiva.choferPersonalId,
        vehiculoId: misionActiva.vehiculoId,
        origen: misionActiva.origen,
        paradas: draftParadas,
        margenCombustiblePct: draftMargenPct,
        distanciaTotalKm: combustibleCalculado.distanciaTotalKm,
        duracionEstimadaMin: draftTrazo.duracionEstimadaMin,
        geometriaRuta: geometriaVisible,
      });
      setActionSuccess('Paradas y margen de combustible actualizados en el trazo.');
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNegar = async () => {
    if (!misionActiva || !onNegarCartaRuta) return;
    setActionError(null);
    setIsSubmitting(true);
    try {
      await onNegarCartaRuta({
        misionId: misionActiva.id,
        motivoNegacion,
      });
      setIsNegarOpen(false);
      setMotivoNegacion('');
      setActionSuccess('Solicitud de carta de ruta negada con motivo auditado.');
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudo negar la solicitud.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEnviarComentario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!misionActiva || !comentarioTexto.trim()) return;
    setActionError(null);
    setIsSubmitting(true);
    try {
      await onAgregarComentario({ misionId: misionActiva.id, mensaje: comentarioTexto });
      setComentarioTexto('');
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudo enviar el comentario.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAgregarParadaInline = () => {
    const lat = Number(inlineLat);
    const lon = Number(inlineLon);
    if (!inlineNombre.trim()) {
      setActionError('Indica el nombre de la parada a añadir.');
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setActionError('Coordenadas lat/lon inválidas para la parada.');
      return;
    }
    setActionError(null);
    const nueva: ParadaCartaRuta = {
      id: `par-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      orden: draftParadas.length + 1,
      tipo: inlineTipo,
      nombre: inlineNombre.trim(),
      direccion: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      lat,
      lon,
      motivo: inlineMotivo.trim() || ETIQUETA_TIPO_PARADA[inlineTipo],
      estado: 'pendiente',
    };
    const insertIdx = Math.max(1, draftParadas.length - 1);
    const copia = [...draftParadas];
    copia.splice(insertIdx, 0, nueva);
    setDraftParadas(normalizarOrdenParadas(copia));
    setInlineNombre('');
    setInlineMotivo('');
  };

  const pendientesCount = misionesHidratadas.filter(
    (m) => m.estadoAprobacion === 'pendiente_aprobacion'
  ).length;

  return (
    <section className="space-y-4">
      {/* Header limpio móvil-first */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F2942] leading-tight">
            <SplitText text="Carta de Ruta y Seguimiento" delay={18} duration={0.4} fromY={10} />
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-[#475569]">
            {esAprobador
              ? `Configura paradas, ajusta el margen de combustible antes de aprobar y monitorea el recorrido (${misionesHidratadas.length} misiones).`
              : 'Inicia tu ruta aprobada, navega parada por parada y confirma llegadas en campo.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsModalSolicitudOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors min-h-[44px] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Nueva solicitud de ruta
          </button>
        </div>
      </div>

      {/* Filtros rápidos + selector móvil */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200/80 bg-white p-1">
          {[
            { id: 'todas' as const, label: `Todas (${misionesHidratadas.length})` },
            { id: 'pendiente_aprobacion' as const, label: `Pendientes (${pendientesCount})` },
            { id: 'activas' as const, label: 'Aprobadas / En curso' },
            { id: 'finalizadas' as const, label: 'Cerradas' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroEstado(f.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold min-h-[36px] whitespace-nowrap transition-colors ${
                filtroEstado === f.id
                  ? 'bg-[#0F2942] text-white'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {!isOnline && (
          <span className="text-xs font-medium text-[#B45309]">
            Sin conexión · Usando trazado geométrico offline
          </span>
        )}
      </div>

      {actionError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-[#15803D] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {!misionActiva ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <Truck className="h-8 w-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-[#0F2942]">
            No hay cartas de ruta en este filtro
          </div>
          <p className="text-xs text-[#475569]">
            Crea una nueva solicitud de carta de ruta o cambia el filtro superior.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[295px_1fr_340px] gap-4 items-start">
          {/* COLUMNA 1: Cola de Cartas de Ruta (Carrusel horizontal en móvil, columna en desktop) */}
          <div className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto lg:max-h-[680px] pb-2 lg:pb-0 snap-x">
            {misionesFiltradas.map((m) => {
              const selected = m.id === misionActiva.id;
              const pct = calcularProgresoCartaRuta(m);
              const stops = m.paradas ?? [];
              const origName = stops[0]?.nombre || m.origen?.nombre || 'Base';
              const destName = stops[stops.length - 1]?.nombre || m.provincia;
              const estadoTag =
                m.estadoAprobacion === 'pendiente_aprobacion'
                  ? { label: 'Pendiente', cls: 'bg-amber-50 text-[#B45309]' }
                  : m.estadoAprobacion === 'negada'
                  ? { label: 'Negada', cls: 'bg-rose-50 text-[#DC2626]' }
                  : m.estadoRuta === 'en_curso'
                  ? { label: 'En ruta', cls: 'bg-sky-50 text-[#0284C7]' }
                  : m.estadoRuta === 'finalizada'
                  ? { label: 'Finalizada', cls: 'bg-emerald-50 text-[#15803D]' }
                  : { label: 'Lista', cls: 'bg-slate-100 text-[#0F2942]' };

              return (
                <div
                  key={m.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedMisionId(m.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMisionId(m.id);
                    }
                  }}
                  className={`min-w-[270px] sm:min-w-[290px] lg:min-w-0 snap-start rounded-2xl border p-3.5 transition-all cursor-pointer bg-white space-y-3 ${
                    selected
                      ? 'border-[#0284C7] ring-2 ring-[#0284C7]/20 shadow-sm'
                      : 'border-slate-200/90 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-7 w-7 rounded-lg bg-[#F1F5F9] flex items-center justify-center text-[#0F2942] shrink-0">
                        <Truck className="h-3.5 w-3.5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-[#0F2942] truncate">
                        #{m.codigoCarta}
                      </span>
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${estadoTag.cls}`}
                    >
                      {estadoTag.label}
                    </span>
                  </div>

                  {/* Barra de progreso visual Base -> Camión -> Destino (inspirada en referencia) */}
                  <div className="space-y-1.5">
                    <div className="relative h-4 flex items-center">
                      <div className="w-full h-1 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-[#0F2942] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="absolute left-0 h-2.5 w-2.5 rounded-full bg-[#0F2942] ring-2 ring-white" />
                      <span
                        className="absolute -translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-md bg-white border border-slate-200 shadow-sm text-[#0F2942]"
                        style={{ left: `${Math.max(10, Math.min(90, pct))}%` }}
                      >
                        <Truck className="h-3 w-3" />
                      </span>
                      <span className="absolute right-0 h-2.5 w-2.5 rounded-full bg-[#0284C7] ring-2 ring-white" />
                    </div>
                    <div className="flex items-start justify-between gap-2 text-[11px] leading-tight">
                      <span className="text-[#475569] truncate max-w-[46%]">{origName}</span>
                      <span className="text-[#0F2942] font-medium truncate max-w-[46%] text-right">
                        {destName}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-7 w-7 rounded-full bg-[#0F2942] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {obtenerIniciales(m.choferNombre)}
                      </div>
                      <div className="min-w-0 leading-tight">
                        <div className="text-xs font-semibold text-[#0F2942] truncate">
                          {m.choferNombre || 'Sin chofer'}
                        </div>
                        <div className="font-mono text-[10px] text-[#475569] tabular-nums">
                          {m.distanciaTotalKm?.toFixed(1)} km · +{m.margenCombustiblePct ?? 15}% comb.
                        </div>
                      </div>
                    </div>

                    {m.choferTelefono && (
                      <a
                        href={`tel:${m.choferTelefono}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Llamar a ${m.choferNombre || 'chofer'}`}
                        className="h-9 w-9 rounded-xl border border-slate-200 flex items-center justify-center text-[#0F2942] hover:bg-slate-50 shrink-0"
                      >
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* COLUMNA 2: Mapa Interactivo Uber-Style */}
          <div className="relative rounded-3xl border border-slate-200/90 bg-white overflow-hidden shadow-sm">
            {/* Barra superior compacta sobre el mapa */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-white">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#0F2942] truncate">
                  {misionActiva.nombre}
                </div>
                <div className="text-[11px] text-[#475569] font-mono tabular-nums">
                  {combustibleCalculado.distanciaTotalKm} km · ~
                  {draftTrazo.duracionEstimadaMin || misionActiva.duracionEstimadaMin || 45} min ·{' '}
                  {paradasVisibles.length} paradas ·{' '}
                  {isRecalcDraft
                    ? 'Trazando...'
                    : canUseGoogleMaps
                    ? 'Google Maps'
                    : draftTrazo.source === 'osrm'
                    ? 'OSRM'
                    : 'Ruta RD'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {misionActiva.estadoRuta === 'en_curso' && onActualizarPosicionGps && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!liveGpsActive) {
                        const pos = await capturaGpsNavegador();
                        if (pos) {
                          await onActualizarPosicionGps({
                            misionId: misionActiva.id,
                            gpsActual: pos,
                          }).catch(() => {});
                        }
                      }
                      setLiveGpsActive((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold min-h-[38px] whitespace-nowrap transition-colors ${
                      liveGpsActive
                        ? 'border-emerald-300 bg-emerald-50 text-[#15803D]'
                        : 'border-slate-200 bg-white text-[#0F2942] hover:border-[#0284C7]'
                    }`}
                  >
                    <Radio className={`h-3.5 w-3.5 ${liveGpsActive ? 'animate-pulse text-[#15803D]' : 'text-[#0284C7]'}`} />
                    {liveGpsActive ? 'GPS en vivo ON' : 'Activar GPS en vivo'}
                  </button>
                )}
                <a
                  href={buildGoogleMapsMultiStopUrl(paradasVisibles)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] min-h-[38px] whitespace-nowrap shrink-0"
                >
                  <Navigation className="h-3.5 w-3.5 text-[#0284C7]" />
                  Abrir GPS
                  <ExternalLink className="h-3 w-3 opacity-70" />
                </a>
              </div>
            </div>
            {gpsStatusText && (
              <div className="px-4 py-1.5 bg-emerald-50/70 border-b border-emerald-100 text-[11px] font-medium text-[#15803D] flex items-center justify-between gap-2">
                <span>{gpsStatusText}</span>
                {misionActiva.posicionActual && (
                  <span className="font-mono text-[10px]">
                    {misionActiva.posicionActual.lat.toFixed(4)}, {misionActiva.posicionActual.lon.toFixed(4)}
                  </span>
                )}
              </div>
            )}

            <div className="relative h-[340px] sm:h-[420px] lg:h-[600px] w-full">
              {canUseGoogleMaps ? (
                <GoogleCartaRutaMap
                  misionId={misionActiva.id}
                  paradas={paradasVisibles}
                  estadoAprobacion={misionActiva.estadoAprobacion}
                  estadoRuta={misionActiva.estadoRuta}
                  posicionActual={misionActiva.posicionActual}
                  vehiculoEtiqueta={misionActiva.vehiculoEtiqueta}
                  choferNombre={misionActiva.choferNombre}
                  fallbackCenter={{
                    lat: empresa.baseLat || 18.4861,
                    lon: empresa.baseLon || -69.9312,
                  }}
                  onRouteMetrics={({ distanciaTotalKm, duracionEstimadaMin }) => {
                    setDraftTrazo((prev) => ({
                      ...prev,
                      distanciaTotalKm,
                      duracionEstimadaMin,
                      source: 'google',
                    }));
                  }}
                />
              ) : (
                <>
                  <div ref={mapContainerRef} className="h-full w-full z-0" />

                  {/* Controles de zoom + recentrado estilo referencia (respaldo offline) */}
                  <div className="absolute bottom-4 right-4 z-[400] flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/95 backdrop-blur px-2 py-1.5 shadow-md">
                    <button
                      type="button"
                      onClick={recenterMap}
                      aria-label="Centrar ruta completa"
                      className="h-8 w-8 rounded-xl flex items-center justify-center text-[#0F2942] hover:bg-slate-100"
                    >
                      <LocateFixed className="h-4 w-4 text-[#0284C7]" />
                    </button>
                    <div className="h-4 w-px bg-slate-200" />
                    <button
                      type="button"
                      onClick={() => mapRef.current?.zoomOut()}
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
                      onClick={() => mapRef.current?.zoomIn()}
                      aria-label="Acercar mapa"
                      className="h-8 w-8 rounded-xl flex items-center justify-center text-[#0F2942] hover:bg-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Barra móvil de acción rápida tipo Uber bajo el mapa */}
            <div className="lg:hidden border-t border-slate-100 bg-white p-3.5 space-y-2.5">
              {misionActiva.estadoAprobacion === 'aprobada' && misionActiva.estadoRuta === 'por_iniciar' && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleIniciarRuta}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0F2942] px-4 py-3 text-sm font-bold text-white hover:bg-[#0284C7] min-h-[48px] disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  {isSubmitting ? 'Iniciando ruta...' : 'Iniciar ruta de misión'}
                </button>
              )}

              {misionActiva.estadoAprobacion === 'aprobada' && misionActiva.estadoRuta === 'en_curso' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {paradaActiva && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleRegistrarParada(false)}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0284C7] px-4 py-3 text-sm font-bold text-white hover:bg-[#0369A1] min-h-[48px] disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      Llegué a #{paradaActiva.orden}: {paradaActiva.nombre}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleFinalizarRuta}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 min-h-[48px] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Finalizar ruta de misión
                  </button>
                </div>
              )}

              {misionActiva.estadoAprobacion === 'pendiente_aprobacion' && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-[#B45309] font-medium">
                  Pendiente de aprobación: configura paradas y margen de combustible abajo antes de aprobar.
                </div>
              )}

              <div className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-[#F8FAFC] p-1">
                {[
                  { id: 'ruta' as const, label: `Paradas (${paradasVisibles.length})` },
                  { id: 'combustible' as const, label: 'Combustible' },
                  { id: 'actividad' as const, label: 'Actividad' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMobilePanelTab(t.id)}
                    className={`rounded-xl py-2 text-xs font-semibold min-h-[38px] ${
                      mobilePanelTab === t.id
                        ? 'bg-[#0F2942] text-white'
                        : 'text-[#475569]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* COLUMNA 3: Panel de Chofer, Combustible, Paradas Configurables y Actividad */}
          <div className="space-y-4">
            {/* Card 1: Chofer y Vehículo */}
            <div className="rounded-3xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 rounded-full bg-[#0F2942] text-white text-sm font-bold flex items-center justify-center shrink-0">
                    {obtenerIniciales(misionActiva.choferNombre)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0F2942] truncate">
                      {misionActiva.choferNombre || 'Chofer por asignar'}
                    </div>
                    <div className="text-xs text-[#475569] truncate">
                      {misionActiva.vehiculoEtiqueta || 'Vehículo asignado'}
                      {misionActiva.vehiculoPlaca ? ` · ${misionActiva.vehiculoPlaca}` : ''}
                    </div>
                  </div>
                </div>
                {misionActiva.choferTelefono && (
                  <a
                    href={`tel:${misionActiva.choferTelefono}`}
                    className="h-10 w-10 rounded-xl border border-slate-200 flex items-center justify-center text-[#0F2942] hover:bg-slate-50 shrink-0"
                    aria-label="Llamar chofer"
                  >
                    <Phone className="h-4 w-4" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-slate-100">
                <span className="text-[#475569]">
                  Aprobación:{' '}
                  <strong className="text-[#0F2942]">
                    {ETIQUETA_ESTADO_APROBACION[misionActiva.estadoAprobacion ?? 'aprobada']}
                  </strong>
                </span>
                <span className="text-[#475569]">
                  Ruta:{' '}
                  <strong className="text-[#0284C7]">
                    {ETIQUETA_ESTADO_RUTA[misionActiva.estadoRuta ?? 'por_iniciar']}
                  </strong>
                </span>
              </div>

              {misionActiva.estadoAprobacion === 'negada' && misionActiva.motivoNegacion && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <strong>Motivo de negación:</strong> {misionActiva.motivoNegacion}
                </div>
              )}

              {/* Controles desktop de ejecución del chofer */}
              <div className="hidden lg:block space-y-2 pt-1">
                {misionActiva.estadoAprobacion === 'aprobada' &&
                  misionActiva.estadoRuta === 'por_iniciar' && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleIniciarRuta}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0284C7] min-h-[44px] disabled:opacity-50"
                    >
                      <Play className="h-4 w-4" />
                      {isSubmitting ? 'Iniciando ruta...' : 'Iniciar ruta de misión'}
                    </button>
                  )}

                {misionActiva.estadoAprobacion === 'aprobada' &&
                  misionActiva.estadoRuta === 'en_curso' && (
                    <div className="space-y-2">
                      {paradaActiva && (
                        <>
                          <input
                            type="text"
                            value={notaParada}
                            onChange={(e) => setNotaParada(e.target.value)}
                            placeholder={`Novedad en parada #${paradaActiva.orden} (opcional)`}
                            className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F2942] min-h-[40px]"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => handleRegistrarParada(false)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0284C7] px-3 py-2 text-xs font-bold text-white hover:bg-[#0369A1] min-h-[42px]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Llegué a #{paradaActiva.orden}
                            </button>
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => handleRegistrarParada(true)}
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:text-[#0F2942] min-h-[42px]"
                            >
                              Omitir
                            </button>
                          </div>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleFinalizarRuta}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 min-h-[42px]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Finalizar ruta de misión
                      </button>
                    </div>
                  )}
              </div>
            </div>

            {/* Card 2: Margen de Combustible Manipulable + Aprobación/Negación */}
            <div
              className={`rounded-3xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-sm ${
                mobilePanelTab === 'combustible' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Fuel className="h-4 w-4 text-[#0284C7]" />
                  <span className="text-sm font-bold text-[#0F2942]">
                    Combustible y Margen
                  </span>
                </div>
                <span className="font-mono text-xs font-bold text-[#0284C7] tabular-nums">
                  +{combustibleCalculado.margenCombustiblePct}% reserva
                </span>
              </div>

              {puedeEditarParadasYMargen && (
                <div className="space-y-2 rounded-2xl border border-sky-200 bg-[#F8FAFC] p-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#0F2942]">
                    <span className="flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#0284C7]" />
                      Ajustar margen antes de aprobar
                    </span>
                    <span className="font-mono tabular-nums">{draftMargenPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={MARGEN_COMBUSTIBLE_MIN_PCT}
                    max={MARGEN_COMBUSTIBLE_MAX_PCT}
                    step={1}
                    value={draftMargenPct}
                    onChange={(e) => setDraftMargenPct(Number(e.target.value))}
                    aria-label="Margen de combustible en porcentaje"
                    className="w-full accent-[#0284C7] cursor-pointer"
                  />
                  <div className="flex items-center justify-between gap-1">
                    {[10, 15, 25, 35].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setDraftMargenPct(pct)}
                        className={`flex-1 rounded-lg py-1 font-mono text-[11px] font-semibold min-h-[30px] ${
                          draftMargenPct === pct
                            ? 'bg-[#0F2942] text-white'
                            : 'border border-slate-200 bg-white text-[#475569]'
                        }`}
                      >
                        +{pct}%
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 p-2.5">
                  <div className="text-[10px] text-[#475569]">Base</div>
                  <div className="font-mono font-bold text-[#0F2942] tabular-nums">
                    {combustibleCalculado.combustibleBaseGal.toFixed(2)} gal
                  </div>
                  {esAprobador && (
                    <div className="font-mono text-[10px] text-[#475569] tabular-nums">
                      {formatRD(combustibleCalculado.combustibleBaseRD, empresa.moneda)}
                    </div>
                  )}
                </div>
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 p-2.5">
                  <div className="text-[10px] text-[#475569]">Margen</div>
                  <div className="font-mono font-bold text-[#0284C7] tabular-nums">
                    +{combustibleCalculado.combustibleMargenGal.toFixed(2)} gal
                  </div>
                  {esAprobador && (
                    <div className="font-mono text-[10px] text-[#0284C7] tabular-nums">
                      +{formatRD(combustibleCalculado.combustibleMargenRD, empresa.moneda)}
                    </div>
                  )}
                </div>
                <div className="rounded-xl bg-[#0F2942] text-white p-2.5">
                  <div className="text-[10px] text-white/75">Autorizado</div>
                  <div className="font-mono font-bold tabular-nums">
                    {combustibleCalculado.combustibleTotalAutorizadoGal.toFixed(2)} gal
                  </div>
                  {esAprobador && (
                    <div className="font-mono text-[10px] text-sky-200 tabular-nums">
                      {formatRD(combustibleCalculado.combustibleTotalAutorizadoRD, empresa.moneda)}
                    </div>
                  )}
                </div>
              </div>

              {/* Conciliación real con Viáticos de la Misión / Ruta */}
              <div className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F2942] flex items-center gap-1.5">
                    <Receipt className="h-3.5 w-3.5 text-[#0284C7]" />
                    Viáticos ejecutados ({resumenViaticosMision.totalComprobantes})
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums ${
                      resumenViaticosMision.excedido ? 'text-[#DC2626]' : 'text-[#15803D]'
                    }`}
                  >
                    {resumenViaticosMision.pctCombustible}% usado
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      resumenViaticosMision.excedido ? 'bg-[#DC2626]' : 'bg-[#0284C7]'
                    }`}
                    style={{ width: `${Math.min(100, resumenViaticosMision.pctCombustible)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                  <span className="font-mono tabular-nums">
                    Combustible:{' '}
                    <strong className="text-[#0F2942]">
                      {esAprobador
                        ? formatRD(resumenViaticosMision.combustibleRD, empresa.moneda)
                        : `${resumenViaticosMision.galonesRegistrados} gal`}
                    </strong>
                  </span>
                  {resumenViaticosMision.peajeYOtrosRD > 0 && esAprobador && (
                    <span className="font-mono tabular-nums">
                      Peaje/Otros:{' '}
                      <strong className="text-[#0F2942]">
                        {formatRD(resumenViaticosMision.peajeYOtrosRD, empresa.moneda)}
                      </strong>
                    </span>
                  )}
                </div>
                {onRegistrarViaticoDesdeRuta && misionActiva.estadoAprobacion === 'aprobada' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => abrirViaticoParaMision('Combustible')}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-white border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] min-h-[36px]"
                    >
                      <Fuel className="h-3.5 w-3.5 text-[#0284C7]" />
                      + Combustible
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirViaticoParaMision('Peaje')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-white border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] min-h-[36px]"
                    >
                      + Peaje
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirViaticoParaMision('Dieta')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-white border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] min-h-[36px]"
                    >
                      + Dieta
                    </button>
                  </div>
                )}
              </div>

              {puedeEditarParadasYMargen && (
                <div className="space-y-2 pt-1">
                  {misionActiva.estadoAprobacion === 'pendiente_aprobacion' ? (
                    <>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={handleAprobarConMargenYParadas}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 min-h-[42px] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Aprobar Carta
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => setIsNegarOpen((prev) => !prev)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-[#DC2626] hover:bg-rose-100 min-h-[42px]"
                        >
                          <XCircle className="h-4 w-4" />
                          Negar
                        </button>
                      </div>

                      {isNegarOpen && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                          <textarea
                            rows={2}
                            value={motivoNegacion}
                            onChange={(e) => setMotivoNegacion(e.target.value)}
                            placeholder="Motivo obligatorio de negación..."
                            className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs text-[#0F2942]"
                          />
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={handleNegar}
                            className="w-full rounded-xl bg-[#DC2626] px-3 py-2 text-xs font-bold text-white min-h-[38px]"
                          >
                            Confirmar negación
                          </button>
                        </div>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleGuardarCambiosPendiente}
                      className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F2942] hover:border-[#0284C7] min-h-[40px]"
                    >
                      Guardar ajuste de paradas / margen
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Card 3: Paradas de la Carta de Ruta (vista + editor inline antes de iniciar) */}
            <div
              className={`rounded-3xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-sm ${
                mobilePanelTab === 'ruta' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#0284C7]" />
                  <span className="text-sm font-bold text-[#0F2942]">
                    Paradas ({paradasVisibles.length})
                  </span>
                </div>
                {puedeEditarParadasYMargen && (
                  <button
                    type="button"
                    onClick={() => setMostrarEditorParadas((prev) => !prev)}
                    className="text-xs font-semibold text-[#0284C7] hover:underline"
                  >
                    {mostrarEditorParadas ? 'Ocultar editor' : 'Configurar paradas'}
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {paradasVisibles.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`rounded-xl border px-3 py-2 text-xs flex items-start justify-between gap-2 ${
                      p.estado === 'en_progreso'
                        ? 'border-[#0284C7] bg-sky-50/70'
                        : p.estado === 'completada'
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200/80 bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold text-white ${
                          p.estado === 'completada'
                            ? 'bg-[#15803D]'
                            : p.estado === 'en_progreso'
                            ? 'bg-[#0284C7]'
                            : 'bg-[#0F2942]'
                        }`}
                      >
                        {p.estado === 'completada' ? '✓' : p.orden}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#0F2942] truncate">{p.nombre}</div>
                        <div className="text-[11px] text-[#475569] truncate">
                          {ETIQUETA_TIPO_PARADA[p.tipo]} · {p.motivo}
                        </div>
                        {p.llegadaAST && (
                          <div className="font-mono text-[10px] text-[#15803D] mt-0.5">
                            {p.llegadaAST}
                          </div>
                        )}
                        {onRegistrarViaticoDesdeRuta &&
                          misionActiva.estadoAprobacion === 'aprobada' &&
                          (p.tipo === 'combustible' || p.tipo === 'peaje' || p.tipo === 'descanso') && (
                            <button
                              type="button"
                              onClick={() =>
                                abrirViaticoParaMision(
                                  p.tipo === 'combustible'
                                    ? 'Combustible'
                                    : p.tipo === 'peaje'
                                    ? 'Peaje'
                                    : 'Dieta',
                                  `Parada #${p.orden}: ${p.nombre}`
                                )
                              }
                              className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#0284C7] hover:underline"
                            >
                              <Receipt className="h-3 w-3" />
                              Registrar viático de parada
                            </button>
                          )}
                      </div>
                    </div>

                    {puedeEditarParadasYMargen && mostrarEditorParadas && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setDraftParadas((prev) => reordenarParadasCartaRuta(prev, idx, idx - 1))
                          }
                          aria-label="Subir parada"
                          className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-[#475569] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === paradasVisibles.length - 1}
                          onClick={() =>
                            setDraftParadas((prev) => reordenarParadasCartaRuta(prev, idx, idx + 1))
                          }
                          aria-label="Bajar parada"
                          className="h-7 w-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-[#475569] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        {paradasVisibles.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftParadas((prev) =>
                                normalizarOrdenParadas(prev.filter((x) => x.id !== p.id))
                              )
                            }
                            aria-label="Quitar parada"
                            className="h-7 w-7 rounded-lg border border-rose-200 bg-white flex items-center justify-center text-[#DC2626]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {puedeEditarParadasYMargen && mostrarEditorParadas && (
                <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2.5">
                  <div className="text-[11px] font-bold text-[#0F2942]">
                    Añadir parada en esta solicitud
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {PRESETS_PARADA_RAPIDA.map((pr) => (
                      <button
                        key={pr.nombre}
                        type="button"
                        onClick={() => {
                          const insertIdx = Math.max(1, draftParadas.length - 1);
                          const copia = [...draftParadas];
                          copia.splice(insertIdx, 0, {
                            id: `par-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            orden: insertIdx + 1,
                            tipo: pr.tipo,
                            nombre: pr.nombre,
                            direccion: pr.direccion,
                            lat: pr.lat,
                            lon: pr.lon,
                            motivo: pr.motivo,
                            estado: 'pendiente',
                          });
                          setDraftParadas(normalizarOrdenParadas(copia));
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-[#0F2942] hover:border-[#0284C7]"
                      >
                        + {pr.nombre}
                      </button>
                    ))}
                  </div>

                  {canUseGoogleMaps ? (
                    <GooglePlaceSearchInput
                      compact
                      placeholder="Buscar lugar en RD con Google Maps..."
                      onSelectPlace={(p) => {
                        setInlineNombre(p.name);
                        setInlineLat(p.lat.toFixed(5));
                        setInlineLon(p.lon.toFixed(5));
                      }}
                    />
                  ) : (
                    <>
                      <div className="flex gap-1.5">
                        <div className="relative flex-1">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
                          <input
                            type="text"
                            value={inlineOsmQuery}
                            onChange={(e) => setInlineOsmQuery(e.target.value)}
                            placeholder="Buscar dirección RD..."
                            className="w-full rounded-lg border border-slate-200 bg-white pl-7 pr-2 py-1.5 text-[11px]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={isSearchingOsm}
                          onClick={async () => {
                            if (!inlineOsmQuery.trim()) return;
                            setIsSearchingOsm(true);
                            try {
                              setInlineOsmResults(await searchAddressOSM(inlineOsmQuery));
                            } finally {
                              setIsSearchingOsm(false);
                            }
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2942]"
                        >
                          {isSearchingOsm ? '...' : 'Buscar'}
                        </button>
                      </div>

                      {inlineOsmResults.length > 0 && (
                        <div className="space-y-1 max-h-24 overflow-y-auto">
                          {inlineOsmResults.map((r, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                setInlineNombre(r.label.split(',')[0] || r.label);
                                setInlineLat(r.lat.toFixed(5));
                                setInlineLon(r.lon.toFixed(5));
                                setInlineOsmResults([]);
                              }}
                              className="w-full text-left rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] text-[#0F2942] hover:border-[#0284C7]"
                            >
                              {r.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={inlineTipo}
                      onChange={(e) => setInlineTipo(e.target.value as TipoParadaCartaRuta)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
                    >
                      {Object.entries(ETIQUETA_TIPO_PARADA)
                        .filter(([k]) => k !== 'origen')
                        .map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      value={inlineNombre}
                      onChange={(e) => setInlineNombre(e.target.value)}
                      placeholder="Nombre parada"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
                    />
                    <input
                      type="text"
                      value={inlineMotivo}
                      onChange={(e) => setInlineMotivo(e.target.value)}
                      placeholder="Motivo / necesidad"
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px]"
                    />
                    <input
                      type="text"
                      value={inlineLat}
                      onChange={(e) => setInlineLat(e.target.value)}
                      placeholder="Lat"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px]"
                    />
                    <input
                      type="text"
                      value={inlineLon}
                      onChange={(e) => setInlineLon(e.target.value)}
                      placeholder="Lon"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-[11px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAgregarParadaInline}
                    className="w-full rounded-xl bg-[#0F2942] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[36px]"
                  >
                    + Agregar al trazo
                  </button>
                </div>
              )}
            </div>

            {/* Card 4: Actividad y comentarios (inspirado en tarjeta Activity de la referencia) */}
            <div
              className={`rounded-3xl border border-slate-200/90 bg-white p-4 space-y-3 shadow-sm ${
                mobilePanelTab === 'actividad' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#0284C7]" />
                  <span className="text-sm font-bold text-[#0F2942]">Actividad</span>
                </div>
                <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                  {misionActiva.actividadesRuta?.length ?? 0}
                </span>
              </div>

              <form onSubmit={handleEnviarComentario} className="flex gap-1.5">
                <input
                  type="text"
                  value={comentarioTexto}
                  onChange={(e) => setComentarioTexto(e.target.value)}
                  placeholder="Dejar comentario o novedad de ruta..."
                  className="flex-1 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F2942] focus:border-[#0284C7] focus:bg-white focus:outline-none min-h-[40px]"
                />
                <button
                  type="submit"
                  disabled={isSubmitting || !comentarioTexto.trim()}
                  aria-label="Enviar comentario"
                  className="h-10 w-10 rounded-xl bg-[#0F2942] text-white flex items-center justify-center hover:bg-[#0284C7] disabled:opacity-40 shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>

              <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
                {(misionActiva.actividadesRuta ?? []).length === 0 ? (
                  <div className="text-xs text-[#475569] py-2">
                    Sin novedades registradas en esta carta de ruta.
                  </div>
                ) : (
                  (misionActiva.actividadesRuta ?? []).map((act) => (
                    <div key={act.id} className="flex items-start gap-2.5 text-xs">
                      <span
                        className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                          act.tipo === 'combustible'
                            ? 'bg-[#0284C7]'
                            : act.tipo === 'parada'
                            ? 'bg-[#15803D]'
                            : 'bg-[#0F2942]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#0F2942] leading-snug">
                          {act.mensaje}
                        </div>
                        <div className="text-[11px] text-[#475569] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{act.autorNombre}</span>
                          <span>·</span>
                          <span className="font-mono text-[10px] inline-flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" />
                            {act.fechaAST}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <SolicitudCartaRutaModal
        isOpen={isModalSolicitudOpen}
        onClose={() => setIsModalSolicitudOpen(false)}
        rol={rol}
        empresa={empresa}
        rutas={rutas}
        vehiculos={vehiculos}
        personal={personal}
        defaultRutaId={rutas[0]?.id}
        onGuardar={async (datos) => {
          const creada = await onGuardarSolicitud(datos);
          setSelectedMisionId(creada.id);
          setActionSuccess(
            creada.estadoAprobacion === 'aprobada'
              ? `Carta de ruta ${creada.codigoCarta} emitida y aprobada.`
              : `Solicitud ${creada.codigoCarta} enviada a aprobación.`
          );
        }}
      />
    </section>
  );
};
