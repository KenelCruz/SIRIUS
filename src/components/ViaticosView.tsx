import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Camera,
  CheckCircle2,
  Compass,
  FileSpreadsheet,
  FileText,
  Filter,
  MapPin,
  PenTool,
  Plus,
  RotateCcw,
  Split,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { InteractiveMultiChart } from './InteractiveMultiChart';
import {
  CATEGORIAS_VIATICO,
  calcularReporteViaticosPorMision,
  calcularReporteViaticosPorProyecto,
  completarRepartoConSinAsignar,
  etiquetaRolFirmanteViatico,
  extraerMesesDisponiblesViaticos,
  filtrarViaticosConCriterios,
  formatearMesIso,
  formatearRangoFechasEtiqueta,
  generarCsvReporteMisiones,
  generarCsvViaticosContable,
  puedeAprobarViatico,
  resolverEtiquetaCargo,
  tieneCoordinadorODelegadoParaAdmin,
  validarAutorizacionDecisorViatico,
  validarFirmaDigitalViatico,
  validarRangoFechasViaticos,
  validarRepartoViatico,
} from '../domain';
import type {
  CargoConfig,
  CategoriaViatico,
  ConfiguracionEmpresa,
  DecisionExcedenteViatico,
  EstadoAprobacionViatico,
  FirmaDigitalViatico,
  MembresiaEmpresa,
  Mision,
  Proyecto,
  Renta,
  RepartoProyecto,
  RolEmpresa,
  Viatico,
} from '../types/domain';
import { formatRD } from '../utils/geodesy';
import { FirmaDigitalPad } from './FirmaDigitalPad';
import { MediaThumb } from './MediaThumb';
import { ViaticosViewSkeleton } from './Skeletons';
import { ViaticosPdfModal } from './ViaticosPdfModal';
import { ViaticosDistribucionChart } from './ViaticosDistribucionChart';
import type { PlantillaPdfViaticos } from '../utils/viaticosPdf';

interface ViaticosViewProps {
  rol: RolEmpresa;
  usuarioActualId: string;
  usuarioActualNombre?: string;
  membresias: MembresiaEmpresa[];
  viaticos: Viatico[];
  proyectos: Array<Pick<Proyecto, 'id' | 'nombre' | 'codigoContrato' | 'presupuestoViaticosRD'>>;
  misiones?: Mision[];
  rentas?: Renta[];
  cargos?: CargoConfig[];
  configuracion?: ConfiguracionEmpresa;
  empresaNombre: string;
  empresaRnc?: string;
  moneda?: string;
  isLoading?: boolean;
  onAbrirModalNuevo: () => void;
  onDecidirViatico: (params: {
    viaticoId: string;
    nuevoEstado: EstadoAprobacionViatico;
    motivoRechazo?: string;
    motivoDecision?: string;
    decisionExcedente?: DecisionExcedenteViatico;
    firmaAprobacion?: FirmaDigitalViatico;
  }) => Promise<void>;
  onActualizarReparto: (viaticoId: string, repartos: RepartoProyecto[]) => Promise<void>;
  onEliminarViatico: (viaticoId: string) => Promise<void>;
}

