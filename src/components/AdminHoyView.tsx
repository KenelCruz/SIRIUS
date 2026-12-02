import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Camera,
  CheckCircle2,
  Compass,
  Receipt,
  Search,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  obtenerFechaHoyAST,
  obtenerRentasVencidasSinDevolucion,
  obtenerResumenOnboarding,
  puedeVerConfiguracion,
} from '../domain';
import type {
  Asignacion,
  CategoriaViatico,
  Cuadrilla,
  Empresa,
  EstadoAprobacionViatico,
  EstadoOnboardingEmpresa,
  OnboardingPasoId,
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
  rentas?: Renta[];
  onboarding: EstadoOnboardingEmpresa | null;
  isDemo: boolean;
  isLoading?: boolean;
  usuarioNombre?: string;
  onIrAPasoOnboarding: (pasoId: OnboardingPasoId) => void;
  onAbrirOnboarding: () => void;
  onCerrarTarjetaOnboarding: () => Promise<void>;
  onAbrirModalViatico?: () => void;
  onIrATab: (
    tab: 'proyectos' | 'presupuestos' | 'agenda' | 'viaticos' | 'catalogos' | 'configuracion'
  ) => void;
}

interface HoyCategoriaTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: {
      categoria: string;
      aprobado: number;
      pendiente: number;
      comprobantes: number;
    };
  }>;
  moneda: string;
}

