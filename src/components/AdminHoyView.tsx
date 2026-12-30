import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  FileWarning,
  Receipt,
  Search,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { InteractiveMultiChart, type MultiChartDatum } from './InteractiveMultiChart';
import {
  calcularAlertasComerciales,
  obtenerFechaHoyAST,
  obtenerRentasVencidasSinDevolucion,
  obtenerResumenOnboarding,
  puedeVerConfiguracion,
} from '../domain';
import type {
  ActividadComercial,
  Asignacion,
  CategoriaViatico,
  Cliente,
  ConfiguracionEmpresa,
  Contacto,
  Cuadrilla,
  Empresa,
  EstadoAprobacionViatico,
  EstadoOnboardingEmpresa,
  OnboardingPasoId,
  Oportunidad,
  Mision,
  Personal,
  Proyecto,
  Renta,
  RolEmpresa,
  Ruta,
  Servicio,
  ServicioCatalogoConfig,
  Vehiculo,
  Viatico,
} from '../types/domain';
import { formatRD } from '../utils/geodesy';
import { coincideBusquedaFlexible } from '../utils/postel';
import { AdminHoySkeleton } from './Skeletons';
import { SplitText } from './reactbits/SplitText';

interface AdminHoyViewProps {
  rol: RolEmpresa;
  empresa: Empresa;
  personal: Personal[];
  proyectos: Proyecto[];
  serviciosConfig: ServicioCatalogoConfig[];
  rutas: Ruta[];
  servicios: Servicio[];
  asignaciones: Asignacion[];
  cuadrillas: Cuadrilla[];
  vehiculos: Vehiculo[];
  viaticos: Viatico[];
  misiones?: Mision[];
  rentas?: Renta[];
  clientes?: Cliente[];
  contactos?: Contacto[];
  oportunidades?: Oportunidad[];
  actividadesComerciales?: ActividadComercial[];
  configuracion?: ConfiguracionEmpresa | null;
  onboarding: EstadoOnboardingEmpresa | null;
  isDemo: boolean;
  isLoading?: boolean;
  usuarioNombre?: string;
  onIrAPasoOnboarding: (pasoId: OnboardingPasoId) => void;
  onAbrirOnboarding: () => void;
  onCerrarTarjetaOnboarding: () => Promise<void>;
  onAbrirModalViatico?: () => void;
  avisoCampoSlot?: React.ReactNode;
  vencimientosProactivosSlot?: React.ReactNode;
  onIrATab: (
    tab:
      | 'proyectos'
      | 'comercial'
      | 'presupuestos'
      | 'agenda'
      | 'carta_ruta'
      | 'viaticos'
      | 'catalogos'
      | 'configuracion'
  ) => void;
}


const ETIQUETA_ESTADO_VIATICO: Record<EstadoAprobacionViatico, string> = {
  aprobado: 'Aprobado',
  pendiente: 'Pendiente',
  rechazado: 'Rechazado',
};

const CATEGORIAS_CHART: Array<{ key: CategoriaViatico; label: string }> = [
  { key: 'Combustible', label: 'Combust.' },
  { key: 'Dieta', label: 'Dieta' },
  { key: 'Hospedaje', label: 'Hospedaje' },
  { key: 'Peaje', label: 'Peaje' },
  { key: 'Materiales', label: 'Materiales' },
  { key: 'Otro', label: 'Otro' },
];