export const ViaticosView: React.FC<ViaticosViewProps> = ({
  rol,
  usuarioActualId,
  usuarioActualNombre,
  membresias,
  viaticos,
  proyectos,
  misiones = [],
  rentas = [],
  cargos = [],
  configuracion,
  empresaNombre,
  empresaRnc,
  moneda = 'RD$',
  isLoading = false,
  onAbrirModalNuevo,
  onDecidirViatico,
  onActualizarReparto,
  onEliminarViatico,
}) => {
  const canDecide = puedeAprobarViatico(rol);
  const delegacionInfo = useMemo(() => {
    if (rol !== 'admin' || !usuarioActualId.trim()) return null;
    const empresaIdRef =
      membresias.find((m) => m.usuarioId === usuarioActualId && m.activo)?.empresaId ||
      membresias[0]?.empresaId ||
      '';
    return tieneCoordinadorODelegadoParaAdmin({
      empresaId: empresaIdRef,
      adminUsuarioId: usuarioActualId,
      membresias,
    });
  }, [rol, usuarioActualId, membresias]);
  const [vistaSeccion, setVistaSeccion] = useState<'libro' | 'proyectos' | 'misiones'>('libro');
  const [selectedProyectoChartId, setSelectedProyectoChartId] = useState<string | null>(null);
  const [modoPeriodo, setModoPeriodo] = useState<'ALL' | 'MES' | 'CUSTOM'>('ALL');
  const [filtroMes, setFiltroMes] = useState<string>('ALL');
  const [fechaDesde, setFechaDesde] = useState<string>('');
  const [fechaHasta, setFechaHasta] = useState<string>('');
  const [filtroCat, setFiltroCat] = useState<CategoriaViatico | 'ALL'>('ALL');
  const [filtroEstado, setFiltroEstado] = useState<EstadoAprobacionViatico | 'ALL'>('ALL');
  const [exportFeedback, setExportFeedback] = useState<{
    tipo: 'ok' | 'error';
    mensaje: string;
  } | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfPlantillaInicial, setPdfPlantillaInicial] =
    useState<PlantillaPdfViaticos>('ejecutiva_corporativa');
  const [pdfProyectoIdInicial, setPdfProyectoIdInicial] = useState<string>('ALL');

  // Modal aprobación con motivo opcional (obligatorio si excede tope) y firma digital
  const [aprobacionTarget, setAprobacionTarget] = useState<Viatico | null>(null);
  const [motivoAprobacion, setMotivoAprobacion] = useState('');
  const [decisionExcedente, setDecisionExcedente] =
    useState<DecisionExcedenteViatico>('aprobado_empresa');
  const [firmaAprobacion, setFirmaAprobacion] = useState<FirmaDigitalViatico | null>(null);
  const [firmaPreviewTarget, setFirmaPreviewTarget] = useState<Viatico | null>(null);

  // Modal rechazo (motivo obligatorio)
  const [rechazoTarget, setRechazoTarget] = useState<Viatico | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Modal reparto exacto
  const [repartoTarget, setRepartoTarget] = useState<Viatico | null>(null);
  const [repartoEdicion, setRepartoEdicion] = useState<RepartoProyecto[]>([]);

  useEffect(() => {
    if (!aprobacionTarget && !rechazoTarget && !repartoTarget && !firmaPreviewTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAprobacionTarget(null);
        setRechazoTarget(null);
        setRepartoTarget(null);
        setFirmaPreviewTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aprobacionTarget, rechazoTarget, repartoTarget, firmaPreviewTarget]);

  const mesesDisponibles = useMemo(
    () => extraerMesesDisponiblesViaticos(viaticos),
    [viaticos]
  );

  const hoyAstIso = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santo_Domingo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, []);

  const mesIsoEfectivo = modoPeriodo === 'MES' ? filtroMes : 'ALL';
  const fechaDesdeEfectiva = modoPeriodo === 'CUSTOM' ? fechaDesde : undefined;
  const fechaHastaEfectiva = modoPeriodo === 'CUSTOM' ? fechaHasta : undefined;

  const validacionRango = useMemo(
    () =>
      modoPeriodo === 'CUSTOM'
        ? validarRangoFechasViaticos(fechaDesde, fechaHasta)
        : { valido: true },
    [modoPeriodo, fechaDesde, fechaHasta]
  );

  const viaticosPorFecha = useMemo(
    () =>
      filtrarViaticosConCriterios(viaticos, {
        mesIso: mesIsoEfectivo,
        fechaDesde: fechaDesdeEfectiva,
        fechaHasta: fechaHastaEfectiva,
      }),
    [viaticos, mesIsoEfectivo, fechaDesdeEfectiva, fechaHastaEfectiva]
  );

  const conteosPorEstado = useMemo(() => {
    const base = viaticosPorFecha.filter(
      (v) => filtroCat === 'ALL' || v.categoria === filtroCat
    );
    return {
      ALL: base.length,
      pendiente: base.filter((v) => v.estadoAprobacion === 'pendiente').length,
      aprobado: base.filter((v) => v.estadoAprobacion === 'aprobado').length,
      rechazado: base.filter((v) => v.estadoAprobacion === 'rechazado').length,
    };
  }, [viaticosPorFecha, filtroCat]);

  const conteosPorCategoria = useMemo(() => {
    const base = viaticosPorFecha.filter(
      (v) => filtroEstado === 'ALL' || v.estadoAprobacion === filtroEstado
    );
    const mapa: Record<string, number> = { ALL: base.length };
    for (const c of CATEGORIAS_VIATICO) {
      mapa[c] = 0;
    }
    for (const v of base) {
      mapa[v.categoria] = (mapa[v.categoria] ?? 0) + 1;
    }
    return mapa;
  }, [viaticosPorFecha, filtroEstado]);

  const viaticosFiltrados = useMemo(
    () =>
      filtrarViaticosConCriterios(viaticos, {
        mesIso: mesIsoEfectivo,
        fechaDesde: fechaDesdeEfectiva,
        fechaHasta: fechaHastaEfectiva,
        categoria: filtroCat,
        estado: filtroEstado,
      }),
    [viaticos, mesIsoEfectivo, fechaDesdeEfectiva, fechaHastaEfectiva, filtroCat, filtroEstado]
  );

  const hayFiltrosActivos =
    modoPeriodo !== 'ALL' || filtroCat !== 'ALL' || filtroEstado !== 'ALL';

  const etiquetaPeriodoActivo = useMemo(() => {
    if (modoPeriodo === 'CUSTOM') {
      return fechaDesde || fechaHasta
        ? formatearRangoFechasEtiqueta(fechaDesde, fechaHasta)
        : 'Rango personalizado (sin fechas)';
    }
    if (modoPeriodo === 'MES') {
      return formatearMesIso(filtroMes);
    }
    return 'Todos los meses';
  }, [modoPeriodo, filtroMes, fechaDesde, fechaHasta]);

  const aplicarRangoRapido = (preset: 'ultimos_7' | 'ultimos_30' | 'este_mes' | 'mes_anterior') => {
    const [anioStr, mesStr, diaStr] = hoyAstIso.split('-');
    const baseDate = new Date(Date.UTC(Number(anioStr), Number(mesStr) - 1, Number(diaStr)));
    const toIso = (d: Date) => d.toISOString().slice(0, 10);

    let desde = hoyAstIso;
    let hasta = hoyAstIso;

    if (preset === 'ultimos_7') {
      const inicio = new Date(baseDate);
      inicio.setUTCDate(inicio.getUTCDate() - 6);
      desde = toIso(inicio);
    } else if (preset === 'ultimos_30') {
      const inicio = new Date(baseDate);
      inicio.setUTCDate(inicio.getUTCDate() - 29);
      desde = toIso(inicio);
    } else if (preset === 'este_mes') {
      desde = `${anioStr}-${mesStr}-01`;
    } else if (preset === 'mes_anterior') {
      const primerDiaMesActual = new Date(Date.UTC(Number(anioStr), Number(mesStr) - 1, 1));
      const ultimoDiaMesAnt = new Date(primerDiaMesActual);
      ultimoDiaMesAnt.setUTCDate(0);
      const primerDiaMesAnt = new Date(
        Date.UTC(ultimoDiaMesAnt.getUTCFullYear(), ultimoDiaMesAnt.getUTCMonth(), 1)
      );
      desde = toIso(primerDiaMesAnt);
      hasta = toIso(ultimoDiaMesAnt);
    }

    setModoPeriodo('CUSTOM');
    setFechaDesde(desde);
    setFechaHasta(hasta);
    setExportFeedback(null);
  };

  const limpiarTodosLosFiltros = () => {
    setModoPeriodo('ALL');
    setFiltroMes('ALL');
    setFechaDesde('');
    setFechaHasta('');
    setFiltroCat('ALL');
    setFiltroEstado('ALL');
    setExportFeedback(null);
  };

  const subtotalFiltrado = useMemo(() => {
    let totalRD = 0;
    let itbisRD = 0;
    for (const v of viaticosFiltrados) {
      totalRD += v.montoRD;
      itbisRD += v.itbisRD;
    }
    return {
      cantidad: viaticosFiltrados.length,
      totalRD: Number(totalRD.toFixed(2)),
      itbisRD: Number(itbisRD.toFixed(2)),
    };
  }, [viaticosFiltrados]);

  const resumen = useMemo(() => {
    let aprobado = 0;
    let pendiente = 0;
    let rechazado = 0;
    let sinAsignar = 0;
    for (const v of viaticosFiltrados) {
      if (v.estadoAprobacion === 'aprobado') {
        aprobado += v.montoAprobadoEmpresaRD ?? v.montoRD;
      } else if (v.estadoAprobacion === 'rechazado') {
        rechazado += v.montoRD;
      } else {
        pendiente += v.montoRD;
      }

      if (v.estadoAprobacion !== 'rechazado') {
        for (const r of v.repartos) {
          if (r.proyectoId === 'sin_asignar') sinAsignar += r.montoRD;
        }
      }
    }
    return { aprobado, pendiente, rechazado, sinAsignar };
  }, [viaticosFiltrados]);

  const reportePorProyecto = useMemo(
    () => calcularReporteViaticosPorProyecto(proyectos, viaticosFiltrados),
    [proyectos, viaticosFiltrados]
  );

  const reportePorMision = useMemo(
    () =>
      calcularReporteViaticosPorMision({
        misiones,
        viaticos: viaticosFiltrados,
        rentas,
        cargos,
        config: configuracion,
      }),
    [misiones, viaticosFiltrados, rentas, cargos, configuracion]
  );

  const proyectoNombre = (proyectoId: string) => {
    if (proyectoId === 'sin_asignar') return 'Sin asignar';
    const p = proyectos.find((x) => x.id === proyectoId);
    return p ? p.codigoContrato : proyectoId;
  };

  const escapeCsv = (val: string) => {
    const seguro = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
    return `"${seguro.replace(/"/g, '""')}"`;
  };

  // F12/F13: Exportación CSV contable con desglose fiscal (ITBIS/NCF/aprobado) y reparto exacto por proyecto
  const handleExportCsv = () => {
    setExportFeedback(null);
    if (viaticosFiltrados.length === 0) {
      setExportFeedback({
        tipo: 'error',
        mensaje: 'No hay comprobantes en los filtros seleccionados para exportar a CSV.',
      });
      return;
    }

    const { csv, cantidadComprobantes, cantidadLineas } = generarCsvViaticosContable({
      viaticos: viaticosFiltrados,
      proyectos,
      misiones,
      cargos,
    });

    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slugMes =
      modoPeriodo === 'CUSTOM' && (fechaDesde || fechaHasta)
        ? `${fechaDesde || 'inicio'}_a_${fechaHasta || 'hoy'}`
        : mesIsoEfectivo !== 'ALL'
          ? mesIsoEfectivo
          : hoyAstIso;
    a.download = `viaticos_contable_sirius_${slugMes}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    setExportFeedback({
      tipo: 'ok',
      mensaje: `CSV contable exportado: ${cantidadComprobantes} comprobante(s) · ${cantidadLineas} línea(s) de imputación.`,
    });
  };

  const abrirModalPdf = (options?: {
    plantilla?: PlantillaPdfViaticos;
    proyectoId?: string;
  }) => {
    setExportFeedback(null);
    if (viaticos.length === 0) {
      setExportFeedback({
        tipo: 'error',
        mensaje: 'No hay viáticos registrados para generar el resumen PDF.',
      });
      return;
    }
    setPdfPlantillaInicial(options?.plantilla ?? 'ejecutiva_corporativa');
    setPdfProyectoIdInicial(options?.proyectoId ?? 'ALL');
    setPdfModalOpen(true);
  };

  const handleExportPdfMensual = () => {
    abrirModalPdf({
      plantilla: vistaSeccion === 'proyectos' ? 'resumen_por_proyecto' : 'ejecutiva_corporativa',
      proyectoId: vistaSeccion === 'proyectos' && selectedProyectoChartId ? selectedProyectoChartId : 'ALL',
    });
  };

  const handleExportReporteProyectosCsv = () => {
    const header =
      'Codigo_Contrato,Proyecto,Presupuesto_RD,Aprobado_RD,Pendiente_RD,Ejecutado_Total_RD,Saldo_RD,Estado_Presupuesto\n';
    const rows = reportePorProyecto.filas.map((f) =>
      [
        escapeCsv(f.codigoContrato),
        escapeCsv(f.nombre),
        f.presupuestoRD.toFixed(2),
        f.aprobadoRD.toFixed(2),
        f.pendienteRD.toFixed(2),
        f.ejecutadoRD.toFixed(2),
        f.saldoRD.toFixed(2),
        f.excedido ? 'EXCEDIDO' : 'EN_PRESUPUESTO',
      ].join(',')
    );
    if (reportePorProyecto.sinAsignar.ejecutadoRD > 0) {
      rows.push(
        [
          'SIN_ASIGNAR',
          'Gastos sin asignar a proyecto',
          '0.00',
          reportePorProyecto.sinAsignar.aprobadoRD.toFixed(2),
          reportePorProyecto.sinAsignar.pendienteRD.toFixed(2),
          reportePorProyecto.sinAsignar.ejecutadoRD.toFixed(2),
          (-reportePorProyecto.sinAsignar.ejecutadoRD).toFixed(2),
          'SIN_ASIGNAR',
        ].join(',')
      );
    }
    const blob = new Blob(['\uFEFF' + header + rows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_viaticos_proyectos_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportReporteMisionesCsv = () => {
    const csv = generarCsvReporteMisiones(reportePorMision);
    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte_viaticos_misiones_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmAprobacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aprobacionTarget) return;
    setModalError(null);
    const tieneExcedente = (aprobacionTarget.excedenteRD ?? 0) > 0;
    if (tieneExcedente && motivoAprobacion.trim().length < 4) {
      setModalError(
        'Debes indicar el motivo de la decisión sobre el excedente (mínimo 4 caracteres).'
      );
      return;
    }
    const checkFirma = validarFirmaDigitalViatico(firmaAprobacion);
    if (!checkFirma.valido) {
      setModalError(checkFirma.error || 'Debes capturar la firma digital para aprobar.');
      return;
    }
    try {
      await onDecidirViatico({
        viaticoId: aprobacionTarget.id,
        nuevoEstado: 'aprobado',
        motivoDecision: motivoAprobacion.trim() || undefined,
        decisionExcedente: tieneExcedente ? decisionExcedente : undefined,
        firmaAprobacion: firmaAprobacion ?? undefined,
      });
      setAprobacionTarget(null);
      setMotivoAprobacion('');
      setDecisionExcedente('aprobado_empresa');
      setFirmaAprobacion(null);
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'No se pudo aprobar el viático.');
    }
  };

  const handleConfirmRechazo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rechazoTarget) return;
    setModalError(null);
    try {
      await onDecidirViatico({
        viaticoId: rechazoTarget.id,
        nuevoEstado: 'rechazado',
        motivoRechazo,
      });
      setRechazoTarget(null);
      setMotivoRechazo('');
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'No se pudo rechazar el viático.');
    }
  };

  const montoObjetivoReparto = repartoTarget
    ? repartoTarget.montoAprobadoEmpresaRD ?? repartoTarget.montoRD
    : 0;

  const handleConfirmReparto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repartoTarget) return;
    setModalError(null);
    const check = validarRepartoViatico(montoObjetivoReparto, repartoEdicion);
    if (!check.valido) {
      setModalError(check.error || 'La suma del reparto debe igualar el gasto aprobado.');
      return;
    }
    try {
      await onActualizarReparto(repartoTarget.id, repartoEdicion);
      setRepartoTarget(null);
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'No se pudo guardar el reparto.');
    }
  };

  const estadoStyle = (estado: EstadoAprobacionViatico) => {
    if (estado === 'aprobado') return 'border-[#86EFAC] bg-[#F0FDF4] text-[#15803D]';
    if (estado === 'rechazado') return 'border-[#FCA5A5] bg-[#FEE2E2] text-[#93000A]';
    return 'border-amber-300 bg-amber-50 text-[#B45309]';
  };

  const sumaRepartoActual = repartoEdicion.reduce((acc, item) => acc + (Number(item.montoRD) || 0), 0);

  if (isLoading && viaticos.length === 0) {
    return <ViaticosViewSkeleton />;
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F2942]">
            Viáticos y Rendición
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Comprobantes fiscales, reparto exacto por proyecto, topes por misión y reportes contables.
          </p>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="sirius-card-enter sirius-metric-card-focal rounded-2xl bg-gradient-to-br from-[#0F2942] to-[#0284C7] p-5 text-white">
          <div className="text-xs font-medium text-sky-100">Aprobados</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {formatRD(resumen.aprobado)}
          </div>
        </div>
        <div
          style={{ animationDelay: '35ms' }}
          className="sirius-card-enter sirius-metric-card rounded-2xl border border-slate-200/90 bg-white p-5"
        >
          <div className="text-xs font-medium text-[#475569]">Pendientes</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#B45309] tabular-nums">
            {formatRD(resumen.pendiente)}
          </div>
        </div>
        <div
          style={{ animationDelay: '70ms' }}
          className="sirius-card-enter sirius-metric-card rounded-2xl border border-slate-200/90 bg-white p-5"
        >
          <div className="text-xs font-medium text-[#475569]">Sin Asignar a Proyecto</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#0284C7] tabular-nums">
            {formatRD(resumen.sinAsignar)}
          </div>
        </div>
        <div
          style={{ animationDelay: '105ms' }}
          className="sirius-card-enter sirius-metric-card rounded-2xl border border-slate-200/90 bg-white p-5"
        >
          <div className="text-xs font-medium text-[#475569]">Rechazados</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#DC2626] tabular-nums">
            {formatRD(resumen.rechazado)}
          </div>
        </div>
      </div>

      {delegacionInfo && !delegacionInfo.tieneCoordinadorActivo && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold">Sin coordinador activo para aprobar tus propios viáticos</div>
            <p className="text-amber-900">
              Puedes seguir registrando viáticos normalmente, pero nadie puede aprobar, rechazar ni repartir sus propios registros. Activa un coordinador en Configuración para delegar su aprobación.
            </p>
          </div>
        </div>
      )}

      {delegacionInfo && delegacionInfo.tieneCoordinadorActivo && !delegacionInfo.delegadoValidoId && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold">Delegación pendiente para tus propios viáticos</div>
            <p className="text-amber-900">
              Si registras viáticos como administrador, nadie podrá aprobarlos, rechazarlos ni repartirlos hasta que designes un coordinador delegado en Configuración.
            </p>
          </div>
        </div>
      )}

      {/* Segmented Sub-View Switcher (keeps interface clean and focused) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3">
        <div className="inline-flex flex-wrap rounded-2xl border border-slate-200/70 bg-[#F1F5F9] p-1">
          <button
            type="button"
            onClick={() => setVistaSeccion('libro')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              vistaSeccion === 'libro'
                ? 'bg-white text-[#0F2942] shadow-sm'
                : 'text-[#475569] hover:text-[#0F2942]'
            }`}
          >
            Libro de viáticos ({viaticos.length})
          </button>
          <button
            type="button"
            onClick={() => setVistaSeccion('proyectos')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              vistaSeccion === 'proyectos'
                ? 'bg-white text-[#0F2942] shadow-sm'
                : 'text-[#475569] hover:text-[#0F2942]'
            }`}
          >
            Resumen por proyecto ({reportePorProyecto.filas.length})
          </button>
          <button
            type="button"
            onClick={() => setVistaSeccion('misiones')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              vistaSeccion === 'misiones'
                ? 'bg-white text-[#0F2942] shadow-sm'
                : 'text-[#475569] hover:text-[#0F2942]'
            }`}
          >
            Resumen por misión ({reportePorMision.misiones.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdfMensual}
            disabled={viaticos.length === 0}
            className="group sirius-quick-tile inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed min-h-[42px] whitespace-nowrap shrink-0"
          >
            <FileText className="sirius-icon-pop h-4 w-4 text-[#0284C7]" />
            Resumen PDF
          </button>
          <button
            type="button"
            onClick={onAbrirModalNuevo}
            className="group sirius-depth-primary inline-flex items-center gap-1.5 rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0369A1] min-h-[42px] whitespace-nowrap shrink-0 transition-colors"
          >
            <Camera className="sirius-icon-pop h-4 w-4" />
            Registrar viático
          </button>
        </div>
      </div>

      {/* Unified Date Range + Status + Category Filter Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2942] shrink-0">
              <Calendar className="h-4 w-4 text-[#0284C7]" />
              <span>Período</span>
            </div>

            <div
              role="group"
              aria-label="Modo de período"
              className="inline-flex items-center rounded-xl border border-slate-200/80 bg-[#F1F5F9] p-1"
            >
              {(
                [
                  { id: 'ALL', label: 'Todo' },
                  { id: 'MES', label: 'Por mes' },
                  { id: 'CUSTOM', label: 'Rango personalizado' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setModoPeriodo(m.id);
                    if (m.id === 'MES' && filtroMes === 'ALL' && mesesDisponibles.length > 0) {
                      setFiltroMes(mesesDisponibles[0]);
                    }
                    setExportFeedback(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                    modoPeriodo === m.id
                      ? 'bg-[#0F2942] text-white shadow-sm'
                      : 'text-[#475569] hover:text-[#0F2942]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {modoPeriodo === 'MES' && (
              <select
                aria-label="Filtrar por mes"
                value={filtroMes}
                onChange={(e) => {
                  setFiltroMes(e.target.value);
                  setExportFeedback(null);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2942] min-h-[40px] focus:border-[#0284C7] focus:outline-none"
              >
                <option value="ALL">Todos los meses</option>
                {mesesDisponibles.map((mes) => (
                  <option key={mes} value={mes}>
                    {formatearMesIso(mes)}
                  </option>
                ))}
              </select>
            )}

            {modoPeriodo === 'CUSTOM' && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
                  <span className="font-medium">Desde</span>
                  <input
                    type="date"
                    aria-label="Fecha desde"
                    value={fechaDesde}
                    max={fechaHasta || undefined}
                    onChange={(e) => {
                      setFechaDesde(e.target.value);
                      setExportFeedback(null);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F2942] min-h-[40px] focus:border-[#0284C7] focus:outline-none"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
                  <span className="font-medium">Hasta</span>
                  <input
                    type="date"
                    aria-label="Fecha hasta"
                    value={fechaHasta}
                    min={fechaDesde || undefined}
                    onChange={(e) => {
                      setFechaHasta(e.target.value);
                      setExportFeedback(null);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F2942] min-h-[40px] focus:border-[#0284C7] focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={limpiarTodosLosFiltros}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:border-slate-300 hover:text-[#0F2942] min-h-[40px] whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}
            {vistaSeccion === 'libro' && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={viaticosFiltrados.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed min-h-[40px] whitespace-nowrap shrink-0 transition-colors"
              >
                <FileSpreadsheet className="h-4 w-4 text-[#0284C7]" />
                Exportar CSV contable
              </button>
            )}
          </div>
        </div>

        {modoPeriodo === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[#475569] font-medium mr-1">Atajos de fecha:</span>
            {(
              [
                { id: 'ultimos_7', label: 'Últimos 7 días' },
                { id: 'ultimos_30', label: 'Últimos 30 días' },
                { id: 'este_mes', label: 'Este mes' },
                { id: 'mes_anterior', label: 'Mes anterior' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => aplicarRangoRapido(preset.id)}
                className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] min-h-[32px] whitespace-nowrap shrink-0 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        {!validacionRango.valido && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEE2E2]/70 px-3 py-2 text-xs font-medium text-[#93000A]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{validacionRango.error}</span>
          </div>
        )}

        {/* Interactive Status & Category Filters */}
        <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] shrink-0">
              <Filter className="h-3.5 w-3.5 text-[#0284C7]" />
              Estado
            </span>
            <div
              role="group"
              aria-label="Filtrar por estado"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-[#F1F5F9] p-1 overflow-x-auto max-w-full"
            >
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'pendiente', label: 'Pendientes' },
                  { id: 'aprobado', label: 'Aprobados' },
                  { id: 'rechazado', label: 'Rechazados' },
                ] as const
              ).map((est) => {
                const activo = filtroEstado === est.id;
                const count = conteosPorEstado[est.id];
                return (
                  <button
                    key={est.id}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => {
                      setFiltroEstado(est.id);
                      setExportFeedback(null);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] tabular-nums ${
                      activo
                        ? 'bg-white text-[#0F2942] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    {est.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-[#475569] shrink-0">Categoría</span>
            <div
              role="group"
              aria-label="Filtrar por categoría"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-[#F1F5F9] p-1 overflow-x-auto max-w-full"
            >
              <button
                type="button"
                aria-pressed={filtroCat === 'ALL'}
                onClick={() => {
                  setFiltroCat('ALL');
                  setExportFeedback(null);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] tabular-nums ${
                  filtroCat === 'ALL'
                    ? 'bg-white text-[#0F2942] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F2942]'
                }`}
              >
                Todas ({conteosPorCategoria.ALL ?? 0})
              </button>
              {CATEGORIAS_VIATICO.map((cat) => {
                const activo = filtroCat === cat;
                const count = conteosPorCategoria[cat] ?? 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => {
                      setFiltroCat(cat);
                      setExportFeedback(null);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] tabular-nums ${
                      activo
                        ? 'bg-[#0284C7] text-white shadow-sm'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-[#475569]">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Período: <strong className="text-[#0F2942]">{etiquetaPeriodoActivo}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {subtotalFiltrado.cantidad} de {viaticos.length} comprobante(s)
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Total filtrado:{' '}
              <strong className="font-mono tabular-nums text-[#0F2942]">
                {formatRD(subtotalFiltrado.totalRD, moneda)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              ITBIS:{' '}
              <strong className="font-mono tabular-nums text-[#334155]">
                {formatRD(subtotalFiltrado.itbisRD, moneda)}
              </strong>
            </span>
          </div>

          {exportFeedback && (
            <span
              role="status"
              className={`font-medium ${
                exportFeedback.tipo === 'ok' ? 'text-[#15803D]' : 'text-[#DC2626]'
              }`}
            >
              {exportFeedback.mensaje}
            </span>
          )}
        </div>
      </div>

      {/* Reporte General por Proyecto */}
      {vistaSeccion === 'proyectos' && (
      <div className="space-y-4">
        <InteractiveMultiChart
          title="Ejecución de viáticos por proyecto"
          subtitle="Compara presupuesto vs. monto ejecutado en 5 vistas interactivas (incluye 3D)"
          data={reportePorProyecto.filas.map((f) => {
            const shortPart =
              f.codigoContrato.split('-').slice(-1)[0] || f.codigoContrato.slice(0, 8);
            return {
              id: f.proyectoId,
              label: `P-${shortPart}`,
              fullLabel: f.nombre,
              subtitle: f.codigoContrato,
              primaryValue: Math.round(f.presupuestoRD),
              secondaryValue: Math.round(f.ejecutadoRD),
              alert: f.excedido,
            };
          })}
          primaryLabel="Presupuesto"
          secondaryLabel="Ejecutado"
          primaryColor="#0F2942"
          secondaryColor="#0284C7"
          alertColor="#DC2626"
          formatValue={(v) => formatRD(v)}
          selectedId={selectedProyectoChartId}
          onSelectItem={(id) =>
            setSelectedProyectoChartId((prev) => (prev === id ? null : id))
          }
          chartHeightClassName="h-[235px]"
          emptyMessage="No hay proyectos con presupuesto de viáticos."
        />

      <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-[#F8FAFC] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-4 w-4 text-[#0284C7] shrink-0" />
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-[#0F2942]">
                Resumen por proyecto: presupuesto, ejecutado y saldo
              </h2>
              <p className="text-[11px] text-[#475569]">
                Incluye líneas de reparto aprobadas y pendientes; excluye viáticos rechazados.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                abrirModalPdf({
                  plantilla: 'resumen_por_proyecto',
                  proyectoId: selectedProyectoChartId ?? 'ALL',
                })
              }
              disabled={viaticos.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-45 disabled:cursor-not-allowed min-h-[40px] whitespace-nowrap shrink-0 transition-colors"
            >
              <FileText className="h-3.5 w-3.5" />
              {selectedProyectoChartId ? 'PDF del proyecto' : 'Reporte PDF por proyecto'}
            </button>
            <button
              type="button"
              onClick={handleExportReporteProyectosCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[40px] whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#0284C7]" />
              Exportar CSV
            </button>
          </div>
        </div>

        {/* Mobile Card View - Reporte por Proyecto */}
        <div className="md:hidden divide-y divide-slate-200">
          {reportePorProyecto.filas.map((f) => (
            <div key={f.proyectoId} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-bold text-[#0284C7]">
                    {f.codigoContrato}
                  </div>
                  <div className="text-sm font-bold text-[#0D1C2F]">{f.nombre}</div>
                </div>
                {f.excedido && (
                  <span className="text-xs font-bold uppercase text-[#DC2626] shrink-0">
                    Excedido
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 text-xs">
                <div>
                  <div className="text-[#475569]">Presupuesto</div>
                  <div className="font-mono font-bold text-[#0F2942] tabular-nums">
                    {formatRD(f.presupuestoRD)}
                  </div>
                </div>
                <div>
                  <div className="text-[#475569]">Saldo</div>
                  <div
                    className={`font-mono font-bold tabular-nums ${
                      f.excedido ? 'text-[#DC2626]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatRD(f.saldoRD)}
                  </div>
                </div>
                <div>
                  <div className="text-[#475569]">Aprobado</div>
                  <div className="font-mono font-semibold text-[#15803D] tabular-nums">
                    {formatRD(f.aprobadoRD)}
                  </div>
                </div>
                <div>
                  <div className="text-[#475569]">Pend. / Ejec.</div>
                  <div className="font-mono font-semibold text-[#0F2942] tabular-nums">
                    {formatRD(f.ejecutadoRD)}
                  </div>
                </div>
              </div>
              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    abrirModalPdf({
                      plantilla: 'resumen_por_proyecto',
                      proyectoId: f.proyectoId,
                    })
                  }
                  disabled={viaticos.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-45 min-h-[36px] whitespace-nowrap shrink-0"
                >
                  <FileText className="h-3.5 w-3.5 text-[#0284C7]" />
                  Generar PDF
                </button>
              </div>
            </div>
          ))}
          {reportePorProyecto.sinAsignar.ejecutadoRD > 0 && (
            <div className="p-4 bg-amber-50/60 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[#B45309]">Sin asignar a proyecto</div>
                <button
                  type="button"
                  onClick={() =>
                    abrirModalPdf({
                      plantilla: 'resumen_por_proyecto',
                      proyectoId: 'sin_asignar',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B45309] hover:bg-amber-50 min-h-[32px] whitespace-nowrap shrink-0"
                >
                  <FileText className="h-3 w-3" />
                  PDF
                </button>
              </div>
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span>Ejecutado: {formatRD(reportePorProyecto.sinAsignar.ejecutadoRD)}</span>
                <span className="font-semibold text-[#A16207]">Pendiente repartir</span>
              </div>
            </div>
          )}
          <div className="p-4 bg-[#F8FAFC] space-y-2 text-xs">
            <div className="font-bold text-[#0F2942] text-sm">Total General</div>
            <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
              <div>Presup: {formatRD(reportePorProyecto.totales.presupuestoRD)}</div>
              <div>Ejecutado: {formatRD(reportePorProyecto.totales.ejecutadoRD)}</div>
              <div className="text-[#15803D]">
                Aprob: {formatRD(reportePorProyecto.totales.aprobadoRD)}
              </div>
              <div
                className={`font-bold ${
                  reportePorProyecto.totales.saldoRD < 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                }`}
              >
                Saldo: {formatRD(reportePorProyecto.totales.saldoRD)}
              </div>
            </div>
          </div>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                <th className="px-4 py-3">Proyecto / Contrato</th>
                <th className="px-4 py-3 text-right">Presupuesto</th>
                <th className="px-4 py-3 text-right">Aprobado</th>
                <th className="px-4 py-3 text-right">Pendiente</th>
                <th className="px-4 py-3 text-right">Ejecutado Total</th>
                <th className="px-4 py-3 text-right">Saldo Disponible</th>
                <th className="px-4 py-3 text-right">Reporte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportePorProyecto.filas.map((f) => (
                <tr key={f.proyectoId} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2.5">
                    <div className="font-mono text-[11px] font-bold text-[#0284C7]">
                      {f.codigoContrato}
                    </div>
                    <div className="font-medium text-[#0D1C2F]">{f.nombre}</div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatRD(f.presupuestoRD)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                    {formatRD(f.aprobadoRD)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#D97706]">
                    {formatRD(f.pendienteRD)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F2942]">
                    {formatRD(f.ejecutadoRD)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">
                    <span className={f.excedido ? 'text-[#DC2626]' : 'text-[#15803D]'}>
                      {formatRD(f.saldoRD)}
                    </span>
                    {f.excedido && (
                      <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wide text-[#DC2626]">
                        · Excedido
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        abrirModalPdf({
                          plantilla: 'resumen_por_proyecto',
                          proyectoId: f.proyectoId,
                        })
                      }
                      disabled={viaticos.length === 0}
                      title="Generar PDF de este proyecto"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] disabled:opacity-45 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#0284C7]" />
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
              {reportePorProyecto.sinAsignar.ejecutadoRD > 0 && (
                <tr className="bg-amber-50/60">
                  <td className="px-4 py-2.5 font-semibold text-[#B45309]">
                    Sin asignar a proyecto
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#43474D]">
                    {formatRD(0)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatRD(reportePorProyecto.sinAsignar.aprobadoRD)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatRD(reportePorProyecto.sinAsignar.pendienteRD)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#A16207]">
                    {formatRD(reportePorProyecto.sinAsignar.ejecutadoRD)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#A16207]">
                    Pendiente repartir
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        abrirModalPdf({
                          plantilla: 'resumen_por_proyecto',
                          proyectoId: 'sin_asignar',
                        })
                      }
                      title="Generar PDF de gastos sin asignar"
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#B45309] hover:bg-amber-50 whitespace-nowrap shrink-0"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      PDF
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#CBD5E1] bg-[#F8FAFC] font-bold text-[#0F2942]">
                <td className="px-4 py-2.5">Total General</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {formatRD(reportePorProyecto.totales.presupuestoRD)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                  {formatRD(reportePorProyecto.totales.aprobadoRD)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#D97706]">
                  {formatRD(reportePorProyecto.totales.pendienteRD)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {formatRD(reportePorProyecto.totales.ejecutadoRD)}
                </td>
                <td
                  className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                    reportePorProyecto.totales.saldoRD < 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                  }`}
                >
                  {formatRD(reportePorProyecto.totales.saldoRD)}
                </td>
                <td className="px-4 py-2.5 text-right" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      </div>
      )}

      {/* Reporte de Viáticos y Rentas por Misión + CSV */}
      {vistaSeccion === 'misiones' && (
      <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-[#F8FAFC] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Compass className="h-4 w-4 text-[#0284C7] shrink-0" />
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-[#0F2942]">
                Resumen por misión: topes por cargo y rentas
              </h2>
              <p className="text-[11px] text-[#475569]">
                Los excedentes a cargo del colaborador se muestran aparte y quedan excluidos de los totales de la empresa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportReporteMisionesCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[40px] whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#0284C7]" />
            Exportar CSV
          </button>
        </div>

        {/* Mobile Card View - Reporte por Misión */}
        <div className="md:hidden divide-y divide-slate-200">
          {reportePorMision.misiones.map((m) => (
            <div key={m.misionId} className="p-4 space-y-2.5">
              <div>
                <div className="text-sm font-bold text-[#0D1C2F]">{m.nombre}</div>
                <div className="text-xs text-[#475569]">
                  {m.zona} · {m.provincia} · {m.fechaInicio} → {m.fechaFin}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 text-xs">
                <div>
                  <div className="text-[#475569]">Aprob. Empresa</div>
                  <div className="font-mono font-bold text-[#15803D] tabular-nums">
                    {formatRD(m.aprobadoEmpresaRD, moneda)}
                  </div>
                </div>
                <div>
                  <div className="text-[#475569]">Total Empresa</div>
                  <div className="font-mono font-bold text-[#0F2942] tabular-nums">
                    {formatRD(m.totalCostoEmpresaRD, moneda)}
                  </div>
                </div>
                <div>
                  <div className="text-[#475569]">Cargo Colab.</div>
                  <div className="font-mono font-semibold text-[#93000A] tabular-nums">
                    {formatRD(m.cargoColaboradorRD, moneda)}
                  </div>
                </div>
                <div>
                  <div className="text-[#475569]">Rentas / Pend.</div>
                  <div className="font-mono font-semibold text-[#0F2942] tabular-nums">
                    {formatRD(m.costoRentasRD, moneda)}
                  </div>
                </div>
              </div>
              {m.desglose.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {m.desglose.map((d) => (
                    <span
                      key={`${m.misionId}-${d.cargoCodigo}-${d.categoria}`}
                      className={`inline-flex flex-wrap items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
                        d.excedenteRD > 0
                          ? 'border-[#FCA5A5] bg-[#FEE2E2]/60 text-[#93000A]'
                          : 'border-[#E2E8F0] bg-white text-[#334155]'
                      }`}
                    >
                      <strong>{d.cargoEtiqueta}</strong> · {d.categoria}:{' '}
                      <span className="font-mono font-semibold">
                        {formatRD(d.gastoTotalRD, moneda)}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          <div className="p-4 bg-[#F8FAFC] space-y-2 text-xs">
            <div className="font-bold text-[#0F2942] text-sm">Total General por Misiones</div>
            <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
              <div className="text-[#15803D]">
                Aprob: {formatRD(reportePorMision.totales.aprobadoEmpresaRD, moneda)}
              </div>
              <div className="font-bold text-[#0F2942]">
                Total: {formatRD(reportePorMision.totales.totalCostoEmpresaRD, moneda)}
              </div>
              <div className="text-[#93000A]">
                Colab: {formatRD(reportePorMision.totales.cargoColaboradorRD, moneda)}
              </div>
              <div>
                Rentas: {formatRD(reportePorMision.totales.costoRentasRD, moneda)}
              </div>
            </div>
          </div>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                <th className="px-4 py-3">Misión / Zona</th>
                <th className="px-4 py-3 text-right">Aprobado Empresa</th>
                <th className="px-4 py-3 text-right">Cargo Colaborador</th>
                <th className="px-4 py-3 text-right">Pendiente</th>
                <th className="px-4 py-3 text-right">Rentas Misión</th>
                <th className="px-4 py-3 text-right">Costo Total Empresa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportePorMision.misiones.map((m) => (
                <React.Fragment key={m.misionId}>
                  <tr className="bg-white hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-[#0D1C2F]">{m.nombre}</div>
                      <div className="text-[11px] text-[#43474D]">
                        {m.zona} · {m.provincia} · {m.fechaInicio} → {m.fechaFin}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                      {formatRD(m.aprobadoEmpresaRD, moneda)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#93000A]">
                      {formatRD(m.cargoColaboradorRD, moneda)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#D97706]">
                      {formatRD(m.pendienteRD, moneda)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#0F2942]">
                      {formatRD(m.costoRentasRD, moneda)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-[#0F2942]">
                      {formatRD(m.totalCostoEmpresaRD, moneda)}
                    </td>
                  </tr>
                  {m.desglose.length > 0 && (
                    <tr className="bg-[#F8FAFC]">
                      <td colSpan={6} className="px-4 py-2">
                        <div className="flex flex-wrap gap-2">
                          {m.desglose.map((d) => (
                            <span
                              key={`${m.misionId}-${d.cargoCodigo}-${d.categoria}`}
                              className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] ${
                                d.excedenteRD > 0
                                  ? 'border-[#FCA5A5] bg-[#FEE2E2]/60 text-[#93000A]'
                                  : 'border-[#E2E8F0] bg-white text-[#334155]'
                              }`}
                            >
                              <strong>{d.cargoEtiqueta}</strong> · {d.categoria}:{' '}
                              <span className="font-mono font-semibold">
                                {formatRD(d.gastoTotalRD, moneda)}
                              </span>
                              {typeof d.topeRD === 'number' && (
                                <span className="font-mono text-[10px] text-[#43474D]">
                                  (tope {formatRD(d.topeRD, moneda)})
                                </span>
                              )}
                              {d.excedenteRD > 0 && (
                                <span className="font-mono font-bold">
                                  · Exc {formatRD(d.excedenteRD, moneda)}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {reportePorMision.sinMision.cantidadViaticos > 0 && (
                <tr className="bg-amber-50/60">
                  <td className="px-4 py-2.5 font-semibold text-[#B45309]">
                    Gastos sueltos sin misión ({reportePorMision.sinMision.cantidadViaticos})
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatRD(reportePorMision.sinMision.aprobadoEmpresaRD, moneda)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#43474D]">
                    {formatRD(0, moneda)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatRD(reportePorMision.sinMision.pendienteRD, moneda)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatRD(0, moneda)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                    {formatRD(reportePorMision.sinMision.aprobadoEmpresaRD, moneda)}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#CBD5E1] bg-[#F8FAFC] font-bold text-[#0F2942]">
                <td className="px-4 py-2.5">Total General por Misiones</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#15803D]">
                  {formatRD(reportePorMision.totales.aprobadoEmpresaRD, moneda)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#93000A]">
                  {formatRD(reportePorMision.totales.cargoColaboradorRD, moneda)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#D97706]">
                  {formatRD(reportePorMision.totales.pendienteRD, moneda)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {formatRD(reportePorMision.totales.costoRentasRD, moneda)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  {formatRD(reportePorMision.totales.totalCostoEmpresaRD, moneda)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      )}

      {vistaSeccion === 'libro' && (
      <>
      <ViaticosDistribucionChart
        viaticos={viaticosPorFecha}
        moneda={moneda}
        etiquetaPeriodo={etiquetaPeriodoActivo}
        categoriaActiva={filtroCat}
        estadoActivo={filtroEstado}
        onToggleCategoria={(cat) => {
          setFiltroCat((prev) => (prev === cat ? 'ALL' : cat));
          setExportFeedback(null);
        }}
        onToggleEstado={(est) => {
          setFiltroEstado((prev) => (prev === est ? 'ALL' : est));
          setExportFeedback(null);
        }}
        onLimpiarSeleccion={() => {
          setFiltroCat('ALL');
          setFiltroEstado('ALL');
          setExportFeedback(null);
        }}
      />

      {/* Desktop Ledger Table */}
      <div className="hidden md:block rounded-2xl border border-slate-200/90 bg-white overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200/80 bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[11px] font-semibold">
              <th className="px-4 py-3">Fecha / AST</th>
              <th className="px-4 py-3">Comercio / Método</th>
              <th className="px-4 py-3">Reparto a Proyectos</th>
              <th className="px-4 py-3 text-right">ITBIS / NCF</th>
              <th className="px-4 py-3 text-right">Monto RD$</th>
              <th className="px-4 py-3">Aprobación</th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {viaticosFiltrados.map((v, idx) => {
              const mision = v.misionId ? misiones.find((m) => m.id === v.misionId) : undefined;
              const cargoLabel = v.cargoUsado
                ? resolverEtiquetaCargo(v.cargoUsado, cargos)
                : undefined;
              return (
                <tr key={v.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#F8FAFC]'}>
                  <td className="px-4 py-2.5 align-top font-mono">
                    <div className="font-semibold text-[#0D1C2F]">{v.fechaIso}</div>
                    <div className="text-[11px] text-[#43474D]">{v.timestampAST}</div>
                    <div className="mt-0.5 font-sans text-[11px] text-[#43474D]">
                      {v.creadoPorNombre}
                      {cargoLabel ? ` · ${cargoLabel}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex items-start gap-3">
                      {v.receiptThumbnail && (
                        <MediaThumb
                          src={v.receiptThumbnail}
                          alt={`Comprobante ${v.comercio}`}
                          caption={`${v.comercio} · ${formatRD(v.montoRD, moneda)}`}
                          sizeClass="h-12 w-12 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-[#0D1C2F]">{v.comercio}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#43474D]">
                          <span className="font-medium text-[#0F2942]">{v.categoria}</span>
                          <span>·</span>
                          <span>{v.metodo}</span>
                          {mision && (
                            <span className="font-semibold text-[#0284C7]">· {mision.nombre}</span>
                          )}
                          {typeof v.distanceKm === 'number' && (
                            <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-[#0284C7]">
                              · <MapPin className="h-3 w-3" />
                              {v.distanceKm} km
                            </span>
                          )}
                        </div>
                        {typeof v.excedenteRD === 'number' && v.excedenteRD > 0 && (
                          <div className="mt-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                            <strong>Excedente:</strong> {formatRD(v.excedenteRD, moneda)} (tope{' '}
                            {formatRD(v.topeAplicadoRD ?? 0, moneda)})
                            {v.motivoExcedente ? ` · Motivo: ${v.motivoExcedente}` : ''}
                            {v.decisionExcedente === 'cargo_colaborador' && (
                              <div className="font-semibold text-[#93000A]">
                                Cargo colaborador: {formatRD(v.montoCargoColaboradorRD ?? v.excedenteRD, moneda)} · Empresa:{' '}
                                {formatRD(v.montoAprobadoEmpresaRD ?? 0, moneda)}
                              </div>
                            )}
                          </div>
                        )}
                        {v.notas && <div className="mt-1 text-[11px] text-[#74777E]">{v.notas}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 align-top">
                    <div className="space-y-1">
                      {v.repartos.map((r) => (
                        <div
                          key={r.proyectoId}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span
                            className={`font-mono font-semibold ${
                              r.proyectoId === 'sin_asignar' ? 'text-[#D97706]' : 'text-[#0F2942]'
                            }`}
                          >
                            {proyectoNombre(r.proyectoId)}
                          </span>
                          <span className="font-mono tabular-nums text-[#334155]">
                            {formatRD(r.montoRD)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 align-top text-right font-mono tabular-nums">
                    <div>{formatRD(v.itbisRD)}</div>
                    <div className="text-[11px] text-[#43474D]">{v.ncf || 'Sin NCF'}</div>
                  </td>
                  <td className="px-4 py-2.5 align-top text-right font-mono font-bold text-[#0D1C2F] tabular-nums">
                    <div>{formatRD(v.montoRD)}</div>
                    {v.decisionExcedente === 'cargo_colaborador' &&
                      typeof v.montoAprobadoEmpresaRD === 'number' && (
                        <div className="text-[10px] font-semibold text-[#15803D]">
                          Emp: {formatRD(v.montoAprobadoEmpresaRD)}
                        </div>
                      )}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${estadoStyle(
                          v.estadoAprobacion
                        )}`}
                      >
                        {v.estadoAprobacion}
                      </span>
                      {v.revisarPorCancelacion && v.estadoAprobacion === 'pendiente' && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          Revisar por cancelación
                        </span>
                      )}
                    </div>
                    {v.motivoRechazo && (
                      <div className="mt-1 text-[11px] text-[#DC2626] max-w-[190px]">
                        {v.motivoRechazo}
                      </div>
                    )}
                    {v.motivoDecision && !v.motivoRechazo && (
                      <div className="mt-1 text-[11px] text-[#15803D] max-w-[190px]">
                        {v.motivoDecision}
                      </div>
                    )}
                    {v.firmaAprobacion && (
                      <button
                        type="button"
                        onClick={() => setFirmaPreviewTarget(v)}
                        className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2 py-1 text-[10px] font-medium text-[#0F2942] hover:border-[#0284C7] transition-colors"
                      >
                        <img
                          src={v.firmaAprobacion.imagenDataUrl}
                          alt={`Firma de ${v.firmaAprobacion.firmanteNombre}`}
                          className="h-4 w-8 object-contain bg-white rounded border border-slate-200"
                        />
                        <span className="truncate max-w-[130px]">
                          {v.firmaAprobacion.firmanteNombre}
                        </span>
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                    {(() => {
                      const autorizacion =
                        canDecide && v.estadoAprobacion === 'pendiente'
                          ? validarAutorizacionDecisorViatico({
                              rol,
                              usuarioId: usuarioActualId,
                              creadoPorUsuarioId: v.creadoPorUsuarioId,
                              empresaId: v.empresaId,
                              membresias,
                            })
                          : null;
                      return (
                        <div className="inline-flex items-center gap-1.5">
                          {canDecide && v.estadoAprobacion === 'pendiente' && autorizacion?.valido && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalError(null);
                                  setMotivoAprobacion(v.motivoDecision || '');
                                  setDecisionExcedente(v.decisionExcedente || 'aprobado_empresa');
                                  setFirmaAprobacion(null);
                                  setAprobacionTarget(v);
                                }}
                                title="Aprobar viático"
                                className="rounded-xl bg-[#15803D] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#166534] whitespace-nowrap shrink-0"
                              >
                                Aprobar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalError(null);
                                  setRechazoTarget(v);
                                }}
                                title="Rechazar viático"
                                className="rounded-xl border border-[#FCA5A5] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2] whitespace-nowrap shrink-0"
                              >
                                Rechazar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalError(null);
                                  setRepartoTarget(v);
                                  setRepartoEdicion(v.repartos.map((r) => ({ ...r })));
                                }}
                                title="Editar reparto por proyecto"
                                className="rounded-xl border border-slate-200 bg-white p-1.5 text-[#0F2942] hover:bg-slate-50"
                              >
                                <Split className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          {canDecide && v.estadoAprobacion === 'pendiente' && autorizacion && !autorizacion.valido && (
                            <span
                              title={autorizacion.error}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-600"
                            >
                              {autorizacion.motivoCorto || 'No autorizado'}
                            </span>
                          )}
                          {v.estadoAprobacion === 'pendiente' && (
                            <button
                              type="button"
                              onClick={() => onEliminarViatico(v.id)}
                              title="Eliminar viático"
                              className="rounded-xl p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {viaticosFiltrados.length === 0 && (
          <div className="p-8 text-center space-y-2.5">
            <div className="text-xs text-[#43474D]">
              No hay viáticos registrados con los filtros actuales.
            </div>
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={limpiarTodosLosFiltros}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[38px]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3.5">
        {viaticosFiltrados.length === 0 && (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 text-center space-y-2.5">
            <div className="text-xs text-[#43474D]">
              No hay viáticos registrados con los filtros actuales.
            </div>
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={limpiarTodosLosFiltros}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[40px]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}
          </div>
        )}
        {viaticosFiltrados.map((v) => {
          const autorizacion =
            canDecide && v.estadoAprobacion === 'pendiente'
              ? validarAutorizacionDecisorViatico({
                  rol,
                  usuarioId: usuarioActualId,
                  creadoPorUsuarioId: v.creadoPorUsuarioId,
                  empresaId: v.empresaId,
                  membresias,
                })
              : null;
          return (
          <div key={v.id} className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {v.receiptThumbnail && (
                  <MediaThumb
                    src={v.receiptThumbnail}
                    alt={`Comprobante ${v.comercio}`}
                    caption={`${v.comercio} · ${formatRD(v.montoRD, moneda)}`}
                    sizeClass="h-14 w-14 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0F2942]">{v.comercio}</div>
                  <div className="font-mono text-[11px] text-[#475569] tabular-nums">
                    {v.fechaIso} · {v.categoria} · {v.metodo}
                  </div>
                </div>
              </div>
              <span className="font-mono text-sm font-bold text-[#0F2942] tabular-nums shrink-0">
                {formatRD(v.montoRD)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-lg border px-2 py-0.5 font-semibold uppercase ${estadoStyle(
                    v.estadoAprobacion
                  )}`}
                >
                  {v.estadoAprobacion}
                </span>
                {v.revisarPorCancelacion && v.estadoAprobacion === 'pendiente' && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    Revisar por cancelación
                  </span>
                )}
              </div>
              <span className="font-mono text-[#475569] tabular-nums">
                {v.repartos
                  .map((r) => `${proyectoNombre(r.proyectoId)}: ${formatRD(r.montoRD)}`)
                  .join(' · ')}
              </span>
            </div>

            {typeof v.excedenteRD === 'number' && v.excedenteRD > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <strong>Excedente:</strong> {formatRD(v.excedenteRD, moneda)}
                {v.motivoExcedente ? ` · ${v.motivoExcedente}` : ''}
                {v.decisionExcedente === 'cargo_colaborador' && (
                  <div className="font-semibold text-[#93000A]">
                    Cargo colaborador: {formatRD(v.montoCargoColaboradorRD ?? v.excedenteRD, moneda)}
                  </div>
                )}
              </div>
            )}

            {v.motivoRechazo && (
              <div className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2]/60 px-3 py-2 text-[11px] text-[#93000A]">
                Motivo rechazo: {v.motivoRechazo}
              </div>
            )}
            {v.motivoDecision && !v.motivoRechazo && (
              <div className="rounded-xl border border-[#86EFAC] bg-[#F0FDF4] px-3 py-2 text-[11px] text-[#15803D]">
                Nota aprobación: {v.motivoDecision}
              </div>
            )}
            {v.firmaAprobacion && (
              <button
                type="button"
                onClick={() => setFirmaPreviewTarget(v)}
                className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-left text-[11px] hover:border-[#0284C7]"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#0F2942] truncate">
                    Firmado por {v.firmaAprobacion.firmanteNombre}
                  </div>
                  <div className="text-[10px] text-[#475569]">
                    {etiquetaRolFirmanteViatico(v.firmaAprobacion.rolFirmante)} ·{' '}
                    <span className="font-mono tabular-nums">{v.firmaAprobacion.firmadoEnAST}</span>
                  </div>
                </div>
                <img
                  src={v.firmaAprobacion.imagenDataUrl}
                  alt={`Firma de ${v.firmaAprobacion.firmanteNombre}`}
                  className="h-9 w-20 shrink-0 rounded border border-slate-200 bg-white object-contain p-0.5"
                />
              </button>
            )}

            {v.estadoAprobacion === 'pendiente' &&
              (canDecide && autorizacion?.valido ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setMotivoAprobacion(v.motivoDecision || '');
                      setDecisionExcedente(v.decisionExcedente || 'aprobado_empresa');
                      setFirmaAprobacion(null);
                      setAprobacionTarget(v);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#15803D] py-2 text-xs font-semibold text-white min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Aprobar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setRechazoTarget(v);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#FCA5A5] bg-white py-2 text-xs font-semibold text-[#DC2626] min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Rechazar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setRepartoTarget(v);
                      setRepartoEdicion(v.repartos.map((r) => ({ ...r })));
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-[#0F2942] min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <Split className="h-3.5 w-3.5" />
                    Redistribuir
                  </button>
                  <button
                    type="button"
                    onClick={() => onEliminarViatico(v.id)}
                    title="Eliminar viático"
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#FCA5A5] bg-white py-2 text-xs font-semibold text-[#DC2626] min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {canDecide && autorizacion && !autorizacion.valido && (
                    <span
                      title={autorizacion.error}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                    >
                      {autorizacion.motivoCorto || 'No autorizado'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onEliminarViatico(v.id)}
                    className="ml-auto inline-flex items-center gap-1 rounded-xl border border-[#FCA5A5] bg-white px-3 py-2 text-xs font-semibold text-[#DC2626] min-h-[42px] whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar pendiente
                  </button>
                </div>
              ))}
          </div>
          );
        })}
      </div>
      </>
      )}

      {/* Modal Aprobar Viático (F12 + decisión de excedente B2 + firma digital) */}
      {aprobacionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/65 backdrop-blur-[2px] p-2 sm:p-4 sirius-backdrop-in">
          <div className="sirius-modal-arc w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-[#0F2942]">
                Aprobar Viático ({formatRD(aprobacionTarget.montoRD, moneda)})
              </h3>
              <button
                type="button"
                onClick={() => setAprobacionTarget(null)}
                aria-label="Cerrar"
                className="rounded-xl p-1.5 text-[#475569] hover:bg-slate-100 min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {modalError && (
              <div className="sirius-shake-feedback rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-xs text-[#93000A]">
                {modalError}
              </div>
            )}
            <form onSubmit={handleConfirmAprobacion} className="space-y-3 text-xs">
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 text-[11px] text-[#334155]">
                <div>
                  <strong>{aprobacionTarget.comercio}</strong> · {aprobacionTarget.categoria}
                </div>
                <div className="font-mono mt-0.5 tabular-nums">
                  Reparto:{' '}
                  {aprobacionTarget.repartos
                    .map((r) => `${proyectoNombre(r.proyectoId)} (${formatRD(r.montoRD)})`)
                    .join(' · ')}
                </div>
              </div>

              {(aprobacionTarget.excedenteRD ?? 0) > 0 && (
                <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3 space-y-2.5 text-[11px] text-[#93000A]">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Este viático excede el tope de misión (
                      {formatRD(aprobacionTarget.topeAplicadoRD ?? 0, moneda)}) por{' '}
                      <strong>{formatRD(aprobacionTarget.excedenteRD ?? 0, moneda)}</strong>.
                    </span>
                  </div>
                  {aprobacionTarget.motivoExcedente && (
                    <div className="text-[#334155]">
                      <strong>Motivo reportado:</strong> {aprobacionTarget.motivoExcedente}
                    </div>
                  )}
                  <div className="space-y-1.5 pt-1 text-[#0F2942]">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="decisionExcedente"
                        checked={decisionExcedente === 'aprobado_empresa'}
                        onChange={() => setDecisionExcedente('aprobado_empresa')}
                        className="mt-0.5 accent-[#0F2942]"
                      />
                      <span>
                        <strong>Aprobar excedente (cubre empresa):</strong> se imputa el total de{' '}
                        {formatRD(aprobacionTarget.montoRD, moneda)} a proyectos.
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="decisionExcedente"
                        checked={decisionExcedente === 'cargo_colaborador'}
                        onChange={() => setDecisionExcedente('cargo_colaborador')}
                        className="mt-0.5 accent-[#0F2942]"
                      />
                      <span>
                        <strong>Cargar excedente al colaborador:</strong> la empresa solo cubre{' '}
                        {formatRD(
                          Math.max(
                            0,
                            aprobacionTarget.montoRD - (aprobacionTarget.excedenteRD ?? 0)
                          ),
                          moneda
                        )}{' '}
                        y {formatRD(aprobacionTarget.excedenteRD ?? 0, moneda)} queda a cargo de la
                        persona (excluido de proyectos).
                      </span>
                    </label>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#334155] mb-1.5">
                  {(aprobacionTarget.excedenteRD ?? 0) > 0
                    ? 'Motivo de decisión sobre el excedente (obligatorio, mín. 4 caracteres)'
                    : 'Motivo / Observación de aprobación (opcional para auditoría)'}
                </label>
                <textarea
                  rows={2}
                  required={(aprobacionTarget.excedenteRD ?? 0) > 0}
                  value={motivoAprobacion}
                  onChange={(e) => setMotivoAprobacion(e.target.value)}
                  placeholder="Ej. Comprobante fiscal verificado contra cálculo de ruta GPS..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
                />
              </div>

              <FirmaDigitalPad
                value={firmaAprobacion}
                onChange={setFirmaAprobacion}
                rolPorDefecto="supervisor"
                permitirCambiarRol={true}
                firmanteNombreInicial={usuarioActualNombre || 'Supervisor'}
                firmanteUsuarioId={usuarioActualId}
                cargoEtiqueta={
                  rol === 'admin' ? 'Administrador / Supervisor' : 'Coordinador / Supervisor'
                }
                titulo="Firma digital del supervisor o técnico"
                subtitulo="Traza tu firma en pantalla para certificar la aprobación del viático."
                alturaPx={140}
                obligatorio={true}
              />

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAprobacionTarget(null)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold min-h-[42px] whitespace-nowrap shrink-0 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#15803D] px-4 py-2 font-semibold text-white hover:bg-[#166534] min-h-[42px] whitespace-nowrap shrink-0"
                >
                  Confirmar aprobación
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Inspección de Firma Digital */}
      {firmaPreviewTarget?.firmaAprobacion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/65 backdrop-blur-[2px] p-3 sirius-backdrop-in">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detalle de firma digital de aprobación"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F2942]">
                <PenTool className="h-4 w-4 text-[#0284C7]" />
                <span>Constancia de firma digital</span>
              </div>
              <button
                type="button"
                onClick={() => setFirmaPreviewTarget(null)}
                aria-label="Cerrar constancia de firma"
                className="rounded-xl p-1.5 text-[#475569] hover:bg-slate-100 min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 flex items-center justify-center">
              <img
                src={firmaPreviewTarget.firmaAprobacion.imagenDataUrl}
                alt={`Firma de ${firmaPreviewTarget.firmaAprobacion.firmanteNombre}`}
                className="max-h-40 w-full object-contain bg-white rounded-lg border border-slate-200 p-2"
              />
            </div>
            <div className="space-y-1.5 text-xs text-[#334155]">
              <div className="flex justify-between gap-2">
                <span className="text-[#475569]">Comprobante:</span>
                <span className="font-semibold text-[#0F2942] text-right">
                  {firmaPreviewTarget.comercio} · {formatRD(firmaPreviewTarget.montoRD, moneda)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#475569]">Firmante:</span>
                <span className="font-semibold text-[#0F2942] text-right">
                  {firmaPreviewTarget.firmaAprobacion.firmanteNombre}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#475569]">Rol:</span>
                <span className="font-medium text-right">
                  {etiquetaRolFirmanteViatico(firmaPreviewTarget.firmaAprobacion.rolFirmante)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#475569]">Fecha y hora AST:</span>
                <span className="font-mono tabular-nums text-right">
                  {firmaPreviewTarget.firmaAprobacion.firmadoEnAST}
                </span>
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setFirmaPreviewTarget(null)}
                className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#163a5c] min-h-[40px]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Rechazar Viático */}
      {rechazoTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/65 backdrop-blur-[2px] p-2 sm:p-4 sirius-backdrop-in">
          <div className="sirius-modal-arc w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-[#0F2942]">
                Rechazar Viático ({formatRD(rechazoTarget.montoRD)})
              </h3>
              <button
                type="button"
                onClick={() => setRechazoTarget(null)}
                aria-label="Cerrar"
                className="rounded-xl p-1.5 text-[#475569] hover:bg-slate-100 min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {modalError && (
              <div className="sirius-shake-feedback rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-xs text-[#93000A]">
                {modalError}
              </div>
            )}
            <form onSubmit={handleConfirmRechazo} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#334155] mb-1.5">
                  Motivo de rechazo (obligatorio)
                </label>
                <textarea
                  rows={3}
                  required
                  value={motivoRechazo}
                  onChange={(e) => setMotivoRechazo(e.target.value)}
                  placeholder="Ej. Comprobante duplicado o NCF ilegible..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-[#0284C7] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRechazoTarget(null)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold min-h-[42px] whitespace-nowrap shrink-0 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#DC2626] px-4 py-2 font-semibold text-white hover:bg-[#B91C1C] min-h-[42px] whitespace-nowrap shrink-0"
                >
                  Confirmar rechazo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Redistribuir Reparto Exacto */}
      {repartoTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/65 backdrop-blur-[2px] p-2 sm:p-4 sirius-backdrop-in">
          <div className="sirius-modal-arc w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F2942]">
                  Reparto Exacto a Proyectos — {repartoTarget.comercio}
                </h3>
                <p className="text-xs text-[#475569]">
                  Total imputable a proyectos: <strong>{formatRD(montoObjetivoReparto, moneda)}</strong>
                  {repartoTarget.decisionExcedente === 'cargo_colaborador' && (
                    <span className="ml-1 text-[#93000A]">
                      (excedente de {formatRD(repartoTarget.montoCargoColaboradorRD ?? 0, moneda)} a cargo del colaborador)
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRepartoTarget(null)}
                aria-label="Cerrar"
                className="rounded-xl p-1.5 text-[#475569] hover:bg-slate-100 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {modalError && (
              <div className="sirius-shake-feedback rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-xs text-[#93000A]">
                {modalError}
              </div>
            )}
            <form onSubmit={handleConfirmReparto} className="space-y-3 text-xs">
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {repartoEdicion.map((linea, idx) => (
                  <div key={`${linea.proyectoId}-${idx}`} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <select
                      value={linea.proyectoId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRepartoEdicion((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, proyectoId: val } : item))
                        );
                      }}
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 min-h-[42px]"
                    >
                      {proyectos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.codigoContrato} — {p.nombre}
                        </option>
                      ))}
                      <option value="sin_asignar">Sin asignar</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={linea.montoRD}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setRepartoEdicion((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, montoRD: val } : item))
                        );
                      }}
                      className="w-28 rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums min-h-[42px]"
                    />
                    {repartoEdicion.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setRepartoEdicion((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-xl p-2 text-[#DC2626] hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3 py-2 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span>Asignado: {formatRD(sumaRepartoActual)}</span>
                <span
                  className={
                    Math.round((montoObjetivoReparto - sumaRepartoActual) * 100) === 0
                      ? 'font-bold text-[#15803D]'
                      : 'font-bold text-[#DC2626]'
                  }
                >
                  Diferencia: {formatRD(montoObjetivoReparto - sumaRepartoActual)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const usado = new Set(repartoEdicion.map((r) => r.proyectoId));
                    const libre = proyectos.find((p) => !usado.has(p.id))?.id || 'sin_asignar';
                    setRepartoEdicion((prev) => [...prev, { proyectoId: libre, montoRD: 0 }]);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 font-semibold text-[#0F2942] min-h-[38px] whitespace-nowrap shrink-0 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar proyecto
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRepartoEdicion(
                      completarRepartoConSinAsignar(montoObjetivoReparto, repartoEdicion)
                    )
                  }
                  className="rounded-xl bg-[#FEF3C7] px-3 py-2 font-semibold text-[#A16207] min-h-[38px] whitespace-nowrap shrink-0"
                >
                  Completar sin asignar
                </button>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setRepartoTarget(null)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold min-h-[42px] whitespace-nowrap shrink-0 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#0284C7] min-h-[42px] whitespace-nowrap shrink-0 transition-colors"
                >
                  Confirmar reparto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ViaticosPdfModal
        isOpen={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        viaticosFiltrados={viaticosFiltrados}
        viaticosTodos={viaticos}
        proyectos={proyectos}
        misiones={misiones}
        cargos={cargos}
        mesIsoInicial={mesIsoEfectivo}
        fechaDesdeInicial={fechaDesdeEfectiva}
        fechaHastaInicial={fechaHastaEfectiva}
        filtroCategoriaInicial={filtroCat}
        filtroEstadoInicial={filtroEstado}
        plantillaInicial={pdfPlantillaInicial}
        proyectoIdInicial={pdfProyectoIdInicial}
        empresaNombre={empresaNombre}
        empresaRnc={empresaRnc}
        moneda={moneda}
        usuarioNombre={usuarioActualNombre}
        onExportSuccess={(mensaje) => setExportFeedback({ tipo: 'ok', mensaje })}
      />
    </section>
  );
};

