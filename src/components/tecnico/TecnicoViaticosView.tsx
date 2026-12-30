import React, { useMemo, useState } from 'react';
import { SplitText } from '../reactbits/SplitText';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Lock,
  Pencil,
  Receipt,
  RefreshCw,
  RotateCcw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  CATEGORIAS_VIATICO,
  ERROR_TECNICO_SIN_PERSONAL,
  etiquetaRolFirmanteViatico,
  filtrarViaticosConCriterios,
  puedeEditarViatico,
  validarEdicionViaticoTecnico,
  validarEliminacionViaticoTecnico,
  validarRangoFechasViaticos,
} from '../../domain';
import type {
  CategoriaViatico,
  EstadoAprobacionViatico,
  SnapshotTecnico,
  Viatico,
} from '../../types/domain';
import { formatRD } from '../../utils/geodesy';
import { DateRangeStatusFilterBar } from '../DateRangeStatusFilterBar';
import { MediaThumb } from '../MediaThumb';
import { TecnicoViaticosSkeleton } from '../Skeletons';
import { ViaticosPdfModal } from '../ViaticosPdfModal';

interface TecnicoViaticosViewProps {
  snapshot: SnapshotTecnico;
  usuarioId: string;
  usuarioNombre?: string;
  isLoading: boolean;
  error: string | null;
  isOnline: boolean;
  successBanner?: string | null;
  onRetry: () => void;
  onNuevoViatico: () => void;
  onEditarViatico: (viatico: Viatico) => void;
  onEliminarViatico: (viaticoId: string) => Promise<void>;
}

const BADGE_APROBACION: Record<EstadoAprobacionViatico, { label: string; cls: string }> = {
  pendiente: {
    label: 'Pendiente',
    cls: 'bg-amber-50 text-[#B45309] border-amber-300',
  },
  aprobado: {
    label: 'Aprobado',
    cls: 'bg-emerald-50 text-[#15803D] border-emerald-200',
  },
  rechazado: {
    label: 'Rechazado',
    cls: 'bg-rose-50 text-[#DC2626] border-rose-200',
  },
};

