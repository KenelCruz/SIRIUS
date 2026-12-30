import React, { useId, useMemo, useState } from 'react';
import { SplitText } from './reactbits/SplitText';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CalendarRange,
  Car,
  CheckCircle2,
  Compass,
  FileText,
  Fuel,
  MapPin,
  PauseCircle,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  calcularRendimientoFlota,
  calcularTotalesRenta,
  completarRepartoConSinAsignar,
  detectarConflictosRenta,
  obtenerContactoPrincipalCliente,
  obtenerFechaDispositivoIso,
  puedeGestionarCatalogos,
  rentaEstaActivaOReservada,
  resolverEtiquetaCargo,
  validarFechaNoPasadaAgenda,
  validarRenta,
  type CombustibleVigente,
  type CrearClienteConContactosInput,
} from '../domain';
import type {
  Asignacion,
  BitacoraEntrada,
  CargoConfig,
  CargoPersonal,
  Cliente,
  ConflictDetail,
  Contacto,
  Cuadrilla,
  EquipoGNSS,
  EstadoRenta,
  EstadoRecurso,
  Mision,
  ModalidadTarifaRenta,
  OverrideConflicto,
  Personal,
  Proyecto,
  ReglaRendimientoFlotaVersion,
  ReglasViaticosVersion,
  Renta,
  RentaRecursoTipo,
  RepartoProyecto,
  RolEmpresa,
  Ruta,
  Vehiculo,
  Viatico,
} from '../types/domain';
import { formatRD } from '../utils/geodesy';
import { compressImageFast } from '../utils/imageOptimize';
import { MediaThumb } from './MediaThumb';
import { ResourceConflictModal } from './ResourceConflictModal';
import { CatalogosViewSkeleton } from './Skeletons';

type RentaPayload = Omit<Renta, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'> & {
  id?: string;
};

type MisionPayload = Omit<Mision, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'>;

interface CatalogosViewProps {
  rol: RolEmpresa;
  isLoading?: boolean;
  clientes: Cliente[];
  contactos?: Contacto[];
  personal: Personal[];
  cargos: CargoConfig[];
  vehiculos: Vehiculo[];
  combustiblesVigentes: CombustibleVigente[];
  equipos: EquipoGNSS[];
  cuadrillas: Cuadrilla[];
  misiones?: Mision[];
  rutas?: Ruta[];
  proyectos?: Proyecto[];
  asignaciones?: Asignacion[];
  viaticos?: Viatico[];
  bitacoras?: BitacoraEntrada[];
  rentas?: Renta[];
  rendimientoConfig?: ReglaRendimientoFlotaVersion | null;
  reglasViaticos?: ReglasViaticosVersion | null;
  usuarioActual?: { id: string; nombre: string };
  moneda?: string;
  onCrearClienteConContactos: (
    datos: Omit<CrearClienteConContactosInput, 'empresaId'>
  ) => Promise<{ cliente: Cliente; contactos: Contacto[]; contactoPrincipal: Contacto }>;
  onGuardarPersonal: (
    item: Omit<Personal, 'id' | 'empresaId'> & { id?: string }
  ) => Promise<void>;
  onGuardarVehiculo: (
    item: Omit<Vehiculo, 'id' | 'empresaId'> & { id?: string }
  ) => Promise<void>;
  onGuardarEquipo: (
    item: Omit<EquipoGNSS, 'id' | 'empresaId'> & { id?: string }
  ) => Promise<void>;
  onGuardarCuadrilla: (
    item: Omit<Cuadrilla, 'id' | 'empresaId'> & { id?: string }
  ) => Promise<void>;
  onGuardarRenta?: (datos: RentaPayload) => Promise<void>;
  onDevolverRenta?: (params: {
    rentaId: string;
    fechaDevolucion?: string;
    notas?: string;
  }) => Promise<void>;
  onCrearMision?: (datos: MisionPayload) => Promise<void>;
}

type SubTab = 'personal' | 'cuadrillas' | 'vehiculos' | 'equipos' | 'rentas' | 'clientes';
type FiltroDisponibilidad = 'todos' | 'disponibles' | 'novedad';

function obtenerIniciales(texto: string): string {
  const palabras = texto
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(de|la|el|y|s\.?a\.?|s\.?r\.?l\.?)$/i.test(w));
  if (palabras.length === 0) return 'SR';
  if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
  return `${palabras[0][0]}${palabras[1][0]}`.toUpperCase();
}

function resolverEstadoRecursoMeta(estado: EstadoRecurso): {
  label: string;
  textClass: string;
  icon: 'ok' | 'maint' | 'off';
} {
  if (estado === 'disponible') {
    return { label: 'Disponible', textClass: 'text-[#15803D]', icon: 'ok' };
  }
  if (estado === 'en_mantenimiento') {
    return { label: 'En mantenimiento', textClass: 'text-[#B45309]', icon: 'maint' };
  }
  return { label: 'Fuera de servicio', textClass: 'text-[#DC2626]', icon: 'off' };
}

const ACCION_NUEVO_POR_TAB: Record<SubTab, string> = {
  personal: 'Agregar personal',
  cuadrillas: 'Nueva cuadrilla',
  vehiculos: 'Agregar vehículo',
  equipos: 'Agregar equipo GNSS',
  rentas: 'Registrar renta o misión',
  clientes: 'Nuevo cliente',
};

const SiriusMistBackdrop: React.FC<{
  tone?: 'navy' | 'sky' | 'amber' | 'crimson';
}> = ({ tone = 'navy' }) => {
  const uid = useId().replace(/:/g, '');
  const palette =
    tone === 'crimson'
      ? { c1: '#7F1D1D', c2: '#DC2626', c3: '#FCA5A5', line: '#DC2626' }
      : tone === 'amber'
      ? { c1: '#78350F', c2: '#D97706', c3: '#FCD34D', line: '#B45309' }
      : tone === 'sky'
      ? { c1: '#0C4A6E', c2: '#0284C7', c3: '#7DD3FC', line: '#0284C7' }
      : { c1: '#0F2942', c2: '#0284C7', c3: '#BAE6FD', line: '#0284C7' };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      <svg
        viewBox="0 0 420 190"
        preserveAspectRatio="xMaxYMid slice"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.c3} stopOpacity="0.18" />
            <stop offset="55%" stopColor={palette.c2} stopOpacity="0.22" />
            <stop offset="100%" stopColor={palette.c1} stopOpacity="0.34" />
          </linearGradient>
          <linearGradient id={`ridge-a-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.c2} stopOpacity="0.24" />
            <stop offset="100%" stopColor={palette.c1} stopOpacity="0.46" />
          </linearGradient>
          <linearGradient id={`ridge-b-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.c2} stopOpacity="0.14" />
            <stop offset="100%" stopColor={palette.c1} stopOpacity="0.32" />
          </linearGradient>
          <linearGradient id={`mist-x-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="46%" stopColor="#FFFFFF" stopOpacity="0.96" />
            <stop offset="72%" stopColor="#FFFFFF" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id={`mist-y-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="68%" stopColor="#FFFFFF" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.92" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="420" height="190" fill={`url(#sky-${uid})`} />

        {/* Relieve topográfico lejano */}
        <path
          d="M140 190 L218 86 L265 112 L332 34 L388 64 L420 26 L420 190 Z"
          fill={`url(#ridge-b-${uid})`}
        />
        {/* Cresta geodésica principal */}
        <path
          d="M195 190 L272 104 L318 126 L378 52 L420 82 L420 190 Z"
          fill={`url(#ridge-a-${uid})`}
        />
        {/* Curvas de nivel sutiles */}
        <path
          d="M210 138 Q290 95 420 68"
          fill="none"
          stroke={palette.line}
          strokeOpacity="0.22"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <path
          d="M235 162 Q325 118 420 96"
          fill="none"
          stroke={palette.line}
          strokeOpacity="0.18"
          strokeWidth="1"
        />

        {/* Niebla blanca izquierda + desvanecimiento inferior para máxima legibilidad */}
        <rect x="0" y="0" width="420" height="190" fill={`url(#mist-x-${uid})`} />
        <rect x="0" y="0" width="420" height="190" fill={`url(#mist-y-${uid})`} />
      </svg>
    </div>
  );
};

