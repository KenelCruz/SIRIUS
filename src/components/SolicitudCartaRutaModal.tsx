import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Fuel,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  calcularCombustibleCartaRuta,
  calcularDistanciaTotalDesdeParadasKm,
  construirOrigenDesdeEmpresa,
  construirParadasInicialesDesdeRutas,
  ETIQUETA_TIPO_PARADA,
  MARGEN_COMBUSTIBLE_DEFAULT_PCT,
  MARGEN_COMBUSTIBLE_MAX_PCT,
  MARGEN_COMBUSTIBLE_MIN_PCT,
  normalizarOrdenParadas,
  obtenerFechaHoyAST,
  reordenarParadasCartaRuta,
} from '../domain';
import type {
  Empresa,
  EmpresaTecnico,
  ParadaCartaRuta,
  Personal,
  RolEmpresa,
  Ruta,
  RutaTecnico,
  TipoParadaCartaRuta,
  Vehiculo,
  VehiculoTecnico,
} from '../types/domain';
import { formatRD } from '../utils/geodesy';
import { searchAddressOSM, type AddressSearchResult } from '../utils/osmGeocode';
import { fetchMultiWaypointRouteOSM } from '../utils/routingEngine';
import { useGoogleMapsEnabled } from '../utils/googleMaps';
import { GooglePlaceSearchInput } from './maps/GooglePlaceSearchInput';

const PRESETS_PARADAS_RD: Array<{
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
    direccion: 'Autopista Las Américas Km 18, Santo Domingo Este',
    lat: 18.4652,
    lon: -69.7285,
    motivo: 'Abastecimiento de combustible corredor Este',
  },
  {
    tipo: 'peaje',
    nombre: 'Peaje Autovía del Este · Boca Chica',
    direccion: 'Autovía del Este Km 32, RD Vial',
    lat: 18.4488,
    lon: -69.5912,
    motivo: 'Paso por estación de peaje RD Vial',
  },
  {
    tipo: 'combustible',
    nombre: 'Estación TotalEnergies Autopista Duarte',
    direccion: 'Autopista Duarte Km 24, Pedro Brand',
    lat: 18.5675,
    lon: -70.0956,
    motivo: 'Carga de combustible salida Cibao / Norte',
  },
  {
    tipo: 'recogida_equipo',
    nombre: 'Punto de Acopio Bonao',
    direccion: 'Autopista Duarte Km 85, Bonao',
    lat: 18.9369,
    lon: -70.4092,
    motivo: 'Recogida de equipo GNSS / personal de apoyo',
  },
  {
    tipo: 'peaje',
    nombre: 'Peaje 6 de Noviembre',
    direccion: 'Autopista 6 de Noviembre Km 14, San Cristóbal',
    lat: 18.4265,
    lon: -70.0568,
    motivo: 'Paso corredor Sur',
  },
];

interface SolicitudCartaRutaModalProps {
  isOpen: boolean;
  onClose: () => void;
  rol: RolEmpresa;
  empresa: Pick<Empresa | EmpresaTecnico, 'nombre' | 'direccionBase' | 'baseLat' | 'baseLon' | 'moneda'>;
  rutas: Array<Pick<Ruta | RutaTecnico, 'id' | 'nombre' | 'codigoParcela' | 'ubicacion' | 'provincia' | 'centroid'>>;
  vehiculos: Array<Vehiculo | VehiculoTecnico>;
  personal: Personal[];
  defaultRutaId?: string;
  onGuardar: (datos: {
    nombre: string;
    zona: string;
    provincia: string;
    fechaInicio: string;
    fechaFin: string;
    rutaIds: string[];
    notas?: string;
    choferPersonalId?: string;
    vehiculoId?: string;
    origen: { nombre: string; direccion: string; lat: number; lon: number };
    paradas: ParadaCartaRuta[];
    margenCombustiblePct: number;
    distanciaTotalKm: number;
    duracionEstimadaMin: number;
    geometriaRuta: [number, number][];
    aprobarInmediatamente?: boolean;
  }) => Promise<void>;
}