export const TecnicoViaticosView: React.FC<TecnicoViaticosViewProps> = ({
  snapshot,
  usuarioId,
  usuarioNombre,
  isLoading,
  error,
  isOnline,
  successBanner,
  onRetry,
  onNuevoViatico,
  onEditarViatico,
  onEliminarViatico,
}) => {
  const [estadosFiltro, setEstadosFiltro] = useState<EstadoAprobacionViatico[]>([]);
  const [filtroCat, setFiltroCat] = useState<'ALL' | CategoriaViatico>('ALL');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const fechaDesdeEfectiva = fechaDesde.trim() || undefined;
  const fechaHastaEfectiva = fechaHasta.trim() || undefined;

  const validacionRango = useMemo(
    () => validarRangoFechasViaticos(fechaDesde, fechaHasta),
    [fechaDesde, fechaHasta]
  );

  const resumen = useMemo(() => {
    let pendientesRD = 0;
    let aprobadosRD = 0;
    let rechazadosCount = 0;
    for (const v of snapshot.viaticos) {
      if (v.estadoAprobacion === 'pendiente') pendientesRD += v.montoRD;
      else if (v.estadoAprobacion === 'aprobado') aprobadosRD += v.montoRD;
      else if (v.estadoAprobacion === 'rechazado') rechazadosCount += 1;
    }
    return { pendientesRD, aprobadosRD, rechazadosCount };
  }, [snapshot.viaticos]);

  const viaticosPorFecha = useMemo(
    () =>
      filtrarViaticosConCriterios(snapshot.viaticos, {
        fechaDesde: fechaDesdeEfectiva,
        fechaHasta: fechaHastaEfectiva,
      }),
    [snapshot.viaticos, fechaDesdeEfectiva, fechaHastaEfectiva]
  );

  const conteosEstado = useMemo(() => {
    const base = viaticosPorFecha.filter((v) => filtroCat === 'ALL' || v.categoria === filtroCat);
    return {
      todos: base.length,
      pendiente: base.filter((v) => v.estadoAprobacion === 'pendiente').length,
      aprobado: base.filter((v) => v.estadoAprobacion === 'aprobado').length,
      rechazado: base.filter((v) => v.estadoAprobacion === 'rechazado').length,
    };
  }, [viaticosPorFecha, filtroCat]);

  const estadoOptions = useMemo(
    () => [
      {
        value: 'pendiente' as EstadoAprobacionViatico,
        label: 'Pendientes',
        count: conteosEstado.pendiente,
        dotClass: 'bg-[#D97706]',
      },
      {
        value: 'aprobado' as EstadoAprobacionViatico,
        label: 'Aprobados',
        count: conteosEstado.aprobado,
        dotClass: 'bg-[#15803D]',
      },
      {
        value: 'rechazado' as EstadoAprobacionViatico,
        label: 'Rechazados',
        count: conteosEstado.rechazado,
        dotClass: 'bg-[#DC2626]',
      },
    ],
    [conteosEstado]
  );

  const viaticosFiltrados = useMemo(() => {
    return filtrarViaticosConCriterios(snapshot.viaticos, {
      fechaDesde: fechaDesdeEfectiva,
      fechaHasta: fechaHastaEfectiva,
      categoria: filtroCat,
      estados: estadosFiltro,
    }).sort((a, b) => b.fechaIso.localeCompare(a.fechaIso));
  }, [snapshot.viaticos, fechaDesdeEfectiva, fechaHastaEfectiva, filtroCat, estadosFiltro]);

  const hayFiltrosActivos = Boolean(
    estadosFiltro.length > 0 || filtroCat !== 'ALL' || fechaDesde.trim() || fechaHasta.trim()
  );

  const limpiarFiltros = () => {
    setEstadosFiltro([]);
    setFiltroCat('ALL');
    setFechaDesde('');
    setFechaHasta('');
  };

  const handleConfirmDelete = async (viaticoId: string) => {
    setActionError(null);
    setDeletingId(viaticoId);
    try {
      await onEliminarViatico(viaticoId);
      setConfirmDeleteId(null);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'No se pudo eliminar el viático.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F2942]">
            <SplitText text="Mis Viáticos y Comprobantes" delay={18} duration={0.4} fromY={10} />
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            Puedes editar o eliminar únicamente tus gastos en estado Pendiente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={snapshot.viaticos.length === 0}
            onClick={() => setPdfModalOpen(true)}
            className="group sirius-quick-tile inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed min-h-[44px] whitespace-nowrap shrink-0"
          >
            <FileText className="sirius-icon-pop h-4 w-4 text-[#0284C7]" />
            Resumen PDF
          </button>
          <button
            type="button"
            onClick={onNuevoViatico}
            className="group sirius-depth-primary inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[44px] whitespace-nowrap shrink-0 transition-colors"
          >
            <Camera className="sirius-icon-pop h-4 w-4" />
            Registrar viático
          </button>
        </div>
      </div>

      {/* Bento Summary Strip */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="sirius-card-enter sirius-metric-card-focal min-[380px]:col-span-2 sm:col-span-1 rounded-2xl bg-gradient-to-br from-[#0F2942] to-[#0284C7] p-4 sm:p-5 text-white flex flex-col justify-between min-h-[100px] sm:min-h-[112px]">
          <div className="text-xs font-medium text-white/90">Aprobado empresa</div>
          <div className="font-mono text-2xl font-bold tabular-nums">
            {formatRD(resumen.aprobadosRD)}
          </div>
        </div>
        <div
          style={{ animationDelay: '35ms' }}
          className="sirius-card-enter sirius-metric-card rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[112px]"
        >
          <div className="text-xs font-semibold text-[#475569]">Pendiente por decidir</div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#B45309] tabular-nums">
            {formatRD(resumen.pendientesRD)}
          </div>
        </div>
        <div
          style={{ animationDelay: '70ms' }}
          className="sirius-card-enter sirius-metric-card rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[112px]"
        >
          <div className="text-xs font-semibold text-[#475569]">Rechazados</div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-[#DC2626] tabular-nums">
            {resumen.rechazadosCount}
          </div>
        </div>
      </div>

      {/* Barra unificada de rango de fechas, multi-selección de estados y categoría */}
      <DateRangeStatusFilterBar<EstadoAprobacionViatico>
        fechaDesde={fechaDesde}
        fechaHasta={fechaHasta}
        onFechaDesdeChange={setFechaDesde}
        onFechaHastaChange={setFechaHasta}
        onApplyPreset={({ fechaDesde: d, fechaHasta: h }) => {
          setFechaDesde(d);
          setFechaHasta(h);
        }}
        onClearDateRange={() => {
          setFechaDesde('');
          setFechaHasta('');
        }}
        rangeError={validacionRango.valido ? null : validacionRango.error}
        statusLabel="Estados"
        statusOptions={estadoOptions}
        selectedStatuses={estadosFiltro}
        onToggleStatus={(est) =>
          setEstadosFiltro((prev) =>
            prev.includes(est) ? prev.filter((item) => item !== est) : [...prev, est]
          )
        }
        onClearStatuses={() => setEstadosFiltro([])}
        inlineControls={
          <select
            aria-label="Filtrar por categoría"
            value={filtroCat}
            onChange={(e) => setFiltroCat(e.target.value as 'ALL' | CategoriaViatico)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="ALL">Todas las categorías</option>
            {CATEGORIAS_VIATICO.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        }
        hasActiveFilters={hayFiltrosActivos}
        onClearAll={limpiarFiltros}
        clearLabel="Limpiar"
        summaryContent={
          <span className="font-mono tabular-nums">
            {viaticosFiltrados.length} de {snapshot.viaticos.length} comprobante(s)
          </span>
        }
      />

      {!snapshot.personalIdUsuario && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
          <span>{ERROR_TECNICO_SIN_PERSONAL}</span>
        </div>
      )}

      {!isOnline && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0 text-[#B45309]" />
          <span>
            Sin señal: los viáticos nuevos o editados quedan en cola local y se sincronizan automáticamente al reconectar.
          </span>
        </div>
      )}

      {successBanner && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-[#15803D]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successBanner}</span>
        </div>
      )}

      {(error || actionError) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{actionError || error}</span>
          </div>
          {error && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 border border-rose-200 min-h-[38px]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </button>
          )}
        </div>
      )}

      {isLoading ? (
        <TecnicoViaticosSkeleton />
      ) : viaticosFiltrados.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center space-y-3">
          <Receipt className="h-9 w-9 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#0F2942]">
              {snapshot.viaticos.length > 0 && hayFiltrosActivos
                ? 'No hay viáticos con los filtros aplicados'
                : 'No hay viáticos en esta vista'}
            </h3>
            <p className="text-xs text-[#475569]">
              {snapshot.viaticos.length > 0 && hayFiltrosActivos
                ? 'Ajusta el rango de fechas, estado o categoría para ver tus comprobantes.'
                : 'Registra combustible, dietas, peajes o recibos con foto desde campo.'}
            </p>
          </div>
          {snapshot.viaticos.length > 0 && hayFiltrosActivos ? (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[44px]"
            >
              <RotateCcw className="h-4 w-4" />
              Limpiar filtros
            </button>
          ) : (
            <button
              type="button"
              onClick={onNuevoViatico}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[44px]"
            >
              <Camera className="h-4 w-4" />
              Registrar primer viático
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {viaticosFiltrados.map((v) => {
            const ruta = v.rutaId
              ? snapshot.rutas.find((r) => r.id === v.rutaId)
              : undefined;
            const mision = v.misionId
              ? snapshot.misiones?.find((m) => m.id === v.misionId)
              : undefined;
            const badge = BADGE_APROBACION[v.estadoAprobacion];
            const puedeEditar =
              puedeEditarViatico('tecnico', v, usuarioId) &&
              validarEdicionViaticoTecnico(v, usuarioId).valido;
            const puedeEliminar = validarEliminacionViaticoTecnico(v, usuarioId).valido;
            const confirmandoBorrado = confirmDeleteId === v.id;

            return (
              <article
                key={v.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex flex-col min-[380px]:flex-row items-start justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#0284C7]">
                        {v.categoria}
                      </span>
                      {v.syncStatus !== 'synced' && (
                        <span className="text-[11px] font-medium text-[#B45309]">
                          ·{' '}
                          {v.syncStatus === 'needs_ocr'
                            ? 'OCR pendiente al reconectar'
                            : 'Pendiente de subir'}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-[#0F2942]">{v.comercio}</h3>
                    <div className="text-xs text-[#475569]">
                      <span className="font-mono">{v.fechaIso}</span> · {v.metodo}
                      {ruta && (
                        <span className="ml-2 text-[#0F2942] font-medium">
                          · {ruta.codigoParcela}
                        </span>
                      )}
                      {mision && (
                        <span className="ml-2 text-[#0284C7] font-medium">
                          · Misión: {mision.nombre}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="min-[380px]:text-right shrink-0">
                    <div className="font-mono text-base font-bold text-[#0F2942] tabular-nums">
                      {formatRD(v.montoRD)}
                    </div>
                    {v.itbisRD > 0 && (
                      <div className="font-mono text-[11px] text-[#475569] tabular-nums">
                        ITBIS {formatRD(v.itbisRD)}
                      </div>
                    )}
                    {v.ncf && (
                      <div className="font-mono text-[11px] text-slate-400">{v.ncf}</div>
                    )}
                  </div>
                </div>

                {(v.receiptThumbnail || v.notas) && (
                  <div className="flex items-center gap-3">
                    {v.receiptThumbnail && (
                      <MediaThumb
                        src={v.receiptThumbnail}
                        alt={`Comprobante ${v.comercio}`}
                        caption="Recibo"
                        sizeClass="h-16 w-16"
                      />
                    )}
                    {v.notas && <p className="text-xs text-slate-600 leading-relaxed">{v.notas}</p>}
                  </div>
                )}

                {v.estadoAprobacion === 'rechazado' && v.motivoRechazo && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    <strong>Motivo de rechazo:</strong> {v.motivoRechazo}
                  </div>
                )}

                {v.estadoAprobacion === 'aprobado' && v.firmaAprobacion && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F2942] truncate">
                        Aprobado y firmado por {v.firmaAprobacion.firmanteNombre}
                      </div>
                      <div className="text-[11px] text-[#475569]">
                        {etiquetaRolFirmanteViatico(v.firmaAprobacion.rolFirmante)} ·{' '}
                        <span className="font-mono tabular-nums">
                          {v.firmaAprobacion.firmadoEnAST}
                        </span>
                      </div>
                    </div>
                    <img
                      src={v.firmaAprobacion.imagenDataUrl}
                      alt={`Firma de ${v.firmaAprobacion.firmanteNombre}`}
                      className="h-10 w-24 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                    />
                  </div>
                )}

                {typeof v.excedenteRD === 'number' && v.excedenteRD > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-0.5">
                    <div>
                      <strong>Excedente sobre tope de misión:</strong> {formatRD(v.excedenteRD)}
                      {v.decisionExcedente === 'cargo_colaborador' && ' (A cargo del colaborador)'}
                      {v.decisionExcedente === 'aprobado_empresa' && ' (Cubierto por la empresa)'}
                    </div>
                    {v.motivoExcedente && (
                      <div className="text-[11px]">Motivo: {v.motivoExcedente}</div>
                    )}
                  </div>
                )}

                {puedeEditar || puedeEliminar ? (
                  confirmandoBorrado ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs">
                      <span className="font-semibold text-rose-800">
                        ¿Eliminar este viático pendiente?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 min-h-[38px]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === v.id}
                          onClick={() => handleConfirmDelete(v.id)}
                          className="rounded-xl bg-[#DC2626] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50 min-h-[38px]"
                        >
                          {deletingId === v.id ? 'Eliminando...' : 'Confirmar eliminación'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                      {puedeEditar && (
                        <button
                          type="button"
                          onClick={() => onEditarViatico(v)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[44px]"
                        >
                          <Pencil className="h-3.5 w-3.5 text-[#0284C7]" />
                          Editar viático
                        </button>
                      )}
                      {puedeEliminar && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(v.id)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-[#DC2626] hover:bg-rose-50 min-h-[44px]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar viático
                        </button>
                      )}
                    </div>
                  )
                ) : (
                  <div className="flex items-center gap-2 border-t border-slate-100 pt-2.5 text-xs text-[#475569]">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Solo lectura: los viáticos {v.estadoAprobacion === 'aprobado' ? 'aprobados' : 'rechazados'} no pueden modificarse ni eliminarse.
                    </span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      <ViaticosPdfModal
        isOpen={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        viaticosFiltrados={viaticosFiltrados}
        viaticosTodos={snapshot.viaticos}
        proyectos={snapshot.proyectos}
        misiones={snapshot.misiones}
        cargos={snapshot.cargos}
        fechaDesdeInicial={fechaDesdeEfectiva}
        fechaHastaInicial={fechaHastaEfectiva}
        filtroCategoriaInicial={filtroCat}
        filtroEstadoInicial={estadosFiltro.length === 1 ? estadosFiltro[0] : 'ALL'}
        empresaNombre={snapshot.empresa.nombre}
        empresaRnc={snapshot.empresa.rnc}
        moneda={snapshot.empresa.moneda}
        alcanceTecnico
        usuarioNombre={usuarioNombre}
      />
    </section>
  );
};