export const CatalogosView: React.FC<CatalogosViewProps> = ({
  rol,
  isLoading = false,
  clientes,
  contactos = [],
  personal,
  cargos,
  vehiculos,
  combustiblesVigentes,
  equipos,
  cuadrillas,
  misiones = [],
  rutas = [],
  proyectos = [],
  asignaciones = [],
  viaticos = [],
  bitacoras = [],
  rentas = [],
  rendimientoConfig,
  reglasViaticos,
  usuarioActual,
  moneda = 'RD$',
  onCrearClienteConContactos,
  onGuardarPersonal,
  onGuardarVehiculo,
  onGuardarEquipo,
  onGuardarCuadrilla,
  onGuardarRenta,
  onDevolverRenta,
  onCrearMision,
}) => {
  const canManageCatalogs = puedeGestionarCatalogos(rol);
  const cargosActivos = cargos.filter((c) => c.activo);
  const combustiblesActivos = combustiblesVigentes.filter((c) => c.activo);
  const hoyIso = obtenerFechaDispositivoIso();

  const [subTab, setSubTab] = useState<SubTab>('personal');
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<FiltroDisponibilidad>('todos');
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  // Cliente form
  const [cliNombre, setCliNombre] = useState('');
  const [cliRnc, setCliRnc] = useState('');
  const [cliContacto, setCliContacto] = useState('');
  const [cliCargo, setCliCargo] = useState('Contacto principal');
  const [cliTelefono, setCliTelefono] = useState('');
  const [cliCorreo, setCliCorreo] = useState('');
  const [cliWhatsapp, setCliWhatsapp] = useState('');

  // Personal form
  const [perNombre, setPerNombre] = useState('');
  const [perCargo, setPerCargo] = useState<CargoPersonal>(
    cargosActivos[0]?.codigo ?? 'tecnico'
  );
  const [perTelefono, setPerTelefono] = useState('');

  // Vehiculo form & edición inline & km manuales para rendimiento
  const [vehEtiqueta, setVehEtiqueta] = useState('');
  const [vehPlaca, setVehPlaca] = useState('');
  const [vehCombId, setVehCombId] = useState(
    combustiblesActivos[0]?.id ?? combustiblesVigentes[0]?.id ?? ''
  );
  const [vehKmGal, setVehKmGal] = useState('34');
  const [vehMantKm, setVehMantKm] = useState('9.5');
  const [kmManualPorVehiculo, setKmManualPorVehiculo] = useState<Record<string, number>>({});

  const [editingVehId, setEditingVehId] = useState<string | null>(null);
  const [editVehCombId, setEditVehCombId] = useState('');
  const [editVehKmGal, setEditVehKmGal] = useState('');
  const [editVehMantKm, setEditVehMantKm] = useState('');

  // Equipo form
  const [eqNombre, setEqNombre] = useState('');
  const [eqSerial, setEqSerial] = useState('');

  // Cuadrilla form
  const [cuaNombre, setCuaNombre] = useState('');
  const [cuaJefeId, setCuaJefeId] = useState(
    personal.find((p) => p.activo)?.id || personal[0]?.id || ''
  );
  const [cuaMiembros, setCuaMiembros] = useState<string[]>([]);
  const [cuaTipo, setCuaTipo] = useState<'fija' | 'temporal'>('fija');
  const [cuaRutaId, setCuaRutaId] = useState<string>('');
  const [cuaFechaInicio, setCuaFechaInicio] = useState<string>(hoyIso);
  const [cuaFechaFin, setCuaFechaFin] = useState<string>(hoyIso);

  // Renta form
  const [rentaTipo, setRentaTipo] = useState<RentaRecursoTipo>('vehiculo');
  const [rentaRecursoId, setRentaRecursoId] = useState<string>(vehiculos[0]?.id ?? '');
  const [rentaProveedor, setRentaProveedor] = useState('');
  const [rentaMisionId, setRentaMisionId] = useState('');
  const [rentaRutaId, setRentaRutaId] = useState('');
  const [rentaFechaInicio, setRentaFechaInicio] = useState(hoyIso);
  const [rentaFechaFin, setRentaFechaFin] = useState(hoyIso);
  const [rentaModalidad, setRentaModalidad] = useState<ModalidadTarifaRenta>('por_dia');
  const [rentaTarifa, setRentaTarifa] = useState('4500');
  const [rentaCantidad, setRentaCantidad] = useState('1');
  const [rentaIncluyeItbis, setRentaIncluyeItbis] = useState(true);
  const [rentaEstadoInicial, setRentaEstadoInicial] = useState<
    Extract<EstadoRenta, 'reservada' | 'activa'>
  >('activa');
  const [rentaComprobante, setRentaComprobante] = useState<string | undefined>(undefined);
  const [rentaComprobanteNombre, setRentaComprobanteNombre] = useState<string>('');
  const [rentaNotas, setRentaNotas] = useState('');
  const [rentaProyectoId, setRentaProyectoId] = useState<string>(
    proyectos[0]?.id ?? 'sin_asignar'
  );
  const [rentaProyectoSecundarioId, setRentaProyectoSecundarioId] = useState<string>('');
  const [rentaMontoProyectoSecundario, setRentaMontoProyectoSecundario] = useState<string>('0');

  const [pendingRentaPayload, setPendingRentaPayload] = useState<RentaPayload | null>(null);
  const [rentaConflictos, setRentaConflictos] = useState<ConflictDetail[]>([]);

  // Nueva misión form
  const [misionNombre, setMisionNombre] = useState('');
  const [misionZona, setMisionZona] = useState('');
  const [misionProvincia, setMisionProvincia] = useState('Santo Domingo');
  const [misionFechaInicio, setMisionFechaInicio] = useState(hoyIso);
  const [misionFechaFin, setMisionFechaFin] = useState(hoyIso);
  const [misionRutaIds, setMisionRutaIds] = useState<string[]>([]);
  const [misionNotas, setMisionNotas] = useState('');

  const notify = (msg: string) => {
    setError(null);
    setOkMsg(msg);
    setTimeout(() => setOkMsg(null), 3500);
  };

  const cambiarSubTab = (tab: SubTab) => {
    setSubTab(tab);
    setBusqueda('');
    setFiltroEstado('todos');
    setError(null);
  };

  const fuenteKmActiva = rendimientoConfig?.fuenteKm ?? 'ruta_asignada';
  const umbralAlertaPct = rendimientoConfig?.umbralAlertaPct ?? 15;
  const umbralCercaniaKm = rendimientoConfig?.umbralCercaniaRentaKm ?? 30;
  const conceptoDistanciaActivo = reglasViaticos?.gpsRuta.conceptoDistancia ?? 'ida_vuelta';

  const resumenRendimiento = useMemo(
    () =>
      calcularRendimientoFlota({
        vehiculos,
        viaticos,
        asignaciones,
        rutas,
        bitacoras,
        kmManualPorVehiculo,
        fuenteKm: fuenteKmActiva,
        umbralAlertaPct,
        conceptoDistancia: conceptoDistanciaActivo,
      }),
    [
      vehiculos,
      viaticos,
      asignaciones,
      rutas,
      bitacoras,
      kmManualPorVehiculo,
      fuenteKmActiva,
      umbralAlertaPct,
      conceptoDistanciaActivo,
    ]
  );

  const totalesRentaPreview = useMemo(
    () =>
      calcularTotalesRenta({
        tarifaRD: Number(rentaTarifa) || 0,
        cantidadEstimada: Number(rentaCantidad) || 0,
        incluyeItbis: rentaIncluyeItbis,
      }),
    [rentaTarifa, rentaCantidad, rentaIncluyeItbis]
  );

  const resumenCatalogo = useMemo(() => {
    const personalActivo = personal.filter((p) => p.activo).length;
    const cuadrillasActivas = cuadrillas.filter((c) => c.activa).length;
    const vehiculosDisponibles = vehiculos.filter((v) => v.estado === 'disponible').length;
    const vehiculosNovedad = vehiculos.length - vehiculosDisponibles;
    const equiposDisponibles = equipos.filter((e) => e.estado === 'disponible').length;
    const rentasActivas = rentas.filter((r) => rentaEstaActivaOReservada(r)).length;
    const rentasVencidas = rentas.filter(
      (r) => rentaEstaActivaOReservada(r) && Boolean(r.fechaFin) && r.fechaFin < hoyIso
    ).length;

    return {
      personalActivo,
      cuadrillasActivas,
      vehiculosDisponibles,
      vehiculosNovedad,
      equiposDisponibles,
      rentasActivas,
      rentasVencidas,
    };
  }, [personal, cuadrillas, vehiculos, equipos, rentas, hoyIso]);

  const asignacionesActivas = useMemo(
    () => asignaciones.filter((a) => a.estado !== 'cancelada'),
    [asignaciones]
  );

  const q = busqueda.trim().toLowerCase();

  const personalFiltrado = useMemo(
    () =>
      personal.filter((p) => {
        if (filtroEstado === 'disponibles' && !p.activo) return false;
        if (filtroEstado === 'novedad' && p.activo) return false;
        if (!q) return true;
        const cargoLabel = resolverEtiquetaCargo(p.cargo, cargos).toLowerCase();
        return (
          p.nombre.toLowerCase().includes(q) ||
          cargoLabel.includes(q) ||
          (p.telefono ?? '').toLowerCase().includes(q)
        );
      }),
    [personal, cargos, q, filtroEstado]
  );

  const cuadrillasFiltradas = useMemo(
    () =>
      cuadrillas.filter((c) => {
        if (filtroEstado === 'disponibles' && !c.activa) return false;
        if (filtroEstado === 'novedad' && c.activa) return false;
        if (!q) return true;
        const jefeNombre =
          personal.find((p) => p.id === c.jefeId)?.nombre.toLowerCase() ?? '';
        const miembrosText = c.miembroIds
          .map((id) => personal.find((p) => p.id === id)?.nombre ?? id)
          .join(' ')
          .toLowerCase();
        return (
          c.nombre.toLowerCase().includes(q) ||
          jefeNombre.includes(q) ||
          miembrosText.includes(q)
        );
      }),
    [cuadrillas, personal, q, filtroEstado]
  );

  const vehiculosFiltrados = useMemo(
    () =>
      vehiculos.filter((v) => {
        const rend = resumenRendimiento.find((r) => r.vehiculoId === v.id);
        const tieneNovedad = v.estado !== 'disponible' || Boolean(rend?.alerta);
        if (filtroEstado === 'disponibles' && tieneNovedad) return false;
        if (filtroEstado === 'novedad' && !tieneNovedad) return false;
        if (!q) return true;
        return (
          v.etiqueta.toLowerCase().includes(q) ||
          v.placa.toLowerCase().includes(q) ||
          v.tipoCombustible.toLowerCase().includes(q)
        );
      }),
    [vehiculos, resumenRendimiento, q, filtroEstado]
  );

  const equiposFiltrados = useMemo(
    () =>
      equipos.filter((eq) => {
        if (filtroEstado === 'disponibles' && eq.estado !== 'disponible') return false;
        if (filtroEstado === 'novedad' && eq.estado === 'disponible') return false;
        if (!q) return true;
        return eq.nombre.toLowerCase().includes(q) || eq.serial.toLowerCase().includes(q);
      }),
    [equipos, q, filtroEstado]
  );

  const rentasFiltradas = useMemo(
    () =>
      rentas.filter((r) => {
        const activa = rentaEstaActivaOReservada(r);
        const vencida = activa && Boolean(r.fechaFin) && r.fechaFin < hoyIso;
        if (filtroEstado === 'disponibles' && !activa) return false;
        if (filtroEstado === 'novedad' && !vencida) return false;
        if (!q) return true;
        return (
          (r.recursoEtiqueta ?? r.recursoId).toLowerCase().includes(q) ||
          r.proveedor.toLowerCase().includes(q)
        );
      }),
    [rentas, hoyIso, q, filtroEstado]
  );

  const misionesFiltradas = useMemo(
    () =>
      misiones.filter((m) => {
        if (!q) return true;
        return (
          m.nombre.toLowerCase().includes(q) ||
          m.zona.toLowerCase().includes(q) ||
          m.provincia.toLowerCase().includes(q)
        );
      }),
    [misiones, q]
  );

  const clientesFiltrados = useMemo(
    () =>
      clientes.filter((c) => {
        const proysCliente = proyectos.filter((p) => p.clienteId === c.id);
        if (filtroEstado === 'disponibles' && proysCliente.length === 0) return false;
        if (filtroEstado === 'novedad' && proysCliente.length > 0) return false;
        if (!q) return true;
        const principal = obtenerContactoPrincipalCliente(c, contactos);
        return (
          c.nombre.toLowerCase().includes(q) ||
          c.rnc.toLowerCase().includes(q) ||
          principal.nombre.toLowerCase().includes(q) ||
          c.contacto.toLowerCase().includes(q)
        );
      }),
    [clientes, contactos, proyectos, q, filtroEstado]
  );

  const buildRepartosRenta = (costoTotalRD: number): RepartoProyecto[] => {
    if (!rentaProyectoId || rentaProyectoId === 'sin_asignar') {
      return [{ proyectoId: 'sin_asignar', montoRD: costoTotalRD }];
    }
    const secMonto = Math.max(0, Number(rentaMontoProyectoSecundario) || 0);
    if (
      rentaProyectoSecundarioId &&
      rentaProyectoSecundarioId !== rentaProyectoId &&
      secMonto > 0 &&
      secMonto < costoTotalRD
    ) {
      const principalMonto = Number((costoTotalRD - secMonto).toFixed(2));
      return [
        { proyectoId: rentaProyectoId, montoRD: principalMonto },
        { proyectoId: rentaProyectoSecundarioId, montoRD: secMonto },
      ];
    }
    return completarRepartoConSinAsignar(costoTotalRD, [
      { proyectoId: rentaProyectoId, montoRD: costoTotalRD },
    ]);
  };

  const handleToggleVehiculoEstado = async (v: Vehiculo, nextEstado: EstadoRecurso) => {
    try {
      await onGuardarVehiculo({ ...v, estado: nextEstado });
      notify(`${v.etiqueta} actualizado a "${resolverEstadoRecursoMeta(nextEstado).label}".`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar vehículo.');
    }
  };

  const handleToggleEquipoEstado = async (eq: EquipoGNSS, nextEstado: EstadoRecurso) => {
    try {
      await onGuardarEquipo({ ...eq, estado: nextEstado });
      notify(`${eq.nombre} actualizado a "${resolverEstadoRecursoMeta(nextEstado).label}".`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar equipo.');
    }
  };

  const handleTogglePersonalActivo = async (p: Personal) => {
    try {
      await onGuardarPersonal({ ...p, activo: !p.activo });
      notify(
        p.activo
          ? `${p.nombre} dado de baja (su historial se conserva intacto).`
          : `${p.nombre} reactivado en catálogo.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar personal.');
    }
  };

  const handleToggleCuadrillaActiva = async (c: Cuadrilla) => {
    try {
      await onGuardarCuadrilla({ ...c, activa: !c.activa });
      notify(
        c.activa
          ? `${c.nombre} dada de baja (sus asignaciones históricas se conservan).`
          : `${c.nombre} reactivada para nuevas asignaciones.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar cuadrilla.');
    }
  };

  const handleRentaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setRentaComprobante(undefined);
      setRentaComprobanteNombre('');
      return;
    }
    try {
      const { dataUrl } = await compressImageFast(file, { maxDim: 1280, quality: 0.8 });
      setRentaComprobante(dataUrl);
      setRentaComprobanteNombre(file.name);
    } catch {
      setError('No se pudo procesar el comprobante seleccionado.');
    }
  };

  const resetRentaForm = () => {
    setRentaProveedor('');
    setRentaMisionId('');
    setRentaRutaId('');
    setRentaComprobante(undefined);
    setRentaComprobanteNombre('');
    setRentaNotas('');
    setRentaMontoProyectoSecundario('0');
    setRentaProyectoSecundarioId('');
  };

  const handleSubmitRenta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onGuardarRenta) return;
    setError(null);

    const recursoEtiqueta =
      rentaTipo === 'vehiculo'
        ? vehiculos.find((v) => v.id === rentaRecursoId)?.etiqueta
        : equipos.find((eq) => eq.id === rentaRecursoId)?.nombre;

    const repartos = buildRepartosRenta(totalesRentaPreview.costoTotalRD);

    const payload: RentaPayload = {
      recursoTipo: rentaTipo,
      recursoId: rentaRecursoId,
      recursoEtiqueta,
      proveedor: rentaProveedor.trim(),
      misionId: rentaMisionId || undefined,
      rutaId: rentaRutaId || undefined,
      fechaInicio: rentaFechaInicio,
      fechaFin: rentaFechaFin,
      modalidadTarifa: rentaModalidad,
      tarifaRD: Number(rentaTarifa) || 0,
      cantidadEstimada: Number(rentaCantidad) || 0,
      incluyeItbis: rentaIncluyeItbis,
      itbisRD: totalesRentaPreview.itbisRD,
      costoTotalRD: totalesRentaPreview.costoTotalRD,
      comprobanteBase64: rentaComprobante,
      estado: rentaEstadoInicial,
      notas: rentaNotas.trim() || undefined,
      repartos,
      configVersion: rendimientoConfig?.version,
      umbralDistanciaKmUsado: umbralCercaniaKm,
    };

    const validacion = validarRenta(payload);
    if (!validacion.valido) {
      setError(validacion.error || 'Datos de renta inválidos.');
      return;
    }

    const conflictos = detectarConflictosRenta({
      candidata: {
        id: 'renta-nueva',
        recursoTipo: payload.recursoTipo,
        recursoId: payload.recursoId,
        misionId: payload.misionId,
        rutaId: payload.rutaId,
        fechaInicio: payload.fechaInicio,
        fechaFin: payload.fechaFin,
        estado: payload.estado,
      },
      rentasExistentes: rentas,
      asignacionesExistentes: asignaciones,
      rutas,
      misiones,
      vehiculos,
      equipos,
      umbralCercaniaKm,
    });

    if (conflictos.length > 0) {
      setPendingRentaPayload(payload);
      setRentaConflictos(conflictos);
      return;
    }

    try {
      await onGuardarRenta(payload);
      resetRentaForm();
      notify(`Renta con ${payload.proveedor} registrada.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la renta.');
    }
  };

  if (isLoading && personal.length === 0 && vehiculos.length === 0) {
    return <CatalogosViewSkeleton />;
  }

  const puedeAbrirFormulario =
    canManageCatalogs &&
    (subTab !== 'rentas' || Boolean(onGuardarRenta) || Boolean(onCrearMision));

  const conteosVisibles: Record<SubTab, { mostrados: number; total: number }> = {
    personal: { mostrados: personalFiltrado.length, total: personal.length },
    cuadrillas: { mostrados: cuadrillasFiltradas.length, total: cuadrillas.length },
    vehiculos: { mostrados: vehiculosFiltrados.length, total: vehiculos.length },
    equipos: { mostrados: equiposFiltrados.length, total: equipos.length },
    rentas: { mostrados: rentasFiltradas.length, total: rentas.length },
    clientes: { mostrados: clientesFiltrados.length, total: clientes.length },
  };

  const renderEmptyState = (titulo: string, detalle: string) => {
    const hayFiltroActivo = Boolean(q) || filtroEstado !== 'todos';
    return (
      <div className="col-span-full rounded-2xl border border-slate-200/90 bg-white p-10 text-center space-y-3">
        <Search className="h-8 w-8 text-slate-300 mx-auto" />
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#0F2942]">{titulo}</h3>
          <p className="text-xs text-[#475569] max-w-md mx-auto">{detalle}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {hayFiltroActivo && (
            <button
              type="button"
              onClick={() => {
                setBusqueda('');
                setFiltroEstado('todos');
              }}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 whitespace-nowrap"
            >
              Limpiar filtros
            </button>
          )}
          {!hayFiltroActivo && puedeAbrirFormulario && !mostrarFormulario && (
            <button
              type="button"
              onClick={() => setMostrarFormulario(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {ACCION_NUEVO_POR_TAB[subTab]}
            </button>
          )}
        </div>
      </div>
    );
  };

  const gridColsClass = mostrarFormulario
    ? 'grid-cols-1 md:grid-cols-2 gap-4'
    : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4';

  const vehicleGridColsClass = mostrarFormulario
    ? 'grid-cols-1 gap-4'
    : 'grid-cols-1 lg:grid-cols-2 gap-5';

  return (
    <section className="space-y-6">
      {/* Encabezado Ejecutivo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F2942] text-balance">
            <SplitText text="Catálogos y Flota Operativa" delay={18} duration={0.4} fromY={10} />
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Brigadas topográficas, unidades vehiculares, instrumental GNSS, rentas por misión y cartera de clientes.
          </p>
        </div>
        {puedeAbrirFormulario && (
          <button
            type="button"
            onClick={() => setMostrarFormulario((prev) => !prev)}
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mostrarFormulario
                ? 'border border-slate-200 bg-white text-[#0F2942] hover:bg-slate-50'
                : 'bg-[#0F2942] text-white hover:bg-[#0284C7] sirius-depth-primary'
            }`}
          >
            {mostrarFormulario ? (
              <>
                <X className="h-4 w-4" />
                Ocultar formulario
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                {ACCION_NUEVO_POR_TAB[subTab]}
              </>
            )}
          </button>
        )}
      </div>

      {/* Tarjetas de Pulso Operativo (4 columnas interactivas) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => cambiarSubTab('personal')}
          className={`text-left rounded-2xl border p-4 transition-all sirius-metric-card ${
            subTab === 'personal' || subTab === 'cuadrillas'
              ? 'border-[#0F2942] bg-[#0F2942] text-white'
              : 'border-slate-200/90 bg-white text-[#0F2942]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                subTab === 'personal' || subTab === 'cuadrillas' ? 'text-sky-200' : 'text-[#475569]'
              }`}
            >
              Personal y brigadas
            </span>
            <Users
              className={`h-4 w-4 shrink-0 ${
                subTab === 'personal' || subTab === 'cuadrillas' ? 'text-[#38BDF8]' : 'text-[#0284C7]'
              }`}
            />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {resumenCatalogo.personalActivo}
            <span
              className={`text-sm font-normal ${
                subTab === 'personal' || subTab === 'cuadrillas' ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              /{personal.length}
            </span>
          </div>
          <div
            className={`mt-1 text-xs tabular-nums ${
              subTab === 'personal' || subTab === 'cuadrillas' ? 'text-slate-200' : 'text-[#475569]'
            }`}
          >
            {resumenCatalogo.cuadrillasActivas} cuadrilla(s) activa(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => cambiarSubTab('vehiculos')}
          className={`text-left rounded-2xl border p-4 transition-all sirius-metric-card ${
            subTab === 'vehiculos'
              ? 'border-[#0F2942] bg-[#0F2942] text-white'
              : 'border-slate-200/90 bg-white text-[#0F2942]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                subTab === 'vehiculos' ? 'text-sky-200' : 'text-[#475569]'
              }`}
            >
              Flota vehicular
            </span>
            <Car
              className={`h-4 w-4 shrink-0 ${
                subTab === 'vehiculos' ? 'text-[#38BDF8]' : 'text-[#0284C7]'
              }`}
            />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {resumenCatalogo.vehiculosDisponibles}
            <span
              className={`text-sm font-normal ${
                subTab === 'vehiculos' ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              /{vehiculos.length}
            </span>
          </div>
          <div
            className={`mt-1 text-xs tabular-nums ${
              subTab === 'vehiculos'
                ? 'text-slate-200'
                : resumenCatalogo.vehiculosNovedad > 0
                ? 'text-[#B45309] font-semibold'
                : 'text-[#15803D]'
            }`}
          >
            {resumenCatalogo.vehiculosNovedad > 0
              ? `${resumenCatalogo.vehiculosNovedad} en taller o fuera`
              : 'Toda la flota disponible'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => cambiarSubTab('equipos')}
          className={`text-left rounded-2xl border p-4 transition-all sirius-metric-card ${
            subTab === 'equipos'
              ? 'border-[#0F2942] bg-[#0F2942] text-white'
              : 'border-slate-200/90 bg-white text-[#0F2942]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                subTab === 'equipos' ? 'text-sky-200' : 'text-[#475569]'
              }`}
            >
              Instrumental GNSS
            </span>
            <Compass
              className={`h-4 w-4 shrink-0 ${
                subTab === 'equipos' ? 'text-[#38BDF8]' : 'text-[#0284C7]'
              }`}
            />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {resumenCatalogo.equiposDisponibles}
            <span
              className={`text-sm font-normal ${
                subTab === 'equipos' ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              /{equipos.length}
            </span>
          </div>
          <div
            className={`mt-1 text-xs tabular-nums ${
              subTab === 'equipos' ? 'text-slate-200' : 'text-[#475569]'
            }`}
          >
            Receptores y rovers RTK
          </div>
        </button>

        <button
          type="button"
          onClick={() => cambiarSubTab('rentas')}
          className={`text-left rounded-2xl border p-4 transition-all sirius-metric-card ${
            subTab === 'rentas' || subTab === 'clientes'
              ? 'border-[#0F2942] bg-[#0F2942] text-white'
              : 'border-slate-200/90 bg-white text-[#0F2942]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-semibold ${
                subTab === 'rentas' || subTab === 'clientes' ? 'text-sky-200' : 'text-[#475569]'
              }`}
            >
              Rentas y clientes
            </span>
            <CalendarRange
              className={`h-4 w-4 shrink-0 ${
                subTab === 'rentas' || subTab === 'clientes' ? 'text-[#38BDF8]' : 'text-[#0284C7]'
              }`}
            />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {resumenCatalogo.rentasActivas}
            <span
              className={`ml-1.5 text-xs font-sans font-medium ${
                subTab === 'rentas' || subTab === 'clientes' ? 'text-slate-300' : 'text-[#475569]'
              }`}
            >
              activas · {clientes.length} clientes
            </span>
          </div>
          <div
            className={`mt-1 text-xs tabular-nums ${
              subTab === 'rentas' || subTab === 'clientes'
                ? 'text-slate-200'
                : resumenCatalogo.rentasVencidas > 0
                ? 'text-[#DC2626] font-semibold'
                : 'text-[#475569]'
            }`}
          >
            {resumenCatalogo.rentasVencidas > 0
              ? `${resumenCatalogo.rentasVencidas} renta(s) vencida(s)`
              : `${misiones.length} misión(es) registrada(s)`}
          </div>
        </button>
      </div>

      {/* Barra unificada: Pestañas + Buscador y Filtro */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3 space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {(
            [
              { id: 'personal', label: `Personal (${personal.length})`, icon: UserCheck },
              { id: 'cuadrillas', label: `Cuadrillas (${cuadrillas.length})`, icon: Users },
              { id: 'vehiculos', label: `Vehículos (${vehiculos.length})`, icon: Car },
              { id: 'equipos', label: `Equipos GNSS (${equipos.length})`, icon: Compass },
              { id: 'rentas', label: `Rentas y misiones (${rentas.length})`, icon: CalendarRange },
              { id: 'clientes', label: `Clientes (${clientes.length})`, icon: Building2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => cambiarSubTab(tab.id)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F2942] text-white'
                    : 'bg-[#F8FAFC] text-[#475569] hover:bg-slate-100 hover:text-[#0F2942]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="border-t border-slate-100 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder={
                subTab === 'personal'
                  ? 'Buscar por nombre, cargo o teléfono...'
                  : subTab === 'cuadrillas'
                  ? 'Buscar por brigada, jefe o integrante...'
                  : subTab === 'vehiculos'
                  ? 'Buscar por vehículo, placa o combustible...'
                  : subTab === 'equipos'
                  ? 'Buscar por modelo o serial GNSS...'
                  : subTab === 'rentas'
                  ? 'Buscar por recurso, proveedor o misión...'
                  : 'Buscar por razón social, RNC o contacto...'
              }
              className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-[#F8FAFC] pl-9 pr-3 py-2 text-xs text-[#0F2942] placeholder:text-slate-400 focus:border-[#0284C7] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl bg-[#F1F5F9] p-1">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  {
                    id: 'disponibles',
                    label:
                      subTab === 'personal' || subTab === 'cuadrillas'
                        ? 'Activos'
                        : subTab === 'clientes'
                        ? 'Con proyectos'
                        : subTab === 'rentas'
                        ? 'Activas'
                        : 'Disponibles',
                  },
                  {
                    id: 'novedad',
                    label:
                      subTab === 'personal' || subTab === 'cuadrillas'
                        ? 'De baja'
                        : subTab === 'clientes'
                        ? 'Sin proyectos'
                        : subTab === 'rentas'
                        ? 'Vencidas'
                        : 'En taller / alerta',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFiltroEstado(opt.id)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    filtroEstado === opt.id
                      ? 'bg-white text-[#0F2942] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap px-1">
              {conteosVisibles[subTab].mostrados} de {conteosVisibles[subTab].total}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 sirius-shake-feedback"
        >
          {error}
        </div>
      )}
      {okMsg && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-[#15803D]"
        >
          {okMsg}
        </div>
      )}

      {/* PERSONAL */}
      {subTab === 'personal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={mostrarFormulario ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <div className={gridColsClass}>
              {personalFiltrado.length === 0
                ? renderEmptyState(
                    'Sin personal para mostrar',
                    'Ajusta la búsqueda o registra un nuevo colaborador técnico.'
                  )
                : personalFiltrado.map((p) => {
                    const brigadasDePersona = cuadrillas.filter(
                      (c) => c.jefeId === p.id || c.miembroIds.includes(p.id)
                    );
                    const cargoTexto = resolverEtiquetaCargo(p.cargo, cargos);
                    const esJefe = brigadasDePersona.some((b) => b.jefeId === p.id);
                    const asigPersona = asignacionesActivas.filter((a) =>
                      brigadasDePersona.some((b) => b.id === a.cuadrillaId)
                    ).length;

                    return (
                      <article
                        key={p.id}
                        className="relative rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-4 flex flex-col justify-between gap-3 sirius-card-interactive"
                      >
                        <SiriusMistBackdrop tone={p.activo ? 'sky' : 'crimson'} />

                        <div className="relative z-10 space-y-2.5">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`h-10 w-10 rounded-full ring-2 ring-white shadow-sm flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                                  p.activo
                                    ? 'bg-[#0F2942] text-white'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {obtenerIniciales(p.nombre)}
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-[15px] font-bold text-[#0F2942] leading-tight truncate">
                                  {p.nombre}
                                </h3>
                                <p className="text-xs text-[#475569] truncate mt-0.5">
                                  {cargoTexto}
                                  {brigadasDePersona.length > 0
                                    ? ` · ${brigadasDePersona[0].nombre}`
                                    : ' · Sin brigada fija'}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 rounded-lg bg-white/90 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold shadow-xs shrink-0 whitespace-nowrap ${
                                p.activo ? 'text-[#15803D]' : 'text-[#DC2626]'
                              }`}
                            >
                              {p.activo ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : (
                                <PauseCircle className="h-3.5 w-3.5" />
                              )}
                              {p.activo ? 'Activo' : 'De baja'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569]">
                            <span className="inline-flex items-center gap-1 font-medium text-[#0F2942]">
                              <Briefcase className="h-3 w-3 text-[#0284C7] shrink-0" />
                              {esJefe
                                ? 'Jefe de brigada'
                                : brigadasDePersona.length > 0
                                ? 'Integrante de campo'
                                : 'Disponible'}
                            </span>
                            {p.telefono && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Phone className="h-3 w-3 text-[#475569] shrink-0" />
                                {p.telefono}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="relative z-10 border-t border-slate-100/90 pt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center divide-x divide-slate-200 text-xs">
                            <div className="pr-3">
                              <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                {brigadasDePersona.length}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">brigadas</div>
                            </div>
                            <div className="px-3">
                              <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                {asigPersona}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">rutas</div>
                            </div>
                            {canManageCatalogs && (
                              <div className="pl-2.5">
                                <select
                                  aria-label={`Cargo de ${p.nombre}`}
                                  value={p.cargo}
                                  onChange={async (e) => {
                                    try {
                                      await onGuardarPersonal({ ...p, cargo: e.target.value });
                                      notify(`Cargo de ${p.nombre} actualizado.`);
                                    } catch (err: unknown) {
                                      setError(
                                        err instanceof Error
                                          ? err.message
                                          : 'Error actualizando cargo.'
                                      );
                                    }
                                  }}
                                  className="min-h-[32px] max-w-[120px] rounded-lg border border-slate-200 bg-white/95 px-2 py-1 text-[11px] font-semibold text-[#0F2942] focus:border-[#0284C7] focus:outline-none"
                                >
                                  {cargosActivos.map((c) => (
                                    <option key={c.codigo} value={c.codigo}>
                                      {c.etiqueta}
                                    </option>
                                  ))}
                                  {!cargosActivos.some((c) => c.codigo === p.cargo) && (
                                    <option value={p.cargo}>
                                      {resolverEtiquetaCargo(p.cargo, cargos)}
                                    </option>
                                  )}
                                </select>
                              </div>
                            )}
                          </div>

                          {canManageCatalogs && (
                            <button
                              type="button"
                              onClick={() => handleTogglePersonalActivo(p)}
                              className="min-h-[34px] rounded-full bg-[#0F2942] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0284C7] shadow-xs whitespace-nowrap shrink-0"
                            >
                              {p.activo ? 'Dar de baja' : 'Reactivar'}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
            </div>
          </div>

          {canManageCatalogs && mostrarFormulario && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await onGuardarPersonal({
                    nombre: perNombre,
                    cargo: perCargo,
                    telefono: perTelefono || undefined,
                    activo: true,
                  });
                  setPerNombre('');
                  setPerTelefono('');
                  notify('Personal registrado.');
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Error guardando personal.');
                }
              }}
              className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3.5 text-xs sirius-step-pose lg:sticky lg:top-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F2942]">Agregar personal</h3>
                <button
                  type="button"
                  onClick={() => setMostrarFormulario(false)}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  aria-label="Cerrar formulario"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                required
                placeholder="Nombre completo"
                value={perNombre}
                onChange={(e) => setPerNombre(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              />
              <select
                value={perCargo}
                onChange={(e) => setPerCargo(e.target.value as CargoPersonal)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              >
                {cargosActivos.map((c) => (
                  <option key={c.codigo} value={c.codigo}>
                    {c.etiqueta}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Teléfono (ej. 809-555-0000)"
                value={perTelefono}
                onChange={(e) => setPerTelefono(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums focus:border-[#0284C7] focus:outline-none"
              />
              <button
                type="submit"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] py-2 font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar personal
              </button>
            </form>
          )}
        </div>
      )}

      {/* CUADRILLAS */}
      {subTab === 'cuadrillas' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={mostrarFormulario ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <div className={gridColsClass}>
              {cuadrillasFiltradas.length === 0
                ? renderEmptyState(
                    'Sin cuadrillas para mostrar',
                    'Ajusta la búsqueda o conforma una nueva brigada de campo.'
                  )
                : cuadrillasFiltradas.map((c) => {
                    const jefe = personal.find((p) => p.id === c.jefeId);
                    const miembros = c.miembroIds
                      .map((id) => personal.find((p) => p.id === id)?.nombre || id);
                    const rutaVinc = c.rutaId ? rutas.find((r) => r.id === c.rutaId) : undefined;
                    const esTemporal = c.tipo === 'temporal';
                    const asigBrigada = asignacionesActivas.filter(
                      (a) => a.cuadrillaId === c.id
                    ).length;
                    return (
                      <article
                        key={c.id}
                        className="relative rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-4 flex flex-col justify-between gap-3 text-xs sirius-card-interactive"
                      >
                        <SiriusMistBackdrop
                          tone={!c.activa ? 'crimson' : esTemporal ? 'amber' : 'navy'}
                        />

                        <div className="relative z-10 space-y-2.5">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`h-10 w-10 rounded-full ring-2 ring-white shadow-sm flex items-center justify-center shrink-0 ${
                                  c.activa
                                    ? 'bg-[#0F2942] text-[#38BDF8]'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                <Users className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-[15px] font-bold text-[#0F2942] leading-tight truncate">
                                  {c.nombre}
                                </h3>
                                <p className="text-xs text-[#475569] truncate mt-0.5">
                                  Jefe: <span className="font-semibold text-[#0284C7]">{jefe?.nombre || c.jefeId}</span>
                                </p>
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 rounded-lg bg-white/90 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold shadow-xs shrink-0 whitespace-nowrap ${
                                c.activa ? 'text-[#15803D]' : 'text-[#DC2626]'
                              }`}
                            >
                              {c.activa ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : (
                                <PauseCircle className="h-3.5 w-3.5" />
                              )}
                              {c.activa ? 'Activa' : 'De baja'}
                            </span>
                          </div>

                          <div className="space-y-1 text-[11px] text-[#475569]">
                            <p className="truncate font-medium text-[#0F2942]">
                              {miembros.join(' · ')}
                            </p>
                            {esTemporal && (rutaVinc || c.fechaInicio || c.fechaFin) && (
                              <p className="font-mono text-[#B45309] tabular-nums truncate">
                                {rutaVinc ? `${rutaVinc.codigoParcela} · ` : ''}
                                {c.fechaInicio || 'N/D'} → {c.fechaFin || 'N/D'}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="relative z-10 border-t border-slate-100/90 pt-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center divide-x divide-slate-200">
                            <div className="pr-3">
                              <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                {miembros.length}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">miembros</div>
                            </div>
                            <div className="px-3">
                              <div className="font-bold text-[#0F2942] leading-none">
                                {esTemporal ? 'Temporal' : 'Fija'}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">tipo</div>
                            </div>
                            <div className="pl-3">
                              <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                {asigBrigada}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">rutas</div>
                            </div>
                          </div>

                          {canManageCatalogs && (
                            <button
                              type="button"
                              onClick={() => handleToggleCuadrillaActiva(c)}
                              className="min-h-[34px] rounded-full bg-[#0F2942] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0284C7] shadow-xs whitespace-nowrap shrink-0"
                            >
                              {c.activa ? 'Dar de baja' : 'Reactivar'}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
            </div>
          </div>

          {canManageCatalogs && mostrarFormulario && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  cuaTipo === 'temporal' &&
                  cuaFechaInicio &&
                  cuaFechaFin &&
                  cuaFechaFin < cuaFechaInicio
                ) {
                  setError(
                    'La fecha fin de la cuadrilla temporal no puede ser menor a la fecha inicio.'
                  );
                  return;
                }
                try {
                  await onGuardarCuadrilla({
                    nombre: cuaNombre,
                    jefeId: cuaJefeId || personal[0]?.id || '',
                    miembroIds: Array.from(new Set([cuaJefeId, ...cuaMiembros].filter(Boolean))),
                    activa: true,
                    tipo: cuaTipo,
                    ...(cuaTipo === 'temporal'
                      ? {
                          rutaId: cuaRutaId || undefined,
                          fechaInicio: cuaFechaInicio || undefined,
                          fechaFin: cuaFechaFin || undefined,
                        }
                      : {}),
                  });
                  setCuaNombre('');
                  setCuaMiembros([]);
                  setCuaTipo('fija');
                  setCuaRutaId('');
                  notify('Cuadrilla creada.');
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Error guardando cuadrilla.');
                }
              }}
              className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3.5 text-xs sirius-step-pose lg:sticky lg:top-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F2942]">Nueva cuadrilla</h3>
                <button
                  type="button"
                  onClick={() => setMostrarFormulario(false)}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  aria-label="Cerrar formulario"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                required
                placeholder="Ej. Brigada Cibao Norte"
                value={cuaNombre}
                onChange={(e) => setCuaNombre(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              />
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Tipo de cuadrilla</label>
                <select
                  value={cuaTipo}
                  onChange={(e) => setCuaTipo(e.target.value as 'fija' | 'temporal')}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 focus:border-[#0284C7] focus:outline-none"
                >
                  <option value="fija">Fija (permanente)</option>
                  <option value="temporal">Temporal (por ruta / fechas)</option>
                </select>
              </div>
              {cuaTipo === 'temporal' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Ruta asociada (opcional)
                    </label>
                    <select
                      value={cuaRutaId}
                      onChange={(e) => setCuaRutaId(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5"
                    >
                      <option value="">Sin ruta específica</option>
                      {rutas
                        .filter((r) => r.estado !== 'cancelada')
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.codigoParcela} — {r.nombre}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Inicio</label>
                      <input
                        type="date"
                        value={cuaFechaInicio}
                        onChange={(e) => setCuaFechaInicio(e.target.value)}
                        className="w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Fin</label>
                      <input
                        type="date"
                        min={cuaFechaInicio}
                        value={cuaFechaFin}
                        onChange={(e) => setCuaFechaFin(e.target.value)}
                        className="w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Jefe de Brigada</label>
                <select
                  value={cuaJefeId}
                  onChange={(e) => setCuaJefeId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 focus:border-[#0284C7] focus:outline-none"
                >
                  {personal
                    .filter((p) => p.activo)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ({resolverEtiquetaCargo(p.cargo, cargos)})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">Integrantes</label>
                <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-2.5">
                  {personal
                    .filter((p) => p.activo)
                    .map((p) => (
                      <label key={p.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cuaMiembros.includes(p.id)}
                          onChange={() =>
                            setCuaMiembros((prev) =>
                              prev.includes(p.id)
                                ? prev.filter((x) => x !== p.id)
                                : [...prev, p.id]
                            )
                          }
                          className="accent-[#0F2942]"
                        />
                        <span>{p.nombre}</span>
                      </label>
                    ))}
                </div>
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] py-2 font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Crear cuadrilla
              </button>
            </form>
          )}
        </div>
      )}

      {/* VEHICULOS + RENDIMIENTO DE FLOTA (B4) */}
      {subTab === 'vehiculos' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569] px-1">
            <div className="flex items-center gap-2">
              <Fuel className="h-4 w-4 text-[#0284C7] shrink-0" />
              <span>
                Fuente de kilometraje:{' '}
                <strong className="text-[#0F2942]">
                  {fuenteKmActiva === 'ruta_asignada'
                    ? `Rutas asignadas (${conceptoDistanciaActivo === 'solo_ida' ? 'solo ida' : 'ida y vuelta'})`
                    : fuenteKmActiva === 'bitacora'
                    ? 'Bitácora de campo'
                    : 'Km manuales'}
                </strong>{' '}
                · Ventana 90 días · Umbral de alerta &gt; {umbralAlertaPct}% bajo el teórico.
              </span>
            </div>
            {rendimientoConfig?.esEjemploPendienteConfirmar && (
              <span className="font-semibold text-[#B45309] whitespace-nowrap">
                Parámetros de referencia pendientes de confirmar
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className={mostrarFormulario ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <div className={vehicleGridColsClass}>
                {vehiculosFiltrados.length === 0
                  ? renderEmptyState(
                      'Sin vehículos para mostrar',
                      'Ajusta los filtros o registra una nueva unidad vehicular en la flota.'
                    )
                  : vehiculosFiltrados.map((v) => {
                      const isEditing = editingVehId === v.id;
                      const rend = resumenRendimiento.find((r) => r.vehiculoId === v.id);
                      const estadoMeta = resolverEstadoRecursoMeta(v.estado);
                      const ratioEficiencia =
                        rend && rend.rendimientoRealKmGal !== null && rend.rendimientoTeoricoKmGal > 0
                          ? Math.min(
                              120,
                              Math.round(
                                (rend.rendimientoRealKmGal / rend.rendimientoTeoricoKmGal) * 100
                              )
                            )
                          : null;

                      return (
                        <article
                          key={v.id}
                          className="relative rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-4 space-y-3 text-xs sirius-card-interactive"
                        >
                          <SiriusMistBackdrop
                            tone={
                              v.estado === 'fuera_servicio' || rend?.alerta
                                ? 'crimson'
                                : v.estado === 'en_mantenimiento'
                                ? 'amber'
                                : 'navy'
                            }
                          />

                          {/* Encabezado compacto */}
                          <div className="relative z-10 flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-10 w-10 rounded-full ring-2 ring-white shadow-sm bg-[#0F2942] text-[#38BDF8] flex items-center justify-center shrink-0">
                                <Car className="h-4.5 w-4.5" />
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-[15px] font-bold text-[#0F2942] leading-tight truncate">
                                  {v.etiqueta}
                                </h3>
                                <p className="font-mono text-[11px] text-[#475569] tabular-nums truncate mt-0.5">
                                  Placa <strong className="text-[#0284C7]">{v.placa}</strong> ·{' '}
                                  {v.tipoCombustible} ({formatRD(v.precioGalonRD, moneda)}/gal)
                                </p>
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 rounded-lg bg-white/90 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold shadow-xs whitespace-nowrap shrink-0 ${estadoMeta.textClass}`}
                            >
                              {estadoMeta.icon === 'ok' && <CheckCircle2 className="h-3.5 w-3.5" />}
                              {estadoMeta.icon === 'maint' && <Wrench className="h-3.5 w-3.5" />}
                              {estadoMeta.icon === 'off' && <ShieldAlert className="h-3.5 w-3.5" />}
                              {estadoMeta.label}
                            </span>
                          </div>

                          {/* Telemetría y barra SVG compacta */}
                          {rend && (
                            <div className="relative z-10 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] tabular-nums">
                                <span>
                                  <strong className="font-mono text-[#0F2942]">{rend.cantidadCargas}</strong>{' '}
                                  cargas ·{' '}
                                  <strong className="font-mono text-[#0F2942]">{rend.totalGalones}</strong>{' '}
                                  gal ·{' '}
                                  <strong className="font-mono text-[#0F2942]">{rend.kmRecorridos} km</strong>
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                                    rend.estado === 'datos_insuficientes'
                                      ? 'text-[#475569]'
                                      : rend.alerta
                                      ? 'text-[#DC2626]'
                                      : rend.estado === 'mejor_que_esperado'
                                      ? 'text-[#0284C7]'
                                      : 'text-[#15803D]'
                                  }`}
                                >
                                  {rend.alerta ? (
                                    <AlertTriangle className="h-3 w-3" />
                                  ) : rend.estado === 'normal' ||
                                    rend.estado === 'mejor_que_esperado' ? (
                                    <CheckCircle2 className="h-3 w-3" />
                                  ) : null}
                                  {rend.etiqueta}
                                </span>
                              </div>

                              <svg
                                viewBox="0 0 100 5"
                                preserveAspectRatio="none"
                                className="h-1.5 w-full rounded-full bg-slate-100 block"
                                role="img"
                                aria-label={
                                  ratioEficiencia !== null
                                    ? `Eficiencia real al ${ratioEficiencia}% del teórico`
                                    : 'Sin datos suficientes de eficiencia'
                                }
                              >
                                <rect x={0} y={0} width={100} height={5} rx={2.5} fill="#E2E8F0" />
                                {ratioEficiencia !== null && (
                                  <rect
                                    x={0}
                                    y={0}
                                    width={Math.min(100, Math.max(8, ratioEficiencia))}
                                    height={5}
                                    rx={2.5}
                                    fill={
                                      rend.alerta
                                        ? '#DC2626'
                                        : rend.estado === 'mejor_que_esperado'
                                        ? '#0284C7'
                                        : '#15803D'
                                    }
                                  />
                                )}
                              </svg>

                              {fuenteKmActiva === 'manual' && (
                                <label className="inline-flex items-center gap-2 pt-0.5">
                                  <span className="text-[11px] text-[#475569]">Km manual:</span>
                                  <input
                                    type="number"
                                    min={0}
                                    step="1"
                                    value={kmManualPorVehiculo[v.id] ?? 0}
                                    onChange={(e) =>
                                      setKmManualPorVehiculo((prev) => ({
                                        ...prev,
                                        [v.id]: Number(e.target.value) || 0,
                                      }))
                                    }
                                    className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                                  />
                                </label>
                              )}
                            </div>
                          )}

                          {/* Fila inferior de 3 métricas + controles compactos */}
                          <div className="relative z-10 border-t border-slate-100/90 pt-2.5 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center divide-x divide-slate-200">
                              <div className="pr-3">
                                <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                  {v.kmPorGal} km/g
                                </div>
                                <div className="text-[10px] text-[#475569] mt-0.5">teórico</div>
                              </div>
                              <div className="px-3">
                                <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                  {formatRD(v.mantenimientoPorKmRD, moneda)}
                                </div>
                                <div className="text-[10px] text-[#475569] mt-0.5">mant./km</div>
                              </div>
                              <div className="pl-3">
                                <div
                                  className={`font-mono font-bold leading-none tabular-nums ${
                                    rend?.alerta
                                      ? 'text-[#DC2626]'
                                      : rend?.desviacionPct !== null &&
                                        rend?.desviacionPct !== undefined
                                      ? 'text-[#15803D]'
                                      : 'text-[#0F2942]'
                                  }`}
                                >
                                  {rend?.rendimientoRealKmGal !== null &&
                                  rend?.rendimientoRealKmGal !== undefined
                                    ? `${rend.rendimientoRealKmGal} km/g`
                                    : '—'}
                                </div>
                                <div className="text-[10px] text-[#475569] mt-0.5">
                                  {rend?.desviacionPct !== null &&
                                  rend?.desviacionPct !== undefined
                                    ? `desv. ${rend.desviacionPct > 0 ? '+' : ''}${rend.desviacionPct}%`
                                    : 'real'}
                                </div>
                              </div>
                            </div>

                            {canManageCatalogs && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <select
                                  aria-label={`Estado de ${v.etiqueta}`}
                                  value={v.estado}
                                  onChange={(e) =>
                                    handleToggleVehiculoEstado(v, e.target.value as EstadoRecurso)
                                  }
                                  className="min-h-[34px] rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#0F2942] focus:border-[#0284C7] focus:outline-none"
                                >
                                  <option value="disponible">Disponible</option>
                                  <option value="en_mantenimiento">Mantenimiento</option>
                                  <option value="fuera_servicio">Fuera servicio</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditing) {
                                      setEditingVehId(null);
                                    } else {
                                      setEditingVehId(v.id);
                                      setEditVehCombId(
                                        v.tipoCombustibleId ||
                                          combustiblesVigentes.find(
                                            (c) => c.nombre === v.tipoCombustible
                                          )?.id ||
                                          combustiblesVigentes[0]?.id ||
                                          ''
                                      );
                                      setEditVehKmGal(String(v.kmPorGal));
                                      setEditVehMantKm(String(v.mantenimientoPorKmRD));
                                    }
                                  }}
                                  className="min-h-[34px] rounded-full bg-[#0F2942] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0284C7] shadow-xs whitespace-nowrap"
                                >
                                  {isEditing ? 'Cancelar' : 'Editar tarifas'}
                                </button>
                              </div>
                            )}
                          </div>

                          {isEditing && canManageCatalogs && (
                            <div className="relative z-10 border-t border-slate-100 pt-3 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                              <label className="block">
                                <span className="text-[11px] font-semibold text-slate-600">
                                  Combustible
                                </span>
                                <select
                                  value={editVehCombId}
                                  onChange={(e) => setEditVehCombId(e.target.value)}
                                  className="mt-1 w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                                >
                                  {combustiblesVigentes.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.nombre} ({formatRD(c.precioGalonRD, moneda)}/gal)
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="text-[11px] font-semibold text-slate-600">
                                  km / galón
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={1}
                                  value={editVehKmGal}
                                  onChange={(e) => setEditVehKmGal(e.target.value)}
                                  className="mt-1 w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-[#0284C7] focus:outline-none"
                                />
                              </label>
                              <label className="block">
                                <span className="text-[11px] font-semibold text-slate-600">
                                  Mant. / km ({moneda})
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  value={editVehMantKm}
                                  onChange={(e) => setEditVehMantKm(e.target.value)}
                                  className="mt-1 w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums focus:border-[#0284C7] focus:outline-none"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={async () => {
                                  const fuel = combustiblesVigentes.find(
                                    (c) => c.id === editVehCombId
                                  );
                                  try {
                                    await onGuardarVehiculo({
                                      ...v,
                                      tipoCombustibleId: fuel?.id ?? v.tipoCombustibleId,
                                      tipoCombustible: fuel?.nombre ?? v.tipoCombustible,
                                      precioGalonRD: fuel?.precioGalonRD ?? v.precioGalonRD,
                                      kmPorGal: Number(editVehKmGal),
                                      mantenimientoPorKmRD: Number(editVehMantKm),
                                    });
                                    setEditingVehId(null);
                                    notify(`Parámetros de ${v.etiqueta} actualizados.`);
                                  } catch (err: unknown) {
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Error actualizando vehículo.'
                                    );
                                  }
                                }}
                                className="min-h-[38px] rounded-xl bg-[#0F2942] px-3 py-2 font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
                              >
                                Guardar
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
              </div>
            </div>

            {canManageCatalogs && mostrarFormulario && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const fuel =
                    combustiblesVigentes.find((c) => c.id === vehCombId) ??
                    combustiblesVigentes[0];
                  if (!fuel) {
                    setError(
                      'Configura al menos un tipo de combustible en Configuración primero.'
                    );
                    return;
                  }
                  try {
                    await onGuardarVehiculo({
                      etiqueta: vehEtiqueta,
                      placa: vehPlaca,
                      tipoCombustibleId: fuel.id,
                      tipoCombustible: fuel.nombre,
                      precioGalonRD: fuel.precioGalonRD,
                      kmPorGal: Number(vehKmGal),
                      mantenimientoPorKmRD: Number(vehMantKm),
                      estado: 'disponible',
                    });
                    setVehEtiqueta('');
                    setVehPlaca('');
                    notify('Vehículo agregado.');
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : 'Error guardando vehículo.');
                  }
                }}
                className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3.5 text-xs sirius-step-pose lg:sticky lg:top-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0F2942]">Agregar vehículo</h3>
                  <button
                    type="button"
                    onClick={() => setMostrarFormulario(false)}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                    aria-label="Cerrar formulario"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Ej. Toyota Hilux 4x4 Blanco"
                  value={vehEtiqueta}
                  onChange={(e) => setVehEtiqueta(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
                />
                <input
                  type="text"
                  required
                  placeholder="Placa (ej. L412890)"
                  value={vehPlaca}
                  onChange={(e) => setVehPlaca(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono focus:border-[#0284C7] focus:outline-none"
                />
                <label className="block">
                  <span className="text-xs font-semibold text-slate-700">
                    Tipo de combustible vigente
                  </span>
                  <select
                    value={vehCombId}
                    onChange={(e) => setVehCombId(e.target.value)}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 focus:border-[#0284C7] focus:outline-none"
                  >
                    {combustiblesActivos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} ({formatRD(c.precioGalonRD, moneda)}/gal)
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">
                      Rendimiento (km/gal)
                    </span>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      required
                      value={vehKmGal}
                      onChange={(e) => setVehKmGal(e.target.value)}
                      className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">
                      Mant./km ({moneda})
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      required
                      value={vehMantKm}
                      onChange={(e) => setVehMantKm(e.target.value)}
                      className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] py-2 font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Registrar vehículo
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* EQUIPOS GNSS */}
      {subTab === 'equipos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={mostrarFormulario ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <div className={gridColsClass}>
              {equiposFiltrados.length === 0
                ? renderEmptyState(
                    'Sin equipos GNSS para mostrar',
                    'Ajusta la búsqueda o registra un receptor base o rover RTK.'
                  )
                : equiposFiltrados.map((eq) => {
                    const estadoMeta = resolverEstadoRecursoMeta(eq.estado);
                    const asigEquipo = asignacionesActivas.filter((a) =>
                      a.equipoIds.includes(eq.id)
                    );
                    const asigProxima = asigEquipo.find((a) => a.fechaFin >= hoyIso) ?? asigEquipo[0];
                    const rutaAsig = asigProxima
                      ? rutas.find((r) => r.id === asigProxima.rutaId)
                      : undefined;
                    const rentaActiva = rentas.find(
                      (r) =>
                        r.recursoTipo === 'equipo' &&
                        r.recursoId === eq.id &&
                        rentaEstaActivaOReservada(r)
                    );

                    return (
                      <article
                        key={eq.id}
                        className="relative rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-4 flex flex-col justify-between gap-3 text-xs sirius-card-interactive"
                      >
                        <SiriusMistBackdrop
                          tone={
                            eq.estado === 'fuera_servicio'
                              ? 'crimson'
                              : eq.estado === 'en_mantenimiento'
                              ? 'amber'
                              : 'sky'
                          }
                        />

                        <div className="relative z-10 space-y-2.5">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-10 w-10 rounded-full ring-2 ring-white shadow-sm bg-[#0F2942] text-[#38BDF8] flex items-center justify-center shrink-0">
                                <Compass className="h-4.5 w-4.5" />
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-[15px] font-bold text-[#0F2942] leading-tight truncate">
                                  {eq.nombre}
                                </h3>
                                <p className="font-mono text-xs font-semibold text-[#0284C7] tabular-nums mt-0.5">
                                  SN {eq.serial}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg bg-white/90 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold shadow-xs shrink-0 whitespace-nowrap ${estadoMeta.textClass}`}
                            >
                              {estadoMeta.icon === 'ok' && <CheckCircle2 className="h-3.5 w-3.5" />}
                              {estadoMeta.icon === 'maint' && <Wrench className="h-3.5 w-3.5" />}
                              {estadoMeta.icon === 'off' && <ShieldAlert className="h-3.5 w-3.5" />}
                              {estadoMeta.label}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569]">
                            <span className="inline-flex items-center gap-1 truncate">
                              <MapPin className="h-3 w-3 text-[#0284C7] shrink-0" />
                              {asigProxima
                                ? `${rutaAsig?.codigoParcela ?? 'Ruta asignada'} · ${asigProxima.fechaInicio}`
                                : 'Libre en almacén'}
                            </span>
                            {rentaActiva && (
                              <span className="font-medium text-[#0284C7] truncate">
                                · Renta {rentaActiva.proveedor}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="relative z-10 border-t border-slate-100/90 pt-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center divide-x divide-slate-200">
                            <div className="pr-3">
                              <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                {asigEquipo.length}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">agenda</div>
                            </div>
                            <div className="pl-3">
                              <div className="font-bold text-[#0F2942] leading-none">
                                {rentaActiva ? 'Rentado' : 'Propio'}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">tenencia</div>
                            </div>
                          </div>

                          {canManageCatalogs && (
                            <select
                              aria-label={`Estado de ${eq.nombre}`}
                              value={eq.estado}
                              onChange={(e) =>
                                handleToggleEquipoEstado(eq, e.target.value as EstadoRecurso)
                              }
                              className="min-h-[34px] rounded-lg border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#0F2942] focus:border-[#0284C7] focus:outline-none"
                            >
                              <option value="disponible">Disponible</option>
                              <option value="en_mantenimiento">En mantenimiento</option>
                              <option value="fuera_servicio">Fuera de servicio</option>
                            </select>
                          )}
                        </div>
                      </article>
                    );
                  })}
            </div>
          </div>

          {canManageCatalogs && mostrarFormulario && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await onGuardarEquipo({
                    nombre: eqNombre,
                    serial: eqSerial,
                    estado: 'disponible',
                  });
                  setEqNombre('');
                  setEqSerial('');
                  notify('Equipo GNSS registrado.');
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Error guardando equipo.');
                }
              }}
              className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3.5 text-xs sirius-step-pose lg:sticky lg:top-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F2942]">Agregar equipo GNSS</h3>
                <button
                  type="button"
                  onClick={() => setMostrarFormulario(false)}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  aria-label="Cerrar formulario"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                required
                placeholder="Ej. Trimble R12i Rover"
                value={eqNombre}
                onChange={(e) => setEqNombre(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              />
              <input
                type="text"
                required
                placeholder="Serial (ej. TR-8842)"
                value={eqSerial}
                onChange={(e) => setEqSerial(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono focus:border-[#0284C7] focus:outline-none"
              />
              <button
                type="submit"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] py-2 font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar equipo
              </button>
            </form>
          )}
        </div>
      )}

      {/* RENTAS Y MISIONES (B3) */}
      {subTab === 'rentas' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569] px-1">
            <span>
              Regla de solapamiento: bloqueo entre rentas activas; contra otra misión permite
              excepción con motivo solo si distancia &lt; {umbralCercaniaKm} km.
            </span>
            {rendimientoConfig?.esEjemploPendienteConfirmar && (
              <span className="font-semibold text-[#B45309] whitespace-nowrap">
                Umbral de referencia pendiente de confirmar ({umbralCercaniaKm} km)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className={`${mostrarFormulario ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-6`}>
              {/* Tarjetas de Rentas */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-bold text-[#0F2942]">
                    Rentas registradas ({rentasFiltradas.length})
                  </h3>
                </div>

                <div className={mostrarFormulario ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-4'}>
                  {rentasFiltradas.length === 0
                    ? renderEmptyState(
                        'Sin rentas para mostrar',
                        'No hay rentas de vehículos ni equipos que coincidan con el filtro actual.'
                      )
                    : rentasFiltradas.map((r) => {
                        const vencida =
                          rentaEstaActivaOReservada(r) && Boolean(r.fechaFin) && r.fechaFin < hoyIso;
                        const misionObj = r.misionId
                          ? misiones.find((m) => m.id === r.misionId)
                          : undefined;
                        const rutaObj = r.rutaId ? rutas.find((rt) => rt.id === r.rutaId) : undefined;
                        const isImageComprobante = Boolean(
                          r.comprobanteBase64 && r.comprobanteBase64.startsWith('data:image')
                        );
                        const estadoLabel =
                          r.estado === 'finalizada'
                            ? 'Devuelta'
                            : r.estado === 'cancelada'
                            ? 'Cancelada'
                            : r.estado === 'reservada'
                            ? 'Reservada'
                            : 'Activa';

                        return (
                          <article
                            key={r.id}
                            className="relative rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-4 flex flex-col justify-between gap-3 text-xs sirius-card-interactive"
                          >
                            <SiriusMistBackdrop
                              tone={
                                vencida
                                  ? 'crimson'
                                  : r.estado === 'finalizada'
                                  ? 'navy'
                                  : 'sky'
                              }
                            />

                            <div className="relative z-10 space-y-2">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="h-10 w-10 rounded-full ring-2 ring-white shadow-sm bg-[#0F2942] text-[#38BDF8] flex items-center justify-center shrink-0">
                                    {r.recursoTipo === 'vehiculo' ? (
                                      <Car className="h-4.5 w-4.5" />
                                    ) : (
                                      <Compass className="h-4.5 w-4.5" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="text-[15px] font-bold text-[#0F2942] leading-tight truncate">
                                      {r.recursoEtiqueta || r.recursoId}
                                    </h4>
                                    <p className="text-xs text-[#475569] truncate mt-0.5">
                                      {r.recursoTipo === 'vehiculo' ? 'Vehículo' : 'Equipo GNSS'} ·{' '}
                                      {r.proveedor}
                                    </p>
                                  </div>
                                </div>

                                <span
                                  className={`inline-flex items-center gap-1 rounded-lg bg-white/90 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold shadow-xs shrink-0 whitespace-nowrap ${
                                    vencida
                                      ? 'text-[#DC2626]'
                                      : r.estado === 'finalizada'
                                      ? 'text-[#15803D]'
                                      : r.estado === 'cancelada'
                                      ? 'text-slate-500'
                                      : 'text-[#0284C7]'
                                  }`}
                                >
                                  {vencida && <AlertTriangle className="h-3.5 w-3.5" />}
                                  {vencida ? 'Vencida' : estadoLabel}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569]">
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#0F2942]">
                                  <CalendarRange className="h-3 w-3 text-[#0284C7] shrink-0" />
                                  {r.fechaInicio} → {r.fechaFin}
                                </span>
                                {(misionObj || rutaObj) && (
                                  <span className="font-semibold text-[#0284C7] truncate">
                                    {misionObj ? misionObj.nombre : ''}
                                    {misionObj && rutaObj ? ' · ' : ''}
                                    {rutaObj ? rutaObj.codigoParcela : ''}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569]">
                                {r.repartos.map((rep) => {
                                  const proyNombre =
                                    rep.proyectoId === 'sin_asignar'
                                      ? 'Sin asignar'
                                      : proyectos.find((p) => p.id === rep.proyectoId)
                                          ?.codigoContrato || rep.proyectoId;
                                  return (
                                    <span
                                      key={rep.proyectoId}
                                      className="font-mono tabular-nums"
                                    >
                                      {proyNombre}:{' '}
                                      <strong className="text-[#0F2942]">
                                        {formatRD(rep.montoRD, moneda)}
                                      </strong>
                                    </span>
                                  );
                                })}
                                {r.overrideConflicto && (
                                  <span className="font-medium text-[#B45309]">
                                    Excepción ({r.overrideConflicto.fecha}):{' '}
                                    {r.overrideConflicto.motivo}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="relative z-10 border-t border-slate-100/90 pt-2.5 flex flex-wrap items-center justify-between gap-2.5">
                              <div className="flex items-center divide-x divide-slate-200">
                                <div className="pr-3">
                                  <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                    {formatRD(r.costoTotalRD, moneda)}
                                  </div>
                                  <div className="text-[10px] text-[#475569] mt-0.5">total</div>
                                </div>
                                <div className="px-3">
                                  <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                    {r.cantidadEstimada}{' '}
                                    {r.modalidadTarifa === 'por_dia' ? 'd' : 'km'}
                                  </div>
                                  <div className="text-[10px] text-[#475569] mt-0.5">
                                    {formatRD(r.tarifaRD, moneda)}
                                  </div>
                                </div>
                                <div className="pl-3">
                                  <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                    {r.incluyeItbis ? formatRD(r.itbisRD, moneda) : 'Exento'}
                                  </div>
                                  <div className="text-[10px] text-[#475569] mt-0.5">ITBIS</div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {r.comprobanteBase64 &&
                                  (isImageComprobante ? (
                                    <MediaThumb
                                      src={r.comprobanteBase64}
                                      alt={`Comprobante renta ${r.recursoEtiqueta || r.recursoId}`}
                                      caption="Factura"
                                      sizeClass="h-9 w-9"
                                    />
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D]">
                                      <FileText className="h-3.5 w-3.5" />
                                      PDF
                                    </span>
                                  ))}

                                {canManageCatalogs &&
                                  rentaEstaActivaOReservada(r) &&
                                  onDevolverRenta && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await onDevolverRenta({
                                            rentaId: r.id,
                                            fechaDevolucion: hoyIso,
                                          });
                                          notify(
                                            `Renta (${r.recursoEtiqueta || r.recursoId}) marcada como devuelta.`
                                          );
                                        } catch (err: unknown) {
                                          setError(
                                            err instanceof Error
                                              ? err.message
                                              : 'No se pudo marcar la devolución.'
                                          );
                                        }
                                      }}
                                      className="min-h-[34px] inline-flex items-center gap-1.5 rounded-full bg-[#0F2942] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0284C7] shadow-xs whitespace-nowrap"
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                      Devolver
                                    </button>
                                  )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                </div>
              </div>

              {/* Tarjetas de Misiones */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-bold text-[#0F2942]">
                    Misiones de campo ({misionesFiltradas.length})
                  </h3>
                </div>
                {misionesFiltradas.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-6 text-xs text-[#475569]">
                    Sin misiones creadas aún.
                  </div>
                ) : (
                  <div
                    className={
                      mostrarFormulario
                        ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'
                        : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
                    }
                  >
                    {misionesFiltradas.map((m) => (
                      <article
                        key={m.id}
                        className="relative rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-4 space-y-2 text-xs sirius-card-interactive"
                      >
                        <SiriusMistBackdrop tone="navy" />
                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#0F2942] leading-tight">
                            {m.nombre}
                          </h4>
                          <span className="rounded-lg bg-white/90 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#0284C7] tabular-nums whitespace-nowrap shrink-0">
                            {m.rutaIds.length} ruta(s)
                          </span>
                        </div>
                        <div className="relative z-10 flex items-center gap-1.5 text-[#475569]">
                          <MapPin className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
                          <span className="truncate">
                            {m.zona} ({m.provincia})
                          </span>
                        </div>
                        <div className="relative z-10 font-mono text-[11px] text-[#0F2942] tabular-nums border-t border-slate-100/90 pt-2">
                          {m.fechaInicio} → {m.fechaFin}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {canManageCatalogs && mostrarFormulario && (
              <div className="lg:col-span-5 space-y-5 sirius-step-pose lg:sticky lg:top-4">
                {onGuardarRenta && (
                  <form
                    onSubmit={handleSubmitRenta}
                    className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#0F2942]">
                        Registrar renta (sin chofer)
                      </h3>
                      <button
                        type="button"
                        onClick={() => setMostrarFormulario(false)}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                        aria-label="Cerrar formulario"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Tipo de recurso
                        </span>
                        <select
                          value={rentaTipo}
                          onChange={(e) => {
                            const nextTipo = e.target.value as RentaRecursoTipo;
                            setRentaTipo(nextTipo);
                            setRentaRecursoId(
                              nextTipo === 'vehiculo'
                                ? vehiculos[0]?.id ?? ''
                                : equipos[0]?.id ?? ''
                            );
                          }}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                        >
                          <option value="vehiculo">Vehículo</option>
                          <option value="equipo">Equipo GNSS</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">Recurso</span>
                        <select
                          value={rentaRecursoId}
                          onChange={(e) => setRentaRecursoId(e.target.value)}
                          required
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                        >
                          {rentaTipo === 'vehiculo'
                            ? vehiculos.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.etiqueta} ({v.placa})
                                </option>
                              ))
                            : equipos.map((eq) => (
                                <option key={eq.id} value={eq.id}>
                                  {eq.nombre} ({eq.serial})
                                </option>
                              ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">Proveedor</span>
                        <input
                          type="text"
                          required
                          placeholder="Ej. Rent-a-Car Cibao"
                          value={rentaProveedor}
                          onChange={(e) => setRentaProveedor(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Estado inicial
                        </span>
                        <select
                          value={rentaEstadoInicial}
                          onChange={(e) =>
                            setRentaEstadoInicial(e.target.value as 'reservada' | 'activa')
                          }
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                        >
                          <option value="activa">Activa</option>
                          <option value="reservada">Reservada</option>
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Misión (opcional)
                        </span>
                        <select
                          value={rentaMisionId}
                          onChange={(e) => setRentaMisionId(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                        >
                          <option value="">Sin misión específica</option>
                          {misiones.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.nombre}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Ruta (opcional)
                        </span>
                        <select
                          value={rentaRutaId}
                          onChange={(e) => setRentaRutaId(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                        >
                          <option value="">Sin ruta directa</option>
                          {rutas.map((rt) => (
                            <option key={rt.id} value={rt.id}>
                              {rt.codigoParcela} — {rt.nombre}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">Fecha inicio</span>
                        <input
                          type="date"
                          required
                          value={rentaFechaInicio}
                          onChange={(e) => setRentaFechaInicio(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2 font-mono"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">Fecha fin</span>
                        <input
                          type="date"
                          required
                          value={rentaFechaFin}
                          onChange={(e) => setRentaFechaFin(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2 font-mono"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">Modalidad</span>
                        <select
                          value={rentaModalidad}
                          onChange={(e) =>
                            setRentaModalidad(e.target.value as ModalidadTarifaRenta)
                          }
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-2 py-2"
                        >
                          <option value="por_dia">Por día</option>
                          <option value="por_km">Por km</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Tarifa ({moneda})
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          required
                          value={rentaTarifa}
                          onChange={(e) => setRentaTarifa(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-2 py-2 font-mono tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {rentaModalidad === 'por_dia' ? 'Días est.' : 'Km est.'}
                        </span>
                        <input
                          type="number"
                          min={1}
                          step="1"
                          required
                          value={rentaCantidad}
                          onChange={(e) => setRentaCantidad(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-2 py-2 font-mono tabular-nums"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={rentaIncluyeItbis}
                          onChange={(e) => setRentaIncluyeItbis(e.target.checked)}
                          className="accent-[#0F2942]"
                        />
                        <span>Aplicar ITBIS (18%)</span>
                      </label>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-[10px] text-slate-500">
                          ITBIS: {formatRD(totalesRentaPreview.itbisRD, moneda)}
                        </div>
                        <div className="font-bold text-[#0F2942]">
                          Total: {formatRD(totalesRentaPreview.costoTotalRD, moneda)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Proyecto principal (reparto)
                        </span>
                        <select
                          value={rentaProyectoId}
                          onChange={(e) => setRentaProyectoId(e.target.value)}
                          className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                        >
                          <option value="sin_asignar">Sin asignar a proyecto</option>
                          {proyectos.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.codigoContrato} — {p.nombre}
                            </option>
                          ))}
                        </select>
                      </label>
                      {proyectos.length > 1 && rentaProyectoId !== 'sin_asignar' && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block">
                            <span className="text-[11px] font-semibold text-slate-700">
                              2do proy. (opc.)
                            </span>
                            <select
                              value={rentaProyectoSecundarioId}
                              onChange={(e) => setRentaProyectoSecundarioId(e.target.value)}
                              className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-1.5 py-2 text-[11px]"
                            >
                              <option value="">Ninguno</option>
                              {proyectos
                                .filter((p) => p.id !== rentaProyectoId)
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.codigoContrato}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label className="block">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Monto 2do
                            </span>
                            <input
                              type="number"
                              min={0}
                              step="1"
                              value={rentaMontoProyectoSecundario}
                              onChange={(e) => setRentaMontoProyectoSecundario(e.target.value)}
                              className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-200 px-2 py-2 font-mono text-[11px] tabular-nums"
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    <label className="block">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Comprobante / factura (opcional)
                      </span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={handleRentaFileChange}
                        className="mt-1 block w-full text-[11px] text-slate-600"
                      />
                      {rentaComprobanteNombre && (
                        <span className="text-[11px] font-medium text-[#15803D]">
                          Adjunto: {rentaComprobanteNombre}
                        </span>
                      )}
                    </label>

                    <input
                      type="text"
                      placeholder="Notas de entrega o condiciones (opcional)"
                      value={rentaNotas}
                      onChange={(e) => setRentaNotas(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2"
                    />

                    <button
                      type="submit"
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] py-2 font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Registrar renta
                    </button>
                  </form>
                )}

                {onCrearMision && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const hoyActual = obtenerFechaDispositivoIso();
                      const validacionFecha = validarFechaNoPasadaAgenda({
                        fechaInicio: misionFechaInicio,
                        fechaFin: misionFechaFin,
                        hoyIso: hoyActual,
                      });
                      if (!validacionFecha.valido) {
                        setError(
                          validacionFecha.error ??
                            `No se pueden programar misiones en fechas pasadas. Fecha actual del dispositivo: ${hoyActual}.`
                        );
                        return;
                      }
                      try {
                        await onCrearMision({
                          nombre: misionNombre.trim(),
                          zona: misionZona.trim(),
                          provincia: misionProvincia.trim(),
                          fechaInicio: misionFechaInicio,
                          fechaFin: misionFechaFin,
                          rutaIds: misionRutaIds,
                          notas: misionNotas.trim() || undefined,
                        });
                        setMisionNombre('');
                        setMisionZona('');
                        setMisionRutaIds([]);
                        setMisionNotas('');
                        notify('Misión creada.');
                      } catch (err: unknown) {
                        setError(
                          err instanceof Error ? err.message : 'No se pudo crear la misión.'
                        );
                      }
                    }}
                    className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3 text-xs"
                  >
                    <h3 className="text-sm font-bold text-[#0F2942]">Nueva misión de campo</h3>
                    <input
                      type="text"
                      required
                      placeholder="Nombre (ej. Misión Deslinde Norte)"
                      value={misionNombre}
                      onChange={(e) => setMisionNombre(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        placeholder="Zona (ej. Región Cibao)"
                        value={misionZona}
                        onChange={(e) => setMisionZona(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Provincia"
                        value={misionProvincia}
                        onChange={(e) => setMisionProvincia(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="date"
                        required
                        min={hoyIso}
                        value={misionFechaInicio}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMisionFechaInicio(val);
                          if (misionFechaFin < val) setMisionFechaFin(val);
                        }}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2 font-mono"
                      />
                      <input
                        type="date"
                        required
                        min={misionFechaInicio >= hoyIso ? misionFechaInicio : hoyIso}
                        value={misionFechaFin}
                        onChange={(e) => setMisionFechaFin(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 px-2.5 py-2 font-mono"
                      />
                    </div>
                    {rutas.length > 0 && (
                      <div>
                        <span className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                          Rutas agrupadas
                        </span>
                        <div className="max-h-24 overflow-y-auto space-y-1 border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-2.5">
                          {rutas.map((rt) => (
                            <label key={rt.id} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={misionRutaIds.includes(rt.id)}
                                onChange={() =>
                                  setMisionRutaIds((prev) =>
                                    prev.includes(rt.id)
                                      ? prev.filter((x) => x !== rt.id)
                                      : [...prev, rt.id]
                                  )
                                }
                                className="accent-[#0F2942]"
                              />
                              <span className="truncate">
                                {rt.codigoParcela} — {rt.nombre}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                    <button
                      type="submit"
                      className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#0F2942] bg-white py-2 font-semibold text-[#0F2942] hover:bg-[#0F2942] hover:text-white transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Crear misión
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CLIENTES */}
      {subTab === 'clientes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={mostrarFormulario ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <div className={gridColsClass}>
              {clientesFiltrados.length === 0
                ? renderEmptyState(
                    'Sin clientes para mostrar',
                    'Ajusta la búsqueda o registra una nueva empresa o propietario.'
                  )
                : clientesFiltrados.map((c) => {
                    const proysCliente = proyectos.filter((p) => p.clienteId === c.id);
                    const totalContratado = proysCliente.reduce(
                      (acc, p) => acc + (p.valorContratoRD || 0),
                      0
                    );
                    const contactoPrincipal = obtenerContactoPrincipalCliente(c, contactos);
                    const medioPrincipal =
                      contactoPrincipal.telefono ||
                      contactoPrincipal.whatsapp ||
                      contactoPrincipal.correo;

                    return (
                      <article
                        key={c.id}
                        className="relative rounded-2xl border border-slate-200/90 bg-white overflow-hidden p-4 flex flex-col justify-between gap-3 text-xs sirius-card-interactive"
                      >
                        <SiriusMistBackdrop tone="sky" />

                        <div className="relative z-10 space-y-2.5">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-10 w-10 rounded-full ring-2 ring-white shadow-sm bg-[#0284C7] text-white flex items-center justify-center font-mono text-xs font-bold shrink-0">
                                {obtenerIniciales(c.nombre)}
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-[15px] font-bold text-[#0F2942] leading-tight truncate">
                                  {c.nombre}
                                </h3>
                                <p className="font-mono text-xs font-semibold text-[#0284C7] tabular-nums mt-0.5">
                                  RNC {c.rnc}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569]">
                            <span className="inline-flex items-center gap-1 truncate font-medium text-[#0F2942]">
                              <UserCheck className="h-3 w-3 text-[#0284C7] shrink-0" />
                              {contactoPrincipal.nombre}
                            </span>
                            {medioPrincipal && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums truncate">
                                <Phone className="h-3 w-3 text-[#475569] shrink-0" />
                                {medioPrincipal}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="relative z-10 border-t border-slate-100/90 pt-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center divide-x divide-slate-200">
                            <div className="pr-3">
                              <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                {proysCliente.length}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">proyectos</div>
                            </div>
                            <div className="pl-3">
                              <div className="font-mono font-bold text-[#0F2942] leading-none tabular-nums">
                                {totalContratado > 0
                                  ? formatRD(totalContratado, moneda)
                                  : 'RD$0'}
                              </div>
                              <div className="text-[10px] text-[#475569] mt-0.5">contratado</div>
                            </div>
                          </div>

                          <span className="text-[11px] font-semibold text-[#0284C7] truncate max-w-[120px]">
                            {proysCliente[0]?.codigoContrato ?? 'Cartera SIRIUS'}
                          </span>
                        </div>
                      </article>
                    );
                  })}
            </div>
          </div>

          {canManageCatalogs && mostrarFormulario && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError(null);
                try {
                  await onCrearClienteConContactos({
                    nombre: cliNombre.trim(),
                    rnc: cliRnc.trim(),
                    contactos: [
                      {
                        nombre: cliContacto.trim(),
                        cargo: cliCargo.trim() || 'Contacto principal',
                        telefono: cliTelefono.trim() || undefined,
                        correo: cliCorreo.trim() || undefined,
                        whatsapp: cliWhatsapp.trim() || undefined,
                        esPrincipal: true,
                      },
                    ],
                  });
                  setCliNombre('');
                  setCliRnc('');
                  setCliContacto('');
                  setCliCargo('Contacto principal');
                  setCliTelefono('');
                  setCliCorreo('');
                  setCliWhatsapp('');
                  notify('Cliente y contacto principal guardados.');
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Error guardando cliente.');
                }
              }}
              className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3 text-xs sirius-step-pose lg:sticky lg:top-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F2942]">Nuevo cliente</h3>
                <button
                  type="button"
                  onClick={() => setMostrarFormulario(false)}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  aria-label="Cerrar formulario"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <input
                type="text"
                required
                placeholder="Razón social"
                value={cliNombre}
                onChange={(e) => setCliNombre(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              />
              <input
                type="text"
                required
                placeholder="RNC"
                value={cliRnc}
                onChange={(e) => setCliRnc(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono focus:border-[#0284C7] focus:outline-none"
              />
              <input
                type="text"
                required
                placeholder="Nombre contacto principal"
                value={cliContacto}
                onChange={(e) => setCliContacto(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Cargo del contacto"
                value={cliCargo}
                onChange={(e) => setCliCargo(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              />
              <input
                type="tel"
                placeholder="Teléfono (ej. 809-555-0100)"
                value={cliTelefono}
                onChange={(e) => setCliTelefono(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono focus:border-[#0284C7] focus:outline-none"
              />
              <input
                type="email"
                placeholder="Correo electrónico"
                value={cliCorreo}
                onChange={(e) => setCliCorreo(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
              />
              <input
                type="tel"
                placeholder="WhatsApp (si aplica)"
                value={cliWhatsapp}
                onChange={(e) => setCliWhatsapp(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 py-2 font-mono focus:border-[#0284C7] focus:outline-none"
              />
              <button
                type="submit"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] py-2 font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Registrar cliente
              </button>
            </form>
          )}
        </div>
      )}

      <ResourceConflictModal
        conflicts={rentaConflictos}
        onCancel={() => {
          setPendingRentaPayload(null);
          setRentaConflictos([]);
        }}
        onConfirmWithOverride={async (motivo) => {
          if (!pendingRentaPayload || !onGuardarRenta) return;
          const overrideConflicto: OverrideConflicto | undefined = motivo
            ? {
                motivo,
                usuarioId: usuarioActual?.id ?? 'sistema',
                usuarioNombre: usuarioActual?.nombre ?? 'Usuario',
                fecha: hoyIso,
              }
            : undefined;
          try {
            await onGuardarRenta({
              ...pendingRentaPayload,
              overrideConflicto,
            });
            setPendingRentaPayload(null);
            setRentaConflictos([]);
            resetRentaForm();
            notify('Renta guardada con excepción auditada.');
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar la renta.');
          }
        }}
      />
    </section>
  );
};