const HoyCategoriaTooltip: React.FC<HoyCategoriaTooltipProps> = ({
  active,
  payload,
  moneda,
}) => {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-lg text-xs min-w-[190px]">
      <div className="font-semibold text-[#0F2942]">{item.categoria}</div>
      <div className="text-[11px] text-[#475569]">{item.comprobantes} comprobante(s)</div>
      <div className="mt-2 space-y-1 border-t border-slate-100 pt-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-500">Aprobados:</span>
          <span className="font-mono font-bold text-[#0F2942] tabular-nums">
            {formatRD(item.aprobado, moneda)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-500">Por revisar:</span>
          <span className="font-mono font-bold text-[#0284C7] tabular-nums">
            {formatRD(item.pendiente, moneda)}
          </span>
        </div>
      </div>
    </div>
  );
};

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
  rentas = [],
  onboarding,
  isDemo,
  isLoading = false,
  usuarioNombre,
  onIrAPasoOnboarding,
  onAbrirOnboarding,
  onCerrarTarjetaOnboarding,
  onAbrirModalViatico,
  onIrATab,
}) => {
  const [actividadTab, setActividadTab] = useState<'comprobantes' | 'brigadas'>('comprobantes');
  const [busquedaActividad, setBusquedaActividad] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoAprobacionViatico | 'ALL'>('ALL');

  const hoyIso = obtenerFechaHoyAST();
  const moneda = empresa.moneda || 'RD$';
  const canViewConfig = puedeVerConfiguracion(rol);

  const chartCategorias = useMemo(() => {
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
        codigo: c.label,
        categoria: c.key,
        aprobado: vals.aprobado,
        pendiente: vals.pendiente,
        comprobantes: vals.comprobantes,
      };
    }).filter((item) => item.aprobado > 0 || item.pendiente > 0);
  }, [viaticos]);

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

  const primerNombre = usuarioNombre ? usuarioNombre.split(' ')[0] : '';
  const saludoTitulo = primerNombre
    ? `Resumen operativo, ${primerNombre}`
    : `Inicio · ${empresa.nombre}`;

  return (
    <div className="space-y-6">
      {/* Greeting Header — Operación diaria independiente de Proyectos */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F2942] text-balance leading-tight">
            {saludoTitulo}
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] mt-1">
            Supervisa cuadrillas activas, flujo de viáticos y disponibilidad de flota en{' '}
            <span className="font-semibold text-[#0F2942]">{empresa.nombre}</span> ·{' '}
            <span className="font-mono">{hoyIso}</span> (AST)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onIrATab('agenda')}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F2942] whitespace-nowrap shrink-0 transition-colors"
          >
            Agenda de hoy
          </button>
          <button
            type="button"
            onClick={() => onIrATab('viaticos')}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F2942] whitespace-nowrap shrink-0 transition-colors"
          >
            Libro de viáticos
          </button>
          {canViewConfig && (
            <button
              type="button"
              onClick={() => onIrATab('configuracion')}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#475569] hover:text-[#0F2942] whitespace-nowrap shrink-0 transition-colors"
            >
              Configuración
            </button>
          )}
        </div>
      </div>

      {/* Tarjeta opcional de Onboarding (solo Administrador) */}
      {resumenOnboarding && resumenOnboarding.debeMostrarTarjetaHoy && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F2942]">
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
                className="sirius-depth-primary min-h-[42px] px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors"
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
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left text-xs transition-colors min-h-[44px] ${
                    isPending
                      ? 'bg-[#F8FAFC] hover:bg-slate-100 border-slate-200 text-[#0F2942]'
                      : isManual
                      ? 'bg-amber-50/70 hover:bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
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
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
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

      {/* Top 3-Column Bento Row (Jornada Diaria + 2x2 Métricas Operativas + Viáticos por Categoría) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Col 1: Operación en Campo Hoy + Acciones rápidas + Cartera de gastos/rentas */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-5">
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
              <div className="font-mono text-3xl font-bold tracking-tight text-[#0F2942] tabular-nums">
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
                className="group sirius-depth-primary inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2.5 text-sm sm:text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors min-h-[44px] whitespace-nowrap"
              >
                <Camera className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 transition-transform duration-150 group-hover:scale-110" />
                Registrar viático
              </button>
              <button
                type="button"
                onClick={() => onIrATab('agenda')}
                className="group inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm sm:text-xs font-semibold text-[#0F2942] hover:bg-slate-100 transition-colors min-h-[44px] whitespace-nowrap"
              >
                <CalendarDays className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#0284C7] shrink-0 transition-transform duration-150 group-hover:scale-110" />
                Programar agenda
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#475569]">
              <span className="font-semibold text-[#0F2942]">Cartera operativa</span>
              <span>{viaticos.length} comprobantes</span>
            </div>
            <div className="grid grid-cols-1 min-[390px]:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onIrATab('viaticos')}
                className="sirius-card-interactive rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 sm:p-2.5 text-left hover:border-[#0284C7] transition-colors min-h-[44px]"
              >
                <div className="text-xs sm:text-[11px] font-medium text-[#475569]">Aprobados</div>
                <div className="mt-1 font-mono text-sm sm:text-xs font-bold text-[#0F2942] tabular-nums truncate">
                  {formatRD(totalAprobadosRD, moneda)}
                </div>
                <div className="mt-0.5 text-xs sm:text-[10px] font-semibold text-[#15803D]">Empresa</div>
              </button>
              <button
                type="button"
                onClick={() => onIrATab('viaticos')}
                className="sirius-card-interactive rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 sm:p-2.5 text-left hover:border-[#0284C7] transition-colors min-h-[44px]"
              >
                <div className="text-xs sm:text-[11px] font-medium text-[#475569]">Por revisar</div>
                <div className="mt-1 font-mono text-sm sm:text-xs font-bold text-[#0F2942] tabular-nums truncate">
                  {formatRD(totalPendientesRD, moneda)}
                </div>
                <div className="mt-0.5 text-xs sm:text-[10px] font-semibold text-[#B45309]">
                  {viaticosPendientes.length} pend.
                </div>
              </button>
              <button
                type="button"
                onClick={() => onIrATab('catalogos')}
                className="sirius-card-interactive rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 sm:p-2.5 text-left hover:border-[#0284C7] transition-colors min-h-[44px]"
              >
                <div className="text-xs sm:text-[11px] font-medium text-[#475569]">Rentas</div>
                <div className="mt-1 font-mono text-sm sm:text-xs font-bold text-[#0F2942] tabular-nums truncate">
                  {formatRD(totalRentasActivasRD, moneda)}
                </div>
                <div className="mt-0.5 text-xs sm:text-[10px] font-semibold text-[#0284C7]">
                  {rentasActivas.length} act.
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Col 2: 2x2 Operational Bento Metric Grid */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
          {/* Focal Brand Tile */}
          <button
            type="button"
            onClick={() => onIrATab('viaticos')}
            className="group sirius-card-interactive sirius-depth-primary rounded-xl bg-gradient-to-br from-[#0F2942] to-[#0284C7] p-4 text-left text-white flex flex-col justify-between min-h-[126px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white/90">Viáticos Activos</span>
              <ArrowUpRight className="h-4 w-4 text-white/80 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <div>
              <div className="font-mono text-lg sm:text-xl font-bold tabular-nums tracking-tight">
                {formatRD(totalViaticosControlRD, moneda)}
              </div>
              <div className="mt-1 text-[11px] text-white/80">
                {viaticos.length} comprobante(s)
              </div>
            </div>
          </button>

          {/* Servicios en Terreno */}
          <button
            type="button"
            onClick={() => onIrATab('agenda')}
            className="sirius-card-interactive rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-4 text-left flex flex-col justify-between hover:border-[#0284C7] transition-colors min-h-[126px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#475569]">Servicios Hoy</span>
              <Compass className="h-4 w-4 text-[#0284C7] shrink-0" />
            </div>
            <div>
              <div className="font-mono text-lg sm:text-xl font-bold text-[#0F2942] tabular-nums tracking-tight">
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
            className="sirius-card-interactive rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-4 text-left flex flex-col justify-between hover:border-[#0284C7] transition-colors min-h-[126px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#475569]">Cuadrillas Hoy</span>
              <Users className="h-4 w-4 text-[#0F2942] shrink-0" />
            </div>
            <div>
              <div className="font-mono text-lg sm:text-xl font-bold text-[#0F2942] tabular-nums tracking-tight">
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
            className="sirius-card-interactive rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-4 text-left flex flex-col justify-between hover:border-[#0284C7] transition-colors min-h-[126px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#475569]">Flota Disponible</span>
              <Truck className="h-4 w-4 text-[#15803D] shrink-0" />
            </div>
            <div>
              <div className="font-mono text-lg sm:text-xl font-bold text-[#0F2942] tabular-nums tracking-tight">
                {vehiculosDisponibles} / {vehiculos.length}
              </div>
              <div className="mt-1 text-[11px] text-[#475569] tabular-nums">
                {vehiculosMantenimiento.length} en taller
              </div>
            </div>
          </button>
        </div>

        {/* Col 3: Distribución de Viáticos por Categoría */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F2942]">Viáticos por Categoría</h3>
              <p className="text-[11px] text-[#475569]">
                Aprobados vs. pendientes ({moneda})
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#475569] shrink-0">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-[#0F2942]" />
                Aprob.
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-[#0284C7]" />
                Pend.
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-[210px] rounded-xl border border-slate-100 bg-[#F8FAFC] p-2.5">
            {chartCategorias.length === 0 ? (
              <div className="h-full min-h-[190px] flex flex-col items-center justify-center text-center px-4 text-xs text-[#475569]">
                <p>No hay viáticos registrados todavía.</p>
                <button
                  type="button"
                  onClick={() =>
                    onAbrirModalViatico ? onAbrirModalViatico() : onIrATab('viaticos')
                  }
                  className="mt-2 font-semibold text-[#0284C7] hover:text-[#0F2942]"
                >
                  Registrar primer viático &rarr;
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={chartCategorias}
                  margin={{ top: 8, right: 6, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="codigo"
                    tick={{ fontSize: 10, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                    }
                  />
                  <Tooltip
                    content={<HoyCategoriaTooltip moneda={moneda} />}
                    cursor={{ fill: 'rgba(2, 132, 199, 0.06)' }}
                  />
                  <Bar
                    dataKey="aprobado"
                    name="Aprobados"
                    fill="#0F2942"
                    radius={[5, 5, 0, 0]}
                    barSize={14}
                  />
                  <Bar
                    dataKey="pendiente"
                    name="Por revisar"
                    fill="#0284C7"
                    radius={[5, 5, 0, 0]}
                    barSize={14}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Asymmetric Bento Row (4 cols Cobertura & Flota + 8 cols Actividad Reciente) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Cobertura Operativa Hoy + Flota & Control de Viáticos */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F2942]">Cobertura Operativa Hoy</h3>
              <span className="font-mono text-xs font-bold text-[#0284C7] tabular-nums">
                {coberturaCuadrillasPct}% brigadas
              </span>
            </div>

            <div className="space-y-3">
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

          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F2942]">Flota y Control en Campo</h3>
              <button
                type="button"
                onClick={() => onIrATab('catalogos')}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 whitespace-nowrap shrink-0 transition-colors"
              >
                Ver catálogos
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onIrATab('catalogos')}
                className="sirius-card-interactive sirius-depth-primary rounded-xl bg-[#0F2942] p-4 text-left text-white flex flex-col justify-between min-h-[118px] hover:bg-[#163a5c] transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-[#93CCFF] font-semibold">
                  <span>Flota Vehicular</span>
                  <Truck className="h-4 w-4 text-[#93CCFF]" />
                </div>
                <div className="mt-3">
                  <div className="font-mono text-xl font-bold tabular-nums">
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
                className="sirius-card-interactive sirius-depth-primary rounded-xl bg-gradient-to-br from-[#0284C7] to-[#0369A1] p-4 text-left text-white flex flex-col justify-between min-h-[118px]"
              >
                <div className="flex items-center justify-between text-[11px] text-sky-100 font-semibold">
                  <span>Control Viáticos</span>
                  <Receipt className="h-4 w-4 text-white" />
                </div>
                <div className="mt-3">
                  <div className="font-mono text-xl font-bold tabular-nums">
                    {viaticosPendientes.length} pend.
                  </div>
                  <div className="mt-0.5 text-[11px] text-sky-100 tabular-nums">
                    {formatRD(totalPendientesRD, moneda)} por decidir
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Actividad Reciente y Brigadas */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-base sm:text-sm font-bold text-[#0F2942]">Actividad Reciente</h3>
              <div className="inline-flex rounded-xl bg-[#F1F5F9] p-1 border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setActividadTab('comprobantes')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[36px] ${
                    actividadTab === 'comprobantes'
                      ? 'bg-white text-[#0F2942] shadow-sm'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  Comprobantes ({viaticos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActividadTab('brigadas')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[36px] ${
                    actividadTab === 'brigadas'
                      ? 'bg-white text-[#0F2942] shadow-sm'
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
                    className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-1.5 text-xs text-[#0F2942] min-h-[40px] focus:border-[#0284C7] focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={estadoFiltro}
                  onChange={(e) =>
                    setEstadoFiltro(e.target.value as EstadoAprobacionViatico | 'ALL')
                  }
                  aria-label="Filtrar estado de actividad"
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#0F2942] min-h-[40px]"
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