export const AdminHoyView: React.FC<AdminHoyViewProps> = ({
  rol,
  empresa,
  personal,
  proyectos,
  serviciosConfig,
  rutas,
  servicios,
  asignaciones,
  cuadrillas,
  vehiculos,
  viaticos,
  misiones = [],
  rentas = [],
  clientes = [],
  contactos = [],
  oportunidades = [],
  actividadesComerciales = [],
  configuracion = null,
  onboarding,
  isDemo,
  isLoading = false,
  usuarioNombre,
  onIrAPasoOnboarding,
  onAbrirOnboarding,
  onCerrarTarjetaOnboarding,
  onAbrirModalViatico,
  avisoCampoSlot,
  vencimientosProactivosSlot,
  onIrATab,
}) => {
  const [actividadTab, setActividadTab] = useState<'comprobantes' | 'brigadas'>('comprobantes');
  const [busquedaActividad, setBusquedaActividad] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoAprobacionViatico | 'ALL'>('ALL');
  const [distribucionVista, setDistribucionVista] = useState<
    'categoria' | 'proyecto' | 'estado'
  >('categoria');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string | null>(null);
  const [mostrarAlertasComerciales, setMostrarAlertasComerciales] = useState(false);

  const hoyIso = obtenerFechaHoyAST();
  const moneda = empresa.moneda || 'RD$';
  const canViewConfig = puedeVerConfiguracion(rol);

  const alertasComerciales = useMemo(
    () =>
      calcularAlertasComerciales({
        empresaId: empresa.id,
        oportunidades,
        actividades: actividadesComerciales,
        clientes,
        contactos,
        configuracion: configuracion ?? undefined,
        hoyIso,
      }),
    [empresa.id, oportunidades, actividadesComerciales, clientes, contactos, configuracion, hoyIso]
  );

  const chartCategorias: MultiChartDatum[] = useMemo(() => {
    const mapa = new Map<
      CategoriaViatico,
      { aprobado: number; pendiente: number; comprobantes: number }
    >();
    CATEGORIAS_CHART.forEach((c) => {
      mapa.set(c.key, { aprobado: 0, pendiente: 0, comprobantes: 0 });
    });

    viaticos.forEach((v) => {
      if (v.estadoAprobacion === 'rechazado') return;
      const cur = mapa.get(v.categoria) ?? { aprobado: 0, pendiente: 0, comprobantes: 0 };
      cur.comprobantes += 1;
      if (v.estadoAprobacion === 'aprobado') {
        cur.aprobado += Math.round(v.montoAprobadoEmpresaRD ?? v.montoRD);
      } else {
        cur.pendiente += Math.round(v.montoRD);
      }
      mapa.set(v.categoria, cur);
    });

    return CATEGORIAS_CHART.map((c) => {
      const vals = mapa.get(c.key) ?? { aprobado: 0, pendiente: 0, comprobantes: 0 };
      return {
        id: c.key,
        label: c.label,
        fullLabel: c.key,
        subtitle: `${vals.comprobantes} comprobante(s)`,
        primaryValue: vals.aprobado,
        secondaryValue: vals.pendiente,
      };
    }).filter((item) => item.primaryValue > 0 || (item.secondaryValue ?? 0) > 0);
  }, [viaticos]);

  const chartProyectos: MultiChartDatum[] = useMemo(() => {
    const mapa = new Map<
      string,
      { label: string; fullLabel: string; subtitle?: string; aprobado: number; pendiente: number; count: number }
    >();

    viaticos.forEach((v) => {
      if (v.estadoAprobacion === 'rechazado') return;
      const repartos =
        v.repartos && v.repartos.length > 0
          ? v.repartos
          : [{ proyectoId: 'sin_asignar' as const, montoRD: v.montoRD }];
      const totalRep = repartos.reduce((s, r) => s + Math.max(0, r.montoRD), 0);
      const montoBase =
        v.estadoAprobacion === 'aprobado' ? v.montoAprobadoEmpresaRD ?? v.montoRD : v.montoRD;

      repartos.forEach((r) => {
        const key = r.proyectoId || 'sin_asignar';
        const ratio = totalRep > 0 ? Math.max(0, r.montoRD) / totalRep : 1 / repartos.length;
        const montoAsignado = Math.round(montoBase * ratio);
        const proy = key === 'sin_asignar' ? undefined : proyectos.find((p) => p.id === key);
        const shortPart = proy?.codigoContrato
          ? proy.codigoContrato.split('-').slice(-1)[0] || proy.codigoContrato.slice(0, 8)
          : undefined;
        const existing = mapa.get(key) ?? {
          label: proy ? (shortPart ? `P-${shortPart}` : proy.nombre.slice(0, 10)) : 'General',
          fullLabel: proy ? proy.nombre : 'Sin proyecto asignado',
          subtitle: proy?.codigoContrato,
          aprobado: 0,
          pendiente: 0,
          count: 0,
        };
        existing.count += 1;
        if (v.estadoAprobacion === 'aprobado') existing.aprobado += montoAsignado;
        else existing.pendiente += montoAsignado;
        mapa.set(key, existing);
      });
    });

    return Array.from(mapa.entries())
      .map(([id, vals]) => ({
        id,
        label: vals.label,
        fullLabel: vals.fullLabel,
        subtitle: vals.subtitle ? `${vals.subtitle} · ${vals.count} reg.` : `${vals.count} registro(s)`,
        primaryValue: vals.aprobado,
        secondaryValue: vals.pendiente,
      }))
      .filter((d) => d.primaryValue > 0 || (d.secondaryValue ?? 0) > 0)
      .sort((a, b) => b.primaryValue + (b.secondaryValue ?? 0) - (a.primaryValue + (a.secondaryValue ?? 0)))
      .slice(0, 8);
  }, [viaticos, proyectos]);

  const chartEstados: MultiChartDatum[] = useMemo(() => {
    let aprobados = 0;
    let pendientes = 0;
    let rechazados = 0;
    let cAprob = 0;
    let cPend = 0;
    let cRech = 0;

    viaticos.forEach((v) => {
      if (v.estadoAprobacion === 'aprobado') {
        aprobados += Math.round(v.montoAprobadoEmpresaRD ?? v.montoRD);
        cAprob += 1;
      } else if (v.estadoAprobacion === 'pendiente') {
        pendientes += Math.round(v.montoRD);
        cPend += 1;
      } else {
        rechazados += Math.round(v.montoRD);
        cRech += 1;
      }
    });

    const rentasAct = rentas.filter((r) => r.estado === 'activa' || r.estado === 'reservada');
    const rentasTotal = Math.round(rentasAct.reduce((s, r) => s + r.costoTotalRD, 0));

    return [
      {
        id: 'aprobado',
        label: 'Aprob.',
        fullLabel: 'Viáticos aprobados',
        subtitle: `${cAprob} comprobante(s)`,
        primaryValue: aprobados,
        colorHex: '#15803D',
      },
      {
        id: 'pendiente',
        label: 'Por rev.',
        fullLabel: 'Por revisar / pendientes',
        subtitle: `${cPend} comprobante(s)`,
        primaryValue: pendientes,
        colorHex: '#0284C7',
      },
      {
        id: 'rentas',
        label: 'Rentas',
        fullLabel: 'Rentas activas de flota/equipo',
        subtitle: `${rentasAct.length} activa(s)`,
        primaryValue: rentasTotal,
        colorHex: '#0F2942',
      },
      {
        id: 'rechazado',
        label: 'Rechaz.',
        fullLabel: 'Comprobantes rechazados',
        subtitle: `${cRech} comprobante(s)`,
        primaryValue: rechazados,
        colorHex: '#DC2626',
        alert: rechazados > 0,
      },
    ].filter((d) => d.primaryValue > 0);
  }, [viaticos, rentas]);

  const activeDistribucionData =
    distribucionVista === 'categoria'
      ? chartCategorias
      : distribucionVista === 'proyecto'
      ? chartProyectos
      : chartEstados;

  const distribucionShares = useMemo(() => {
    const palette = ['#0F2942', '#0284C7', '#0D9488', '#D97706', '#6366F1', '#0369A1'];
    const totals = activeDistribucionData.map((d, idx) => ({
      id: d.id,
      label: d.fullLabel,
      shortLabel: d.label,
      total: Math.max(0, d.primaryValue) + Math.max(0, d.secondaryValue ?? 0),
      colorHex: d.colorHex || palette[idx % palette.length],
    }));
    const grandTotal = totals.reduce((s, item) => s + item.total, 0);
    return {
      grandTotal,
      items: totals
        .sort((a, b) => b.total - a.total)
        .map((item) => ({
          ...item,
          pct: grandTotal > 0 ? Math.round((item.total / grandTotal) * 1000) / 10 : 0,
        })),
    };
  }, [activeDistribucionData]);

  const actividadesFiltradas = useMemo(() => {
    const q = busquedaActividad.trim();
    return [...viaticos]
      .sort((a, b) => {
        const cmp = b.fechaIso.localeCompare(a.fechaIso);
        return cmp !== 0 ? cmp : b.timestampAST.localeCompare(a.timestampAST);
      })
      .filter((v) => {
        if (estadoFiltro !== 'ALL' && v.estadoAprobacion !== estadoFiltro) return false;
        if (!q) return true;
        return (
          coincideBusquedaFlexible(v.comercio, q) ||
          coincideBusquedaFlexible(v.creadoPorNombre, q) ||
          coincideBusquedaFlexible(v.categoria, q) ||
          coincideBusquedaFlexible(v.ncf || '', q)
        );
      })
      .slice(0, 6);
  }, [viaticos, busquedaActividad, estadoFiltro]);

  const topCategoriaShare = useMemo(() => {
    const counts = new Map<string, number>();
    let total = 0;
    viaticos.forEach((v) => {
      if (v.estadoAprobacion === 'rechazado') return;
      const m = v.estadoAprobacion === 'aprobado' ? v.montoAprobadoEmpresaRD ?? v.montoRD : v.montoRD;
      counts.set(v.categoria, (counts.get(v.categoria) ?? 0) + m);
      total += m;
    });
    let topName = 'Sin registros';
    let topMonto = 0;
    counts.forEach((val, key) => {
      if (val > topMonto) {
        topMonto = val;
        topName = key;
      }
    });
    const pct = total > 0 ? Math.round((topMonto / total) * 100) : 0;
    return { topName, topMonto, pct };
  }, [viaticos]);

  if (isLoading) {
    return <AdminHoySkeleton />;
  }

  const resumenOnboarding =
    rol === 'admin' && onboarding
      ? obtenerResumenOnboarding(onboarding, isDemo, {
          empresa,
          personal,
          vehiculos,
          serviciosConfig,
          proyectos,
          esDemo: isDemo,
        })
      : null;

  const asignacionesHoy = asignaciones.filter(
    (a) => a.fechaInicio <= hoyIso && a.fechaFin >= hoyIso
  );
  const cuadrillasActivasHoyIds = new Set(asignacionesHoy.map((a) => a.cuadrillaId));
  const cuadrillasDisponibles = cuadrillas.filter((c) => c.activa).length;

  const viaticosPendientes = viaticos.filter((v) => v.estadoAprobacion === 'pendiente');
  const totalPendientesRD = viaticosPendientes.reduce((acc, v) => acc + v.montoRD, 0);
  const totalAprobadosRD = viaticos
    .filter((v) => v.estadoAprobacion === 'aprobado')
    .reduce((acc, v) => acc + (v.montoAprobadoEmpresaRD ?? v.montoRD), 0);
  const totalViaticosControlRD = totalAprobadosRD + totalPendientesRD;
  const pctAprobadoCartera =
    totalViaticosControlRD > 0
      ? Math.round((totalAprobadosRD / totalViaticosControlRD) * 100)
      : 0;
  const ticketPromedioRD =
    viaticos.length > 0 ? Math.round(totalViaticosControlRD / viaticos.length) : 0;

  const rentasActivas = rentas.filter(
    (r) => r.estado === 'activa' || r.estado === 'reservada'
  );
  const totalRentasActivasRD = rentasActivas.reduce((acc, r) => acc + r.costoTotalRD, 0);

  const vehiculosDisponibles = vehiculos.filter((v) => v.estado !== 'en_mantenimiento').length;
  const vehiculosMantenimiento = vehiculos.filter((v) => v.estado === 'en_mantenimiento');
  const serviciosEnCampo = servicios.filter((s) => s.estado === 'en_campo');
  const serviciosProcesando = servicios.filter((s) => s.estado === 'procesando');
  const rentasVencidas = obtenerRentasVencidasSinDevolucion(rentas, hoyIso);

  const coberturaCuadrillasPct =
    cuadrillasDisponibles > 0
      ? Math.min(100, Math.round((cuadrillasActivasHoyIds.size / cuadrillasDisponibles) * 100))
      : 0;
  const disponibilidadFlotaPct =
    vehiculos.length > 0
      ? Math.min(100, Math.round((vehiculosDisponibles / vehiculos.length) * 100))
      : 0;

  const misionesPendientesAprobacion = misiones.filter(
    (m) => m.estadoAprobacion === 'pendiente_aprobacion'
  );
  const misionesEnCurso = misiones.filter((m) => m.estadoRuta === 'en_curso');

  const primerNombre = usuarioNombre ? usuarioNombre.split(' ')[0] : '';
  const saludoTitulo = primerNombre
    ? `Resumen operativo, ${primerNombre}`
    : `Inicio · ${empresa.nombre}`;

  return (
    <div className="space-y-5">
      {/* Greeting Header — Operación diaria independiente de Proyectos */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-[30px] font-semibold tracking-[-0.024em] text-[#0F2942] text-balance leading-tight">
            <SplitText text={saludoTitulo} delay={18} duration={0.42} fromY={10} />
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] mt-1">
            Supervisa cuadrillas activas, cartas de ruta, viáticos y flota en{' '}
            <span className="font-semibold text-[#0F2942]">{empresa.nombre}</span> ·{' '}
            <span className="font-mono">{hoyIso}</span> (AST)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onIrATab('carta_ruta')}
            className="sirius-quick-tile min-h-[40px] px-4 py-2 text-xs font-semibold rounded-full border border-[#0F2942]/[0.1] bg-white hover:bg-[#FAFAFC] text-[#0F2942] whitespace-nowrap shrink-0"
          >
            Cartas de Ruta ({misionesEnCurso.length} en vivo)
          </button>
          <button
            type="button"
            onClick={() => onIrATab('agenda')}
            className="sirius-quick-tile min-h-[40px] px-4 py-2 text-xs font-semibold rounded-full border border-[#0F2942]/[0.1] bg-white hover:bg-[#FAFAFC] text-[#0F2942] whitespace-nowrap shrink-0"
          >
            Agenda de hoy
          </button>
          <button
            type="button"
            onClick={() => onIrATab('viaticos')}
            className="sirius-quick-tile min-h-[40px] px-4 py-2 text-xs font-semibold rounded-full border border-[#0F2942]/[0.1] bg-white hover:bg-[#FAFAFC] text-[#0F2942] whitespace-nowrap shrink-0"
          >
            Viáticos
          </button>
          {canViewConfig && (
            <button
              type="button"
              onClick={() => onIrATab('configuracion')}
              className="sirius-quick-tile min-h-[40px] px-4 py-2 text-xs font-semibold rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] hover:bg-white text-[#475569] hover:text-[#0F2942] whitespace-nowrap shrink-0"
            >
              Configuración
            </button>
          )}
        </div>
      </div>

      {/* Atención prioritaria hoy (Admin y Coordinador) */}
      <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F2942]">
          <Clock className="h-4 w-4 text-[#0284C7] shrink-0" />
          <span>Atención prioritaria hoy</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {misionesPendientesAprobacion.length > 0 && (
            <button
              type="button"
              onClick={() => onIrATab('carta_ruta')}
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 font-semibold text-[#0F2942] hover:bg-sky-100 whitespace-nowrap"
            >
              <Truck className="h-3.5 w-3.5 text-[#0284C7]" />
              {misionesPendientesAprobacion.length} carta(s) por aprobar
            </button>
          )}
          {viaticosPendientes.length > 0 && (
            <button
              type="button"
              onClick={() => onIrATab('viaticos')}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-semibold text-[#B45309] hover:bg-amber-100 whitespace-nowrap"
            >
              <Receipt className="h-3.5 w-3.5" />
              {viaticosPendientes.length} viático(s) por revisar
            </button>
          )}
          {rentasVencidas.length > 0 && (
            <button
              type="button"
              onClick={() => onIrATab('catalogos')}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-semibold text-[#991B1B] hover:bg-rose-100 whitespace-nowrap"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {rentasVencidas.length} renta(s) vencida(s)
            </button>
          )}
          {alertasComerciales.length > 0 && (
            <button
              type="button"
              onClick={() => onIrATab('comercial')}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1 font-semibold text-[#0F2942] hover:bg-[#F5F5F7] whitespace-nowrap"
            >
              <Briefcase className="h-3.5 w-3.5 text-[#0284C7]" />
              {alertasComerciales.length} seguimiento(s) CRM
            </button>
          )}
          {misionesPendientesAprobacion.length === 0 &&
            viaticosPendientes.length === 0 &&
            rentasVencidas.length === 0 &&
            alertasComerciales.length === 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                <CheckCircle2 className="h-4 w-4" />
                Operación al día · Sin aprobaciones pendientes
              </span>
            )}
        </div>
      </div>

      {/* Notificaciones proactivas de licitaciones y contratos por vencer (1 fila compacta plegable) */}
      {vencimientosProactivosSlot && <div className="min-w-0">{vencimientosProactivosSlot}</div>}

      {/* Tarjeta opcional de Onboarding (solo Administrador) */}
      {resumenOnboarding && resumenOnboarding.debeMostrarTarjetaHoy && (
        <div className="bg-white border border-[#0F2942]/[0.08] rounded-[18px] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2942]">
                <Compass className="w-4 h-4 text-[#0284C7] shrink-0" />
                <span>
                  Puesta en marcha de la empresa ({resumenOnboarding.pasosCompletados.length}/
                  {resumenOnboarding.totalPasos} completos reales)
                </span>
              </div>
              <p className="text-xs text-[#475569]">
                Faltan {resumenOnboarding.pasosPendientes.length} de {resumenOnboarding.totalPasos}{' '}
                pasos opcionales para dejar lista la operación de {empresa.nombre}
                {resumenOnboarding.pasosCompletadosManuales.length > 0
                  ? ` · ${resumenOnboarding.pasosCompletadosManuales.length} completado(s) manualmente sin datos.`
                  : '.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onAbrirOnboarding}
                className="sirius-depth-primary min-h-[42px] px-4 py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors"
              >
                Continuar asistente
              </button>
              <button
                type="button"
                onClick={() => {
                  onCerrarTarjetaOnboarding().catch(() => {});
                }}
                title="Ocultar tarjeta de configuración en Inicio"
                aria-label="Ocultar tarjeta de configuración en Inicio"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#15803D] transition-all"
              style={{ width: `${resumenOnboarding.porcentajeReal}%` }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {resumenOnboarding.detallePasos.map(({ paso, estado, etiquetaEstado }) => {
              const isPending = estado === 'pendiente';
              const isManual = estado === 'completo_manual';
              return (
                <button
                  key={paso.id}
                  type="button"
                  onClick={() => onIrAPasoOnboarding(paso.id)}
                  className={`group sirius-quick-tile flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left text-xs min-h-[44px] ${
                    isPending
                      ? 'bg-[#F8FAFC] hover:bg-slate-100 border-slate-200 text-[#0F2942]'
                      : isManual
                      ? 'bg-amber-50/70 hover:bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className={`sirius-icon-pop w-4 h-4 shrink-0 ${
                        estado === 'completo'
                          ? 'text-[#15803D]'
                          : isManual
                          ? 'text-[#B45309]'
                          : estado === 'saltado'
                          ? 'text-slate-400'
                          : 'text-slate-300'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {paso.numero}. {paso.titulo}
                      </div>
                      {isManual && (
                        <div className="text-[11px] font-semibold text-[#B45309] truncate">
                          {etiquetaEstado}
                        </div>
                      )}
                    </div>
                  </div>
                  <ArrowRight className="sirius-icon-right w-3.5 h-3.5 shrink-0 text-slate-400 group-hover:text-[#0284C7]" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Alerta de rentas vencidas sin devolución */}
      {rentasVencidas.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-amber-950">
              <div className="font-bold">
                {rentasVencidas.length} renta(s) vencida(s) sin devolución registrada
              </div>
              <div className="text-amber-900">
                {rentasVencidas
                  .map(
                    (r) =>
                      `${r.recursoEtiqueta || r.recursoId} (${r.proveedor}, venció ${r.fechaFin})`
                  )
                  .join(' · ')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onIrATab('catalogos')}
            className="min-h-[40px] px-4 py-2 bg-[#B45309] hover:bg-amber-900 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            Revisar rentas
          </button>
        </div>
      )}

      {/* Fila compacta y desplegable: Monitor de campo + Alertas comerciales (mantiene KPIs arriba sin saturar) */}
      {(avisoCampoSlot || alertasComerciales.length > 0) && (
        <div
          className={`grid grid-cols-1 gap-3 items-start ${
            avisoCampoSlot && alertasComerciales.length > 0 ? 'xl:grid-cols-2' : ''
          }`}
        >
          {avisoCampoSlot && <div className="min-w-0">{avisoCampoSlot}</div>}

          {alertasComerciales.length > 0 && (() => {
            const criticasCount = alertasComerciales.filter((a) => a.severidad === 'critica').length;
            const advertenciasCount = alertasComerciales.filter((a) => a.severidad === 'advertencia').length;
            const resumenSeveridad = [
              criticasCount > 0 ? `${criticasCount} crítica${criticasCount === 1 ? '' : 's'}` : null,
              advertenciasCount > 0 ? `${advertenciasCount} aviso${advertenciasCount === 1 ? '' : 's'}` : null,
              criticasCount === 0 && advertenciasCount === 0 ? `${alertasComerciales.length} seguimiento(s)` : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <section
                aria-label="Alertas comerciales"
                className="min-w-0 rounded-[18px] border border-[#0F2942]/[0.08] bg-white transition-colors"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setMostrarAlertasComerciales((prev) => !prev)}
                    aria-expanded={mostrarAlertasComerciales}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] ${
                        criticasCount > 0
                          ? 'bg-rose-50 text-[#DC2626]'
                          : advertenciasCount > 0
                          ? 'bg-amber-50 text-[#B45309]'
                          : 'bg-sky-50 text-[#0284C7]'
                      }`}
                    >
                      <Briefcase className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h2 className="text-sm font-semibold text-[#0F2942] truncate">
                          Alertas comerciales
                        </h2>
                        <span className="font-mono text-[11px] font-semibold text-[#0284C7] tabular-nums whitespace-nowrap">
                          · {alertasComerciales.length}
                        </span>
                      </div>
                      <p className="text-xs text-[#475569] truncate">{resumenSeveridad}</p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onIrATab('comercial')}
                      className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] min-h-[36px] whitespace-nowrap shrink-0 transition-colors"
                    >
                      <span>Pipeline</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#0284C7]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMostrarAlertasComerciales((prev) => !prev)}
                      aria-expanded={mostrarAlertasComerciales}
                      className="inline-flex items-center gap-1 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] min-h-[36px] whitespace-nowrap shrink-0 transition-colors"
                    >
                      <span>{mostrarAlertasComerciales ? 'Ocultar' : 'Ver'}</span>
                      {mostrarAlertasComerciales ? (
                        <ChevronUp className="h-3.5 w-3.5 text-[#475569]" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-[#475569]" />
                      )}
                    </button>
                  </div>
                </div>

                {mostrarAlertasComerciales && (
                  <div className="border-t border-[#0F2942]/[0.06] px-4 py-3 space-y-2.5">
                    <div className="divide-y divide-[#0F2942]/[0.06] rounded-[14px] border border-[#0F2942]/[0.08] overflow-hidden">
                      {alertasComerciales.slice(0, 5).map((alerta) => {
                        const IconAlerta =
                          alerta.tipo === 'formalizacion_contrato_vencida' ||
                          alerta.tipo === 'licitacion_vencida'
                            ? AlertTriangle
                            : alerta.tipo === 'documentos_pendientes'
                            ? FileWarning
                            : Clock;
                        const iconTone =
                          alerta.severidad === 'critica'
                            ? 'bg-rose-50 text-[#DC2626]'
                            : alerta.severidad === 'advertencia'
                            ? 'bg-amber-50 text-[#B45309]'
                            : 'bg-sky-50 text-[#0284C7]';
                        return (
                          <div
                            key={alerta.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconTone}`}>
                                <IconAlerta className="h-3.5 w-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-[#0F2942] leading-snug">
                                  {alerta.titulo}
                                </div>
                                <div className="text-[11px] text-[#475569]">
                                  {alerta.detalle}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 pl-9 sm:pl-0">
                              <span className="font-mono text-[11px] font-medium text-[#475569] tabular-nums">
                                {alerta.fechaReferenciaIso}
                              </span>
                              <button
                                type="button"
                                onClick={() => onIrATab('comercial')}
                                className="rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] whitespace-nowrap"
                              >
                                Gestionar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#475569]">
                      <span>
                        {alertasComerciales.length > 5
                          ? `Mostrando 5 de ${alertasComerciales.length} alertas.`
                          : `${alertasComerciales.length} alerta(s) activa(s).`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onIrATab('comercial')}
                        className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:text-[#0F2942]"
                      >
                        <span>Abrir pipeline</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </section>
            );
          })()}
        </div>
      )}

      {/* Row 1: Balanced Command Center (5 cols Operación & Cartera completa + 7 cols 2x2 KPIs & Cobertura) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Operación en Campo Hoy + Cartera operativa (zero amount truncation) */}
        <div className="xl:col-span-5 rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#475569]">
                Operación en Campo Hoy
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#0284C7]">
                {hoyIso} · AST
              </span>
            </div>

            <div>
              <div className="font-mono text-3xl font-semibold tracking-[-0.025em] text-[#0F2942] tabular-nums">
                {asignacionesHoy.length}{' '}
                <span className="text-base font-semibold text-[#475569]">
                  {asignacionesHoy.length === 1 ? 'brigada hoy' : 'brigadas hoy'}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#475569]">
                <span className="font-semibold text-[#15803D]">{serviciosEnCampo.length}</span>{' '}
                {serviciosEnCampo.length === 1 ? 'servicio activo' : 'servicios activos'} en terreno
                {' · '}
                <span className="font-semibold text-[#0F2942]">
                  {cuadrillasActivasHoyIds.size}/{cuadrillasDisponibles}
                </span>{' '}
                cuadrillas desplegadas
              </p>
            </div>

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => (onAbrirModalViatico ? onAbrirModalViatico() : onIrATab('viaticos'))}
                className="group sirius-depth-primary inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0284C7] px-4 py-2.5 text-sm sm:text-xs font-semibold text-white hover:bg-[#0369A1] transition-colors min-h-[44px] whitespace-nowrap"
              >
                <Camera className="sirius-icon-pop h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                Registrar viático
              </button>
              <button
                type="button"
                onClick={() => onIrATab('agenda')}
                className="group sirius-quick-tile inline-flex items-center justify-center gap-1.5 rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-4 py-2.5 text-sm sm:text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] min-h-[44px] whitespace-nowrap"
              >
                <CalendarDays className="sirius-icon-pop h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#0284C7] shrink-0" />
                Programar agenda
              </button>
            </div>
          </div>

          {/* Cartera operativa — crisp hairline rows with complete tabular amounts */}
          <div className="pt-4 border-t border-[#0F2942]/[0.06] space-y-2">
            <div className="flex items-center justify-between text-xs text-[#475569] pb-1">
              <span className="font-semibold text-[#0F2942]">Cartera operativa</span>
              <span className="tabular-nums">{viaticos.length} comprobantes</span>
            </div>

            <div className="divide-y divide-[#0F2942]/[0.06] rounded-[14px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] overflow-hidden">
              <button
                type="button"
                onClick={() => onIrATab('viaticos')}
                className="sirius-quick-row w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-white"
              >
                <div className="min-w-0 sirius-row-lead">
                  <div className="text-xs font-semibold text-[#0F2942]">Aprobados</div>
                  <div className="text-[11px] font-medium text-[#15803D]">
                    Cargo a empresa ({pctAprobadoCartera}% de cartera)
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-[#0F2942] tabular-nums whitespace-nowrap shrink-0">
                  {formatRD(totalAprobadosRD, moneda)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onIrATab('viaticos')}
                className="sirius-quick-row w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-white"
              >
                <div className="min-w-0 sirius-row-lead">
                  <div className="text-xs font-semibold text-[#0F2942]">Por revisar</div>
                  <div className="text-[11px] font-medium text-[#B45309]">
                    {viaticosPendientes.length} comprobante(s) pendiente(s)
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-[#0F2942] tabular-nums whitespace-nowrap shrink-0">
                  {formatRD(totalPendientesRD, moneda)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onIrATab('catalogos')}
                className="sirius-quick-row w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-white"
              >
                <div className="min-w-0 sirius-row-lead">
                  <div className="text-xs font-semibold text-[#0F2942]">Rentas activas</div>
                  <div className="text-[11px] font-medium text-[#0284C7]">
                    {rentasActivas.length} contrato(s) vigente(s)
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-[#0F2942] tabular-nums whitespace-nowrap shrink-0">
                  {formatRD(totalRentasActivasRD, moneda)}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: 2x2 Operational KPI Bento + Cobertura Operativa Hoy */}
        <div className="xl:col-span-7 rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-4 sm:p-5 flex flex-col justify-between gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 gap-3">
            {/* Focal Dark Brand Tile (Apple alternating tile grammar) */}
            <button
              type="button"
              onClick={() => onIrATab('viaticos')}
              className="group sirius-card-enter sirius-metric-card-focal rounded-[16px] bg-[#0F2942] hover:bg-[#091A2C] p-4 text-left text-white flex flex-col justify-between min-h-[118px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-sky-200">Viáticos Activos</span>
                <ArrowUpRight className="sirius-icon-shift h-4 w-4 text-[#38BDF8] shrink-0" />
              </div>
              <div>
                <div className="font-mono text-lg sm:text-xl font-semibold tabular-nums tracking-tight whitespace-nowrap">
                  {formatRD(totalViaticosControlRD, moneda)}
                </div>
                <div className="mt-1 text-[11px] text-slate-300 tabular-nums">
                  {viaticos.length} comprobante(s) · {pctAprobadoCartera}% aprob.
                </div>
              </div>
            </button>

            {/* Servicios en Terreno */}
            <button
              type="button"
              onClick={() => onIrATab('agenda')}
              style={{ animationDelay: '35ms' }}
              className="group sirius-card-enter sirius-card-interactive rounded-[16px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-4 text-left flex flex-col justify-between hover:bg-white min-h-[118px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#475569]">Servicios Hoy</span>
                <Compass className="sirius-icon-pop h-4 w-4 text-[#0284C7] shrink-0" />
              </div>
              <div>
                <div className="font-mono text-lg sm:text-xl font-semibold text-[#0F2942] tabular-nums tracking-tight">
                  {serviciosEnCampo.length}
                </div>
                <div className="mt-1 text-[11px] font-semibold text-[#0284C7] tabular-nums">
                  {serviciosProcesando.length} en gabinete
                </div>
              </div>
            </button>

            {/* Cuadrillas Hoy */}
            <button
              type="button"
              onClick={() => onIrATab('agenda')}
              style={{ animationDelay: '70ms' }}
              className="group sirius-card-enter sirius-card-interactive rounded-[16px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-4 text-left flex flex-col justify-between hover:bg-white min-h-[118px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#475569]">Cuadrillas Hoy</span>
                <Users className="sirius-icon-pop h-4 w-4 text-[#0F2942] shrink-0" />
              </div>
              <div>
                <div className="font-mono text-lg sm:text-xl font-semibold text-[#0F2942] tabular-nums tracking-tight">
                  {cuadrillasActivasHoyIds.size} / {cuadrillasDisponibles}
                </div>
                <div className="mt-1 text-[11px] text-[#475569] tabular-nums">
                  {coberturaCuadrillasPct}% desplegadas
                </div>
              </div>
            </button>

            {/* Flota Vehicular */}
            <button
              type="button"
              onClick={() => onIrATab('catalogos')}
              style={{ animationDelay: '105ms' }}
              className="group sirius-card-enter sirius-card-interactive rounded-[16px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-4 text-left flex flex-col justify-between hover:bg-white min-h-[118px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#475569]">Flota Disponible</span>
                <Truck className="sirius-icon-pop h-4 w-4 text-[#15803D] shrink-0" />
              </div>
              <div>
                <div className="font-mono text-lg sm:text-xl font-semibold text-[#0F2942] tabular-nums tracking-tight">
                  {vehiculosDisponibles} / {vehiculos.length}
                </div>
                <div className="mt-1 text-[11px] text-[#475569] tabular-nums">
                  {vehiculosMantenimiento.length} en taller
                </div>
              </div>
            </button>
          </div>

          {/* Cobertura Operativa Hoy — integrated horizontally with crisp progress bars */}
          <div className="pt-4 border-t border-[#0F2942]/[0.06] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#0F2942]">Cobertura Operativa Hoy</h3>
              <span className="font-mono text-xs font-bold text-[#0284C7] tabular-nums">
                {coberturaCuadrillasPct}% brigadas · {disponibilidadFlotaPct}% flota
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#475569] tabular-nums">
                  <span>Cuadrillas en terreno</span>
                  <span className="font-mono font-semibold text-[#0F2942]">
                    {cuadrillasActivasHoyIds.size} / {cuadrillasDisponibles}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0284C7] transition-all"
                    style={{ width: `${coberturaCuadrillasPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#475569] tabular-nums">
                  <span>Flota vehicular operativa</span>
                  <span className="font-mono font-semibold text-[#0F2942]">
                    {vehiculosDisponibles} / {vehiculos.length} ({disponibilidadFlotaPct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#15803D] transition-all"
                    style={{ width: `${disponibilidadFlotaPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Dedicated Expense Distribution Stage (8 cols) + Expense Highlights & Flota (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 min-w-0">
          <InteractiveMultiChart
            title="Distribución de Gastos"
            subtitle={
              distribucionVista === 'categoria'
                ? `Viáticos por categoría · aprobados vs. pendientes (${moneda})`
                : distribucionVista === 'proyecto'
                ? `Viáticos asignados por proyecto y centro de costo (${moneda})`
                : `Composición financiera por estado y rentas (${moneda})`
            }
            data={activeDistribucionData}
            primaryLabel={distribucionVista === 'estado' ? 'Monto total' : 'Aprobados'}
            secondaryLabel={distribucionVista === 'estado' ? undefined : 'Por revisar'}
            primaryColor="#0F2942"
            secondaryColor="#0284C7"
            formatValue={(v) => formatRD(v, moneda)}
            selectedId={selectedCategoriaId}
            onSelectItem={(id) =>
              setSelectedCategoriaId((prev) => (prev === id ? null : id))
            }
            headerRightExtra={
              <div
                className="inline-flex rounded-full border border-[#0F2942]/[0.08] bg-[#F5F5F7] p-0.5"
                role="group"
                aria-label="Dimensión de distribución de gastos"
              >
                {(
                  [
                    { id: 'categoria', label: 'Categoría' },
                    { id: 'proyecto', label: 'Proyecto' },
                    { id: 'estado', label: 'Estado' },
                  ] as const
                ).map((dim) => (
                  <button
                    key={dim.id}
                    type="button"
                    onClick={() => {
                      setDistribucionVista(dim.id);
                      setSelectedCategoriaId(null);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      distribucionVista === dim.id
                        ? 'bg-[#0F2942] text-white'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    {dim.label}
                  </button>
                ))}
              </div>
            }
            footerExtra={
              distribucionShares.items.length > 0 ? (
                <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[#475569]">
                    <span className="font-semibold text-[#0F2942]">
                      Peso proporcional del gasto
                    </span>
                    <span className="font-mono font-semibold text-[#0F2942] tabular-nums">
                      Total: {formatRD(distribucionShares.grandTotal, moneda)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {distribucionShares.items.slice(0, 6).map((item) => {
                      const isSel = selectedCategoriaId === item.id;
                      return (
                        <button
                          key={`share-${item.id}`}
                          type="button"
                          onClick={() =>
                            setSelectedCategoriaId((prev) => (prev === item.id ? null : item.id))
                          }
                          className={`sirius-quick-tile rounded-xl border px-3 py-2 text-left ${
                            isSel
                              ? 'border-[#0284C7] bg-[#F0F9FF] shadow-xs'
                              : 'border-slate-200/80 bg-[#F8FAFC] hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#0F2942] truncate">
                              {item.label}
                            </span>
                            <span className="font-mono font-bold text-[#0284C7] tabular-nums shrink-0">
                              {item.pct}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${Math.min(100, Math.max(4, item.pct))}%`,
                                backgroundColor: item.colorHex,
                              }}
                            />
                          </div>
                          <div className="mt-1 font-mono text-[10.5px] font-semibold text-[#475569] tabular-nums">
                            {formatRD(item.total, moneda)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null
            }
            deltaPositiveLabel="Aprobado mayor"
            deltaNegativeLabel="Pendiente mayor"
            chartHeightClassName="h-[260px] sm:h-[280px]"
            emptyMessage="No hay gastos registrados todavía."
          />
        </div>

        {/* Right Column: Expense Summary + Flota y Control en Campo */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F2942]">Análisis de Gastos</h3>
              <button
                type="button"
                onClick={() => onIrATab('viaticos')}
                className="group inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] hover:text-[#0F2942] whitespace-nowrap"
              >
                <span>Abrir viáticos</span>
                <span aria-hidden="true" className="sirius-icon-right">&rarr;</span>
              </button>
            </div>

            <div className="space-y-3">
              <div className="sirius-metric-card rounded-[14px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-3.5 space-y-2 hover:bg-white">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#475569]">Mayor concentración</span>
                  <span className="font-mono font-bold text-[#0284C7] tabular-nums">
                    {topCategoriaShare.pct}%
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0F2942] truncate">
                    {topCategoriaShare.topName}
                  </span>
                  <span className="font-mono text-xs font-bold text-[#0F2942] tabular-nums whitespace-nowrap">
                    {formatRD(topCategoriaShare.topMonto, moneda)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="sirius-metric-card rounded-[14px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-3 hover:bg-white">
                  <div className="text-[11px] font-medium text-[#475569]">Ticket promedio</div>
                  <div className="mt-1 font-mono text-xs font-bold text-[#0F2942] tabular-nums whitespace-nowrap">
                    {formatRD(ticketPromedioRD, moneda)}
                  </div>
                </div>
                <div className="sirius-metric-card rounded-[14px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-3 hover:bg-white">
                  <div className="text-[11px] font-medium text-[#475569]">Tasa aprobada</div>
                  <div className="mt-1 font-mono text-xs font-bold text-[#15803D] tabular-nums">
                    {pctAprobadoCartera}% del total
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#475569] tabular-nums">
                  <span>Aprobado ({pctAprobadoCartera}%)</span>
                  <span>Pendiente ({100 - pctAprobadoCartera}%)</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-sky-100 overflow-hidden flex">
                  <div
                    className="h-full bg-[#0F2942] transition-all"
                    style={{ width: `${pctAprobadoCartera}%` }}
                  />
                  <div
                    className="h-full bg-[#0284C7] transition-all"
                    style={{ width: `${Math.max(0, 100 - pctAprobadoCartera)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F2942]">Flota y Control en Campo</h3>
              <button
                type="button"
                onClick={() => onIrATab('catalogos')}
                className="sirius-quick-tile rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F5F5F7] whitespace-nowrap shrink-0"
              >
                Ver catálogos
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onIrATab('catalogos')}
                className="group sirius-card-interactive sirius-depth-primary rounded-[16px] bg-[#0F2942] p-4 text-left text-white flex flex-col justify-between min-h-[110px] hover:bg-[#091A2C]"
              >
                <div className="flex items-center justify-between text-[11px] text-[#38BDF8] font-semibold">
                  <span>Flota Vehicular</span>
                  <Truck className="sirius-icon-pop h-4 w-4 text-[#38BDF8]" />
                </div>
                <div className="mt-2">
                  <div className="font-mono text-xl font-semibold tabular-nums">
                    {vehiculosDisponibles} / {vehiculos.length}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-300">
                    {vehiculosMantenimiento.length} en mantenimiento
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onIrATab('viaticos')}
                className="group sirius-metric-card-focal rounded-[16px] bg-[#0284C7] hover:bg-[#0369A1] p-4 text-left text-white flex flex-col justify-between min-h-[110px]"
              >
                <div className="flex items-center justify-between text-[11px] text-sky-100 font-semibold">
                  <span>Control Viáticos</span>
                  <Receipt className="sirius-icon-pop h-4 w-4 text-white" />
                </div>
                <div className="mt-2">
                  <div className="font-mono text-xl font-semibold tabular-nums">
                    {viaticosPendientes.length} pend.
                  </div>
                  <div className="mt-0.5 text-[11px] text-sky-100 tabular-nums whitespace-nowrap">
                    {formatRD(totalPendientesRD, moneda)} por decidir
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Full-Width Actividad Reciente y Brigadas */}
      <div className="w-full">
        <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-base sm:text-sm font-semibold text-[#0F2942]">Actividad Reciente</h3>
              <div className="inline-flex rounded-full bg-[#F5F5F7] p-1 border border-[#0F2942]/[0.08]">
                <button
                  type="button"
                  onClick={() => setActividadTab('comprobantes')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                    actividadTab === 'comprobantes'
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  Comprobantes ({viaticos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActividadTab('brigadas')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                    actividadTab === 'brigadas'
                      ? 'bg-[#0F2942] text-white'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  Brigadas hoy ({asignacionesHoy.length})
                </button>
              </div>
            </div>

            {actividadTab === 'comprobantes' ? (
              <div className="flex flex-col min-[420px]:flex-row items-stretch min-[420px]:items-center gap-2">
                <div className="relative flex-1 sm:w-48">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={busquedaActividad}
                    onChange={(e) => setBusquedaActividad(e.target.value)}
                    placeholder="Buscar comercio..."
                    aria-label="Buscar comprobante reciente"
                    className="w-full rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] pl-8 pr-3.5 py-1.5 text-xs text-[#0F2942] min-h-[40px] focus:border-[#0284C7] focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={estadoFiltro}
                  onChange={(e) =>
                    setEstadoFiltro(e.target.value as EstadoAprobacionViatico | 'ALL')
                  }
                  aria-label="Filtrar estado de actividad"
                  className="rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3.5 py-1.5 text-xs font-medium text-[#0F2942] min-h-[40px]"
                >
                  <option value="ALL">Todos</option>
                  <option value="pendiente">Pendientes</option>
                  <option value="aprobado">Aprobados</option>
                  <option value="rechazado">Rechazados</option>
                </select>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onIrATab('agenda')}
                className="text-xs font-semibold text-[#0284C7] hover:text-[#0F2942] whitespace-nowrap self-start sm:self-auto"
              >
                Abrir agenda completa &rarr;
              </button>
            )}
          </div>

          {actividadTab === 'comprobantes' ? (
            actividadesFiltradas.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-[#F8FAFC] py-10 px-4 text-center">
                <p className="text-sm sm:text-xs font-medium text-[#475569]">
                  No hay comprobantes que coincidan con el filtro actual.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAbrirModalViatico ? onAbrirModalViatico() : onIrATab('viaticos')
                  }
                  className="mt-3 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm sm:text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap min-h-[44px]"
                >
                  Registrar primer viático
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Card List (Comprobantes) */}
                <div className="md:hidden space-y-2.5">
                  {actividadesFiltradas.map((v) => {
                    const colorEstado =
                      v.estadoAprobacion === 'aprobado'
                        ? 'text-[#15803D]'
                        : v.estadoAprobacion === 'rechazado'
                        ? 'text-[#DC2626]'
                        : 'text-[#B45309]';
                    return (
                      <div
                        key={v.id}
                        className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#0F2942] truncate">
                              {v.comercio}
                            </div>
                            <div className="text-xs text-[#475569] truncate">
                              {v.creadoPorNombre} · {v.categoria}
                            </div>
                          </div>
                          <div className="font-mono text-sm font-bold text-[#0F2942] tabular-nums shrink-0">
                            {formatRD(v.montoRD, moneda)}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[#475569]">{v.fechaIso}</span>
                            <span className={`font-semibold ${colorEstado}`}>
                              {ETIQUETA_ESTADO_VIATICO[v.estadoAprobacion]}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onIrATab('viaticos')}
                            className="font-semibold text-[#0284C7] hover:text-[#0F2942] py-1 px-2 rounded-lg"
                          >
                            Revisar &rarr;
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (Comprobantes) */}
                <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/80">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-[11px] font-semibold text-[#475569]">
                        <th className="px-4 py-3">Fecha / Cat.</th>
                        <th className="px-4 py-3">Comercio / Responsable</th>
                        <th className="px-4 py-3 text-right">Monto</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {actividadesFiltradas.map((v) => {
                        const colorEstado =
                          v.estadoAprobacion === 'aprobado'
                            ? 'text-[#15803D]'
                            : v.estadoAprobacion === 'rechazado'
                            ? 'text-[#DC2626]'
                            : 'text-[#B45309]';
                        return (
                          <tr key={v.id} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-mono font-semibold text-[#0F2942]">
                                {v.fechaIso}
                              </div>
                              <div className="text-[11px] text-[#475569]">{v.categoria}</div>
                            </td>
                            <td className="px-4 py-3 max-w-[240px]">
                              <div className="font-semibold text-[#0F2942] truncate">
                                {v.comercio}
                              </div>
                              <div className="text-[11px] text-[#475569] truncate">
                                {v.creadoPorNombre}
                                {v.ncf ? ` · NCF ${v.ncf}` : ''}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-[#0F2942] tabular-nums whitespace-nowrap">
                              {formatRD(v.montoRD, moneda)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`font-semibold ${colorEstado}`}>
                                {ETIQUETA_ESTADO_VIATICO[v.estadoAprobacion]}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onIrATab('viaticos')}
                                className="text-xs font-semibold text-[#0284C7] hover:text-[#0F2942]"
                              >
                                Revisar
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )
          ) : asignacionesHoy.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-[#F8FAFC] py-10 px-4 text-center">
              <p className="text-sm sm:text-xs font-medium text-[#475569]">
                No hay cuadrillas asignadas para hoy ({hoyIso}).
              </p>
              <button
                type="button"
                onClick={() => onIrATab('agenda')}
                className="mt-3 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm sm:text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap min-h-[44px]"
              >
                Programar cuadrilla
              </button>
            </div>
          ) : (
            <>
              {/* Mobile Card List (Brigadas hoy) */}
              <div className="md:hidden space-y-2.5">
                {asignacionesHoy.map((a) => {
                  const ruta = rutas.find((r) => r.id === a.rutaId);
                  const cuadrilla = cuadrillas.find((c) => c.id === a.cuadrillaId);
                  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0F2942] truncate">
                            {ruta?.nombre ?? 'Ruta asignada'}
                          </div>
                          {ruta?.codigoParcela && (
                            <div className="font-mono text-xs text-[#0284C7]">
                              {ruta.codigoParcela}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onIrATab('agenda')}
                          className="text-xs font-semibold text-[#0284C7] shrink-0 py-1 px-2"
                        >
                          Ver agenda &rarr;
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/60 text-xs text-[#475569]">
                        <span className="font-semibold text-[#0F2942]">
                          {cuadrilla?.nombre ?? 'Cuadrilla'}
                        </span>
                        <span className="font-mono">
                          {a.fechaInicio} → {a.fechaFin}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (Brigadas hoy) */}
              <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-200/80">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-[11px] font-semibold text-[#475569]">
                      <th className="px-4 py-3">Ruta / Parcela</th>
                      <th className="px-4 py-3">Cuadrilla</th>
                      <th className="px-4 py-3">Vigencia</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {asignacionesHoy.map((a) => {
                      const ruta = rutas.find((r) => r.id === a.rutaId);
                      const cuadrilla = cuadrillas.find((c) => c.id === a.cuadrillaId);
                      return (
                        <tr key={a.id} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#0F2942]">
                              {ruta?.nombre ?? 'Ruta asignada'}
                            </div>
                            {ruta?.codigoParcela && (
                              <div className="font-mono text-[11px] text-[#0284C7]">
                                {ruta.codigoParcela}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-medium text-[#0F2942]">
                            {cuadrilla?.nombre ?? 'Cuadrilla'}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-[#475569] whitespace-nowrap">
                            {a.fechaInicio} → {a.fechaFin}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onIrATab('agenda')}
                              className="text-xs font-semibold text-[#0284C7] hover:text-[#0F2942]"
                            >
                              Ver agenda
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