export const SolicitudCartaRutaModal: React.FC<SolicitudCartaRutaModalProps> = ({
  isOpen,
  onClose,
  rol,
  empresa,
  rutas,
  vehiculos,
  personal,
  defaultRutaId,
  onGuardar,
}) => {
  const hoy = useMemo(() => obtenerFechaHoyAST(), []);
  const origenBase = useMemo(() => construirOrigenDesdeEmpresa(empresa), [empresa]);
  const puedeAprobarDirecto = rol === 'admin' || rol === 'coordinador';
  const canUseGoogleMaps = useGoogleMapsEnabled(true);

  const choferes = useMemo(
    () => personal.filter((p) => p.activo && (p.cargo === 'chofer' || p.cargo === 'jefe_brigada' || p.cargo === 'tecnico')),
    [personal]
  );

  const [nombre, setNombre] = useState('');
  const [zona, setZona] = useState('Este / Operativa');
  const [provincia, setProvincia] = useState(rutas[0]?.provincia || 'Santo Domingo');
  const [fechaInicio, setFechaInicio] = useState(hoy);
  const [fechaFin, setFechaFin] = useState(hoy);
  const [rutaSeleccionadaIds, setRutaSeleccionadaIds] = useState<string[]>([]);
  const [choferPersonalId, setChoferPersonalId] = useState('');
  const [vehiculoId, setVehiculoId] = useState('');
  const [margenCombustiblePct, setMargenCombustiblePct] = useState(MARGEN_COMBUSTIBLE_DEFAULT_PCT);
  const [notas, setNotas] = useState('');
  const [aprobarAlGuardar, setAprobarAlGuardar] = useState(false);

  const [paradas, setParadas] = useState<ParadaCartaRuta[]>([]);
  const [trazoRuta, setTrazoRuta] = useState<{
    distanciaTotalKm: number;
    duracionEstimadaMin: number;
    geometriaRuta: [number, number][];
    source: 'osrm' | 'offline';
  }>({ distanciaTotalKm: 0, duracionEstimadaMin: 0, geometriaRuta: [], source: 'offline' });
  const [isRecalculating, setIsRecalculating] = useState(false);

  // Nueva parada manual / búsqueda OSM
  const [nuevoTipo, setNuevoTipo] = useState<TipoParadaCartaRuta>('combustible');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevaDireccion, setNuevaDireccion] = useState('');
  const [nuevoMotivo, setNuevoMotivo] = useState('');
  const [nuevoLat, setNuevoLat] = useState('18.4700');
  const [nuevoLon, setNuevoLon] = useState('-69.7500');
  const [busquedaOsm, setBusquedaOsm] = useState('');
  const [resultadosOsm, setResultadosOsm] = useState<AddressSearchResult[]>([]);
  const [isSearchingOsm, setIsSearchingOsm] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const rutaInicial = (defaultRutaId ? rutas.find((r) => r.id === defaultRutaId) : undefined) ?? rutas[0];
    const choferDef =
      personal.find((p) => p.activo && p.cargo === 'chofer') ?? personal.find((p) => p.activo);
    const vehDef = vehiculos.find((v) => v.estado === 'disponible') ?? vehiculos[0];

    setNombre(rutaInicial ? `Misión ${rutaInicial.provincia} — ${rutaInicial.nombre}` : 'Nueva Carta de Ruta');
    setZona(rutaInicial?.provincia ? `Zona ${rutaInicial.provincia}` : 'Corredor Nacional');
    setProvincia(rutaInicial?.provincia || 'Santo Domingo');
    setFechaInicio(hoy);
    setFechaFin(hoy);
    setRutaSeleccionadaIds(rutaInicial ? [rutaInicial.id] : []);
    setChoferPersonalId(choferDef?.id ?? '');
    setVehiculoId(vehDef?.id ?? '');
    setMargenCombustiblePct(MARGEN_COMBUSTIBLE_DEFAULT_PCT);
    setNotas('');
    setAprobarAlGuardar(false);
    setErrorMsg(null);
    setResultadosOsm([]);
    setBusquedaOsm('');

    const iniciales = construirParadasInicialesDesdeRutas({
      rutas: rutas as Ruta[],
      rutaIds: rutaInicial ? [rutaInicial.id] : [],
      origen: origenBase,
    });
    setParadas(iniciales);
  }, [isOpen, defaultRutaId, rutas, personal, vehiculos, hoy, origenBase]);

  // Recalcular ruta multi-parada en OSRM / offline cuando cambien las paradas
  useEffect(() => {
    if (!isOpen || paradas.length < 2) return;
    let active = true;
    setIsRecalculating(true);
    const offlineImmediate = calcularDistanciaTotalDesdeParadasKm(origenBase, paradas);
    setTrazoRuta({ ...offlineImmediate, source: 'offline' });

    const waypoints = paradas.map((p) => ({ lat: p.lat, lon: p.lon }));
    fetchMultiWaypointRouteOSM(waypoints)
      .then((res) => {
        if (!active) return;
        setTrazoRuta({
          distanciaTotalKm: res.distanceTotalKm,
          duracionEstimadaMin: res.durationMin,
          geometriaRuta: res.coordinates,
          source: res.source,
        });
      })
      .finally(() => {
        if (active) setIsRecalculating(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, paradas, origenBase]);

  const vehiculoActual = useMemo(
    () => vehiculos.find((v) => v.id === vehiculoId) ?? vehiculos[0],
    [vehiculos, vehiculoId]
  );

  const kmPorGal =
    vehiculoActual && 'kmPorGal' in vehiculoActual && typeof vehiculoActual.kmPorGal === 'number'
      ? vehiculoActual.kmPorGal
      : 32;
  const precioGalonRD =
    vehiculoActual &&
    'precioGalonRD' in vehiculoActual &&
    typeof vehiculoActual.precioGalonRD === 'number'
      ? vehiculoActual.precioGalonRD
      : 239.1;

  const calculoCombustible = useMemo(
    () =>
      calcularCombustibleCartaRuta({
        distanciaTotalKm: trazoRuta.distanciaTotalKm,
        kmPorGal,
        precioGalonRD,
        margenCombustiblePct,
      }),
    [trazoRuta.distanciaTotalKm, kmPorGal, precioGalonRD, margenCombustiblePct]
  );

  if (!isOpen) return null;

  const agregarParadaPersonalizada = () => {
    const lat = Number(nuevoLat);
    const lon = Number(nuevoLon);
    if (!nuevoNombre.trim()) {
      setErrorMsg('Indica el nombre de la parada antes de agregarla.');
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setErrorMsg('Las coordenadas lat/lon de la parada no son válidas.');
      return;
    }
    setErrorMsg(null);
    const nueva: ParadaCartaRuta = {
      id: `par-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      orden: paradas.length + 1,
      tipo: nuevoTipo,
      nombre: nuevoNombre.trim(),
      direccion: nuevaDireccion.trim() || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      lat,
      lon,
      motivo: nuevoMotivo.trim() || ETIQUETA_TIPO_PARADA[nuevoTipo],
      estado: 'pendiente',
    };
    setParadas((prev) => normalizarOrdenParadas([...prev, nueva]));
    setNuevoNombre('');
    setNuevaDireccion('');
    setNuevoMotivo('');
  };

  const agregarPresetParada = (preset: (typeof PRESETS_PARADAS_RD)[number]) => {
    const insertIdx = Math.max(1, paradas.length - 1);
    const nueva: ParadaCartaRuta = {
      id: `par-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      orden: insertIdx + 1,
      tipo: preset.tipo,
      nombre: preset.nombre,
      direccion: preset.direccion,
      lat: preset.lat,
      lon: preset.lon,
      motivo: preset.motivo,
      estado: 'pendiente',
    };
    setParadas((prev) => {
      const copia = [...prev];
      copia.splice(insertIdx, 0, nueva);
      return normalizarOrdenParadas(copia);
    });
  };

  const agregarParcelaComoParada = (ruta: (typeof rutas)[number]) => {
    if (!rutaSeleccionadaIds.includes(ruta.id)) {
      setRutaSeleccionadaIds((prev) => [...prev, ruta.id]);
    }
    const nueva: ParadaCartaRuta = {
      id: `par-ruta-${ruta.id}-${Date.now()}`,
      orden: paradas.length + 1,
      tipo: 'parcela',
      nombre: ruta.nombre,
      direccion: `${ruta.ubicacion} · ${ruta.provincia}`,
      lat: ruta.centroid.lat,
      lon: ruta.centroid.lon,
      motivo: `Levantamiento parcela ${ruta.codigoParcela}`,
      rutaId: ruta.id,
      estado: 'pendiente',
    };
    setParadas((prev) => normalizarOrdenParadas([...prev, nueva]));
  };

  const handleBuscarOsm = async () => {
    if (!busquedaOsm.trim()) return;
    setIsSearchingOsm(true);
    try {
      const res = await searchAddressOSM(busquedaOsm);
      setResultadosOsm(res);
    } finally {
      setIsSearchingOsm(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onGuardar({
        nombre,
        zona,
        provincia,
        fechaInicio,
        fechaFin,
        rutaIds: rutaSeleccionadaIds,
        notas,
        choferPersonalId: choferPersonalId || undefined,
        vehiculoId: vehiculoId || undefined,
        origen: origenBase,
        paradas,
        margenCombustiblePct,
        distanciaTotalKm: calculoCombustible.distanciaTotalKm,
        duracionEstimadaMin: trazoRuta.duracionEstimadaMin,
        geometriaRuta: trazoRuta.geometriaRuta,
        aprobarInmediatamente: puedeAprobarDirecto && aprobarAlGuardar,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la solicitud de Carta de Ruta.');
    } finally {
      setIsSaving(false);
    }
  };

  const modalContent = (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="w-full sm:max-w-3xl rounded-t-3xl sm:rounded-3xl bg-white border border-slate-200 shadow-2xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0 bg-white">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-[#0F2942] truncate">
              Nueva Solicitud de Carta de Ruta
            </h3>
            <p className="text-xs text-[#475569] truncate">
              Configura paradas operativas y margen de combustible antes de aprobar o despachar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="h-10 w-10 rounded-xl border border-slate-200 flex items-center justify-center text-[#475569] hover:bg-slate-50 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          id="solicitud-carta-ruta-form"
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5"
        >
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Datos principales de misión */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="sm:col-span-2 block space-y-1">
              <span className="text-xs font-semibold text-[#0F2942]">Nombre de la misión</span>
              <input
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej. Misión Este — Deslinde Hacienda Macorís"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F2942] focus:border-[#0284C7] focus:bg-white focus:outline-none min-h-[44px]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#0F2942]">Provincia destino</span>
              <input
                type="text"
                required
                value={provincia}
                onChange={(e) => setProvincia(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F2942] focus:border-[#0284C7] focus:bg-white focus:outline-none min-h-[44px]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#0F2942]">Zona operativa</span>
              <input
                type="text"
                required
                value={zona}
                onChange={(e) => setZona(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F2942] focus:border-[#0284C7] focus:bg-white focus:outline-none min-h-[44px]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#0F2942]">Fecha inicio</span>
              <input
                type="date"
                required
                value={fechaInicio}
                onChange={(e) => {
                  setFechaInicio(e.target.value);
                  if (e.target.value > fechaFin) setFechaFin(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F2942] min-h-[44px]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#0F2942]">Fecha fin</span>
              <input
                type="date"
                required
                value={fechaFin}
                min={fechaInicio}
                onChange={(e) => setFechaFin(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F2942] min-h-[44px]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#0F2942]">Chofer asignado</span>
              <select
                value={choferPersonalId}
                onChange={(e) => setChoferPersonalId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F2942] min-h-[44px]"
              >
                {choferes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre} ({p.cargo})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#0F2942]">Vehículo de misión</span>
              <select
                value={vehiculoId}
                onChange={(e) => setVehiculoId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0F2942] min-h-[44px]"
              >
                {vehiculos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.etiqueta} ({v.placa})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Margen de Combustible Manipulable */}
          <div className="rounded-2xl border border-sky-200 bg-[#F8FAFC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Fuel className="h-4 w-4 text-[#0284C7]" />
                <span className="text-sm font-bold text-[#0F2942]">
                  Margen de combustible manipulable
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-[#0284C7] tabular-nums">
                {isRecalculating ? 'Trazando ruta...' : `${calculoCombustible.distanciaTotalKm} km · ${trazoRuta.duracionEstimadaMin} min`}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="range"
                min={MARGEN_COMBUSTIBLE_MIN_PCT}
                max={MARGEN_COMBUSTIBLE_MAX_PCT}
                step={1}
                value={margenCombustiblePct}
                onChange={(e) => setMargenCombustiblePct(Number(e.target.value))}
                aria-label="Porcentaje de margen de combustible"
                className="flex-1 accent-[#0284C7] h-2 cursor-pointer"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                {[10, 15, 25, 35].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setMargenCombustiblePct(pct)}
                    className={`rounded-xl px-2.5 py-1.5 font-mono text-xs font-semibold min-h-[36px] ${
                      margenCombustiblePct === pct
                        ? 'bg-[#0F2942] text-white'
                        : 'border border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    +{pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
              <div className="rounded-xl bg-white border border-slate-200/80 p-2.5">
                <div className="text-[11px] text-[#475569]">Base ruta</div>
                <div className="font-mono font-bold text-[#0F2942] tabular-nums">
                  {calculoCombustible.combustibleBaseGal.toFixed(2)} gal
                </div>
                {puedeAprobarDirecto && (
                  <div className="font-mono text-[11px] text-[#475569] tabular-nums">
                    {formatRD(calculoCombustible.combustibleBaseRD, empresa.moneda)}
                  </div>
                )}
              </div>
              <div className="rounded-xl bg-white border border-slate-200/80 p-2.5">
                <div className="text-[11px] text-[#475569]">Reserva (+{margenCombustiblePct}%)</div>
                <div className="font-mono font-bold text-[#0284C7] tabular-nums">
                  +{calculoCombustible.combustibleMargenGal.toFixed(2)} gal
                </div>
                {puedeAprobarDirecto && (
                  <div className="font-mono text-[11px] text-[#0284C7] tabular-nums">
                    +{formatRD(calculoCombustible.combustibleMargenRD, empresa.moneda)}
                  </div>
                )}
              </div>
              <div className="rounded-xl bg-[#0F2942] text-white p-2.5">
                <div className="text-[11px] text-white/80">Total autorizado</div>
                <div className="font-mono font-bold tabular-nums">
                  {calculoCombustible.combustibleTotalAutorizadoGal.toFixed(2)} gal
                </div>
                {puedeAprobarDirecto && (
                  <div className="font-mono text-[11px] text-sky-200 tabular-nums">
                    {formatRD(calculoCombustible.combustibleTotalAutorizadoRD, empresa.moneda)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Paradas configurables */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#0F2942]">
                Paradas en la Carta de Ruta ({paradas.length})
              </span>
              <span className="text-[11px] text-[#475569]">
                Usa las flechas para ordenar el recorrido
              </span>
            </div>

            <div className="space-y-2">
              {paradas.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0F2942] font-mono text-[11px] font-bold text-white">
                      {p.orden}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#0F2942] truncate">
                        {p.nombre}
                      </div>
                      <div className="text-[11px] text-[#475569] truncate">
                        {ETIQUETA_TIPO_PARADA[p.tipo]} · {p.motivo}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => setParadas((prev) => reordenarParadasCartaRuta(prev, idx, idx - 1))}
                      aria-label="Subir parada"
                      className="h-9 w-9 rounded-lg border border-slate-200 flex items-center justify-center text-[#475569] hover:text-[#0F2942] disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === paradas.length - 1}
                      onClick={() => setParadas((prev) => reordenarParadasCartaRuta(prev, idx, idx + 1))}
                      aria-label="Bajar parada"
                      className="h-9 w-9 rounded-lg border border-slate-200 flex items-center justify-center text-[#475569] hover:text-[#0F2942] disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {paradas.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setParadas((prev) => normalizarOrdenParadas(prev.filter((x) => x.id !== p.id)))
                        }
                        aria-label="Eliminar parada"
                        className="h-9 w-9 rounded-lg border border-rose-200 flex items-center justify-center text-[#DC2626] hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Accesos rápidos a paradas frecuentes + parcelas */}
            <div className="rounded-2xl border border-slate-200/90 bg-[#F8FAFC] p-3.5 space-y-3">
              <div className="text-xs font-bold text-[#0F2942]">
                Agregar parada según necesidad de la misión
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS_PARADAS_RD.map((preset) => (
                  <button
                    key={preset.nombre}
                    type="button"
                    onClick={() => agregarPresetParada(preset)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] min-h-[34px]"
                  >
                    <Plus className="h-3 w-3" />
                    {preset.nombre}
                  </button>
                ))}
                {rutas.slice(0, 4).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => agregarParcelaComoParada(r)}
                    className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#0369A1] hover:bg-sky-100 min-h-[34px]"
                  >
                    <MapPin className="h-3 w-3" />
                    {r.codigoParcela}
                  </button>
                ))}
              </div>

              {/* Buscador Google Places (New) o respaldo OSM */}
              {canUseGoogleMaps ? (
                <GooglePlaceSearchInput
                  placeholder="Buscar lugar en RD con Google Maps (ej. Texaco La Vega, Peaje Duarte)..."
                  onSelectPlace={(p) => {
                    setNuevoNombre(p.name);
                    setNuevaDireccion(p.formattedAddress);
                    setNuevoLat(String(p.lat.toFixed(5)));
                    setNuevoLon(String(p.lon.toFixed(5)));
                  }}
                />
              ) : (
                <>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={busquedaOsm}
                        onChange={(e) => setBusquedaOsm(e.target.value)}
                        placeholder="Buscar lugar en RD (ej. Texaco La Vega, Peaje Duarte)..."
                        className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-[#0F2942] min-h-[40px]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleBuscarOsm}
                      disabled={isSearchingOsm}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[40px] whitespace-nowrap"
                    >
                      {isSearchingOsm ? 'Buscando...' : 'Buscar OSM'}
                    </button>
                  </div>

                  {resultadosOsm.length > 0 && (
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {resultadosOsm.map((item, idx) => (
                        <button
                          key={`${item.lat}-${item.lon}-${idx}`}
                          type="button"
                          onClick={() => {
                            setNuevoNombre(item.label.split(',')[0] || item.label);
                            setNuevaDireccion(item.label);
                            setNuevoLat(String(item.lat.toFixed(5)));
                            setNuevoLon(String(item.lon.toFixed(5)));
                            setResultadosOsm([]);
                          }}
                          className="w-full text-left rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-[#0F2942] hover:border-[#0284C7]"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* Formulario de parada manual */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <select
                  value={nuevoTipo}
                  onChange={(e) => setNuevoTipo(e.target.value as TipoParadaCartaRuta)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[40px]"
                >
                  {Object.entries(ETIQUETA_TIPO_PARADA)
                    .filter(([k]) => k !== 'origen')
                    .map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  value={nuevoNombre}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  placeholder="Nombre de la parada"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[40px]"
                />
                <input
                  type="text"
                  value={nuevoMotivo}
                  onChange={(e) => setNuevoMotivo(e.target.value)}
                  placeholder="Necesidad / motivo en misión"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[40px]"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={nuevoLat}
                    onChange={(e) => setNuevoLat(e.target.value)}
                    placeholder="Lat"
                    className="w-1/2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-[#0F2942] min-h-[40px]"
                  />
                  <input
                    type="text"
                    value={nuevoLon}
                    onChange={(e) => setNuevoLon(e.target.value)}
                    placeholder="Lon"
                    className="w-1/2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-[#0F2942] min-h-[40px]"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={agregarParadaPersonalizada}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[40px]"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir parada al trazo
              </button>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[#0F2942]">Indicaciones generales (opcional)</span>
            <textarea
              rows={2}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Ej. Confirmar nivel de combustible antes de salir de Santo Domingo."
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#0F2942]"
            />
          </label>

          {puedeAprobarDirecto && (
            <label className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-semibold text-[#15803D] cursor-pointer">
              <input
                type="checkbox"
                checked={aprobarAlGuardar}
                onChange={(e) => setAprobarAlGuardar(e.target.checked)}
                className="h-4 w-4 accent-[#15803D]"
              />
              Aprobar Carta de Ruta inmediatamente con este margen (+{margenCombustiblePct}%)
            </label>
          )}
        </form>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-3.5 border-t border-slate-100 bg-white shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#475569] hover:bg-slate-50 min-h-[44px]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="solicitud-carta-ruta-form"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50 min-h-[44px]"
          >
            <CheckCircle2 className="h-4 w-4" />
            {isSaving
              ? 'Guardando...'
              : puedeAprobarDirecto && aprobarAlGuardar
              ? 'Emitir y aprobar Carta de Ruta'
              : 'Enviar solicitud a aprobación'}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
