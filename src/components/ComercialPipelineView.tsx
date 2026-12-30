import React, { useEffect, useMemo, useState } from 'react';
import { SplitText } from './reactbits/SplitText';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileDown,
  Filter,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Sparkles,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  calcularAlertasComerciales,
  calcularDiasEntreIso,
  calcularDiasSinMovimiento,
  crearDocumentosLicitacionIniciales,
  enviarRecordatorioCorreo,
  esOportunidadEstancada,
  ETAPAS_CERRADAS_OPORTUNIDAD,
  ETAPAS_OPORTUNIDAD,
  ETIQUETAS_ETAPA_OPORTUNIDAD,
  obtenerContactoPrincipalCliente,
  obtenerFechaHoyAST,
  obtenerReglasComercialesVigentes,
  parsearFirmaOCorreo,
  previsualizarImportacionCsvContactos,
  puedeGanarOportunidad,
  puedeGanarSinCotizacion,
  puedeTransicionarEtapa,
  sugerirClienteExistente,
  TRANSICIONES_PERMITIDAS_OPORTUNIDAD,
  validarCamposAltaRapida,
  type ContactoInput,
  type CrearClienteConContactosInput,
  type CsvContactoPreviewItem,
  type ServicioCatalogoVigente,
} from '../domain';
import type {
  ActividadComercial,
  Cliente,
  ConfiguracionEmpresa,
  Contacto,
  Empresa,
  EtapaOportunidad,
  MembresiaEmpresa,
  Oportunidad,
  PreferenciaContacto,
  Proyecto,
  RolEmpresa,
  TipoActividadComercial,
  TipoOportunidad,
  Usuario,
} from '../types/domain';
import { generarPdfCotizacionOportunidad } from '../utils/cotizacionPdf';
import { formatRD } from '../utils/geodesy';
import { coincideBusquedaFlexible } from '../utils/postel';

type SubVistaComercial = 'pipeline' | 'licitaciones' | 'clientes';

interface ComercialPipelineViewProps {
  empresaId: string;
  rol: RolEmpresa;
  usuarioActualId: string;
  moneda?: string;
  clientes: Cliente[];
  contactos: Contacto[];
  oportunidades: Oportunidad[];
  actividades: ActividadComercial[];
  proyectos: Proyecto[];
  serviciosCatalogo: ServicioCatalogoVigente[];
  usuarios: Usuario[];
  membresias: MembresiaEmpresa[];
  configuracion: ConfiguracionEmpresa;
  onCrearClienteConContactos: (
    datos: Omit<CrearClienteConContactosInput, 'empresaId'>
  ) => Promise<{ cliente: Cliente; contactos: Contacto[]; contactoPrincipal: Contacto }>;
  onAgregarContactoCliente: (params: {
    clienteId: string;
    contacto: ContactoInput;
  }) => Promise<Contacto>;
  onActualizarContactoCliente: (contacto: Contacto) => Promise<Contacto>;
  onCrearOportunidad: (
    datos: Omit<Oportunidad, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'>
  ) => Promise<Oportunidad>;
  onActualizarOportunidad: (oportunidad: Oportunidad) => Promise<Oportunidad>;
  onTransicionarOportunidad: (params: {
    oportunidadId: string;
    nuevaEtapa: EtapaOportunidad;
    motivoPerdida?: string;
    motivoExcepcionAdmin?: string;
  }) => Promise<{
    oportunidad: Oportunidad;
    proyectoCreado?: Proyecto;
    alertaFormalizacionVencida?: boolean;
  }>;
  onSaltarVisitaTecnica: (params: {
    oportunidadId: string;
    etapaDestino?: 'licitacion_en_curso' | 'cotizacion_enviada';
  }) => Promise<Oportunidad>;
  onToggleDocumentoLicitacion: (params: {
    oportunidadId: string;
    indiceDocumento: number;
  }) => Promise<Oportunidad>;
  onRegistrarActividad: (params: {
    oportunidadId: string;
    tipo: TipoActividadComercial;
    fecha?: string;
    resultado: string;
  }) => Promise<ActividadComercial>;
  onImportarCsvContactos: (
    items: CsvContactoPreviewItem[]
  ) => Promise<{ clientesCreados: number; contactosCreados: number }>;
  onIrAProyecto?: (proyectoId: string) => void;
  empresa?: Pick<Empresa, 'nombre' | 'rnc' | 'telefono' | 'direccionBase' | 'moneda'>;
  onIrACotizador?: () => void;
  onCargarDemoComercial?: () => Promise<{
    clientesAgregados: number;
    contactosAgregados: number;
    oportunidadesAgregadas: number;
    actividadesAgregadas: number;
  }>;
  initialSubVista?: SubVistaComercial;
  initialSoloVencimientos?: boolean;
  initialOportunidadId?: string | null;
  initialNavToken?: number;
}

const ETIQUETA_ACTIVIDAD: Record<TipoActividadComercial, string> = {
  llamada: 'Llamada',
  visita: 'Visita',
  correo: 'Correo',
  mensaje: 'Mensaje',
  reunion: 'Reunión',
};

const PREFERENCIA_LABEL: Record<PreferenciaContacto, string> = {
  telefono: 'Teléfono',
  correo: 'Correo',
  whatsapp: 'WhatsApp',
};

export const ComercialPipelineView: React.FC<ComercialPipelineViewProps> = ({
  empresaId,
  rol,
  usuarioActualId,
  moneda = 'RD$',
  clientes,
  contactos,
  oportunidades,
  actividades,
  proyectos,
  serviciosCatalogo,
  usuarios,
  membresias,
  configuracion,
  onCrearClienteConContactos,
  onAgregarContactoCliente,
  onActualizarContactoCliente,
  onCrearOportunidad,
  onActualizarOportunidad,
  onTransicionarOportunidad,
  onSaltarVisitaTecnica,
  onToggleDocumentoLicitacion,
  onRegistrarActividad,
  onImportarCsvContactos,
  onIrAProyecto,
  empresa,
  onIrACotizador,
  onCargarDemoComercial,
  initialSubVista,
  initialSoloVencimientos,
  initialOportunidadId,
  initialNavToken,
}) => {
  const hoyIso = obtenerFechaHoyAST();
  const reglasComerciales = useMemo(
    () => obtenerReglasComercialesVigentes(configuracion, hoyIso),
    [configuracion, hoyIso]
  );

  const [subVista, setSubVista] = useState<SubVistaComercial>(initialSubVista ?? 'pipeline');
  const [busqueda, setBusqueda] = useState('');
  const [filtroResponsable, setFiltroResponsable] = useState<string>('ALL');
  const [filtroTipo, setFiltroTipo] = useState<'ALL' | TipoOportunidad>('ALL');
  const [soloVencimientos, setSoloVencimientos] = useState(Boolean(initialSoloVencimientos));
  const [soloEstancadas, setSoloEstancadas] = useState(false);
  const [soloSinSeguimiento, setSoloSinSeguimiento] = useState(false);

  const [draggedOppId, setDraggedOppId] = useState<string | null>(null);
  const [dragOverEtapa, setDragOverEtapa] = useState<EtapaOportunidad | null>(null);

  const [avisoError, setAvisoError] = useState<string | null>(null);
  const [avisoOk, setAvisoOk] = useState<string | null>(null);
  const [cargandoDemo, setCargandoDemo] = useState(false);

  // Modales
  const [oportunidadDetalleId, setOportunidadDetalleId] = useState<string | null>(
    initialOportunidadId ?? null
  );

  useEffect(() => {
    if (!initialNavToken) return;
    if (initialSubVista) setSubVista(initialSubVista);
    if (typeof initialSoloVencimientos === 'boolean') {
      setSoloVencimientos(initialSoloVencimientos);
    }
    if (initialOportunidadId) {
      setOportunidadDetalleId(initialOportunidadId);
    }
  }, [initialNavToken, initialSubVista, initialSoloVencimientos, initialOportunidadId]);
  const [mostrarAltaRapida, setMostrarAltaRapida] = useState(false);
  const [mostrarImportCsv, setMostrarImportCsv] = useState(false);
  const [mostrarNuevoClienteModal, setMostrarNuevoClienteModal] = useState(false);
  const [clienteParaNuevoContacto, setClienteParaNuevoContacto] = useState<Cliente | null>(null);

  // Modal de transición con requisitos (perdida, desierta, ganada por excepción)
  const [transicionModal, setTransicionModal] = useState<{
    oportunidad: Oportunidad;
    nuevaEtapa: EtapaOportunidad;
  } | null>(null);
  const [motivoTransicion, setMotivoTransicion] = useState('');

  const notifyOk = (msg: string) => {
    setAvisoError(null);
    setAvisoOk(msg);
    setTimeout(() => setAvisoOk((p) => (p === msg ? null : p)), 4500);
  };

  const usuariosComerciales = useMemo(() => {
    const allowedIds = new Set(
      membresias
        .filter((m) => m.activo && (m.rol === 'admin' || m.rol === 'coordinador'))
        .map((m) => m.usuarioId)
    );
    return usuarios.filter((u) => allowedIds.has(u.id));
  }, [usuarios, membresias]);

  const clientePorId = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);
  const usuarioPorId = useMemo(() => new Map(usuarios.map((u) => [u.id, u])), [usuarios]);
  const proyectoPorId = useMemo(() => new Map(proyectos.map((p) => [p.id, p])), [proyectos]);

  const alertasComerciales = useMemo(
    () =>
      calcularAlertasComerciales({
        empresaId,
        oportunidades,
        actividades,
        clientes,
        contactos,
        configuracion,
        hoyIso,
      }),
    [empresaId, oportunidades, actividades, clientes, contactos, configuracion, hoyIso]
  );

  const oportunidadesFiltradas = useMemo(() => {
    return oportunidades.filter((op) => {
      if (filtroResponsable !== 'ALL' && op.responsableUsuarioId !== filtroResponsable) {
        return false;
      }
      if (filtroTipo !== 'ALL' && op.tipo !== filtroTipo) {
        return false;
      }
      if (soloVencimientos) {
        const limite = op.datosLicitacion?.fechaLimiteOfertas;
        if (!limite || ETAPAS_CERRADAS_OPORTUNIDAD.includes(op.etapa)) return false;
        const dias = calcularDiasEntreIso(hoyIso, limite);
        if (dias > reglasComerciales.diasAntelacionRecordatorio) return false;
      }
      if (soloEstancadas && !esOportunidadEstancada(op, actividades, reglasComerciales, hoyIso)) {
        return false;
      }
      if (soloSinSeguimiento) {
        const tieneAct = actividades.some((a) => a.oportunidadId === op.id);
        if (tieneAct || ETAPAS_CERRADAS_OPORTUNIDAD.includes(op.etapa)) return false;
      }
      if (busqueda.trim()) {
        const cli = clientePorId.get(op.clienteId);
        const ok =
          coincideBusquedaFlexible(op.titulo ?? '', busqueda) ||
          coincideBusquedaFlexible(cli?.nombre ?? '', busqueda) ||
          coincideBusquedaFlexible(cli?.rnc ?? '', busqueda) ||
          coincideBusquedaFlexible(op.datosLicitacion?.numeroProceso ?? '', busqueda);
        if (!ok) return false;
      }
      return true;
    });
  }, [
    oportunidades,
    filtroResponsable,
    filtroTipo,
    soloVencimientos,
    soloEstancadas,
    soloSinSeguimiento,
    busqueda,
    hoyIso,
    reglasComerciales,
    actividades,
    clientePorId,
  ]);

  const kpis = useMemo(() => {
    const activas = oportunidades.filter((o) => !ETAPAS_CERRADAS_OPORTUNIDAD.includes(o.etapa));
    const montoActivo = activas.reduce((acc, o) => acc + o.valorEstimadoRD, 0);
    const ganadas = oportunidades.filter((o) => o.etapa === 'ganada');
    const montoGanado = ganadas.reduce((acc, o) => acc + o.valorEstimadoRD, 0);
    const estancadasCount = activas.filter((o) =>
      esOportunidadEstancada(o, actividades, reglasComerciales, hoyIso)
    ).length;
    return {
      activasCount: activas.length,
      montoActivo,
      ganadasCount: ganadas.length,
      montoGanado,
      estancadasCount,
    };
  }, [oportunidades, actividades, reglasComerciales, hoyIso]);

  const licitacionesOrdenadas = useMemo(() => {
    return oportunidades
      .filter((o) => Boolean(o.datosLicitacion))
      .sort((a, b) => {
        const fa = a.datosLicitacion?.fechaLimiteOfertas ?? '9999-12-31';
        const fb = b.datosLicitacion?.fechaLimiteOfertas ?? '9999-12-31';
        return fa.localeCompare(fb);
      });
  }, [oportunidades]);

  const oportunidadDetalle = useMemo(
    () => oportunidades.find((o) => o.id === oportunidadDetalleId) ?? null,
    [oportunidades, oportunidadDetalleId]
  );

  // Intento de cambio de etapa desde DnD (Desktop) o <select> (Móvil)
  const solicitarCambioEtapa = async (op: Oportunidad, nuevaEtapa: EtapaOportunidad) => {
    if (op.etapa === nuevaEtapa) return;
    setAvisoError(null);
    const check = puedeTransicionarEtapa(op, nuevaEtapa);
    if (!check.permitido) {
      setAvisoError(
        check.error ||
          `No se permite pasar de "${ETIQUETAS_ETAPA_OPORTUNIDAD[op.etapa]}" a "${ETIQUETAS_ETAPA_OPORTUNIDAD[nuevaEtapa]}".`
      );
      return;
    }

    if (nuevaEtapa === 'perdida' || nuevaEtapa === 'desierta') {
      setMotivoTransicion('');
      setTransicionModal({ oportunidad: op, nuevaEtapa });
      return;
    }

    if (nuevaEtapa === 'ganada') {
      const checkGanar = puedeGanarOportunidad({
        oportunidad: op,
        rol,
        configuracion,
        motivoExcepcionAdmin: op.excepcionSinCotizacionMotivo,
      });
      if (!checkGanar.permitido) {
        if (!op.cotizacionAprobada && op.contratoFirmado && puedeGanarSinCotizacion(rol)) {
          setMotivoTransicion(op.excepcionSinCotizacionMotivo ?? '');
          setTransicionModal({ oportunidad: op, nuevaEtapa: 'ganada' });
          return;
        }
        setAvisoError(
          checkGanar.error ||
            'Para ganar la oportunidad requiere cotización aprobada o contrato firmado.'
        );
        setOportunidadDetalleId(op.id);
        return;
      }
      try {
        const res = await onTransicionarOportunidad({
          oportunidadId: op.id,
          nuevaEtapa: 'ganada',
          motivoExcepcionAdmin: op.excepcionSinCotizacionMotivo,
        });
        notifyOk(
          res.proyectoCreado
            ? `Oportunidad ganada. Proyecto creado: ${res.proyectoCreado.codigoContrato}.`
            : 'Oportunidad marcada como Ganada.'
        );
      } catch (err: unknown) {
        setAvisoError(err instanceof Error ? err.message : 'No se pudo ganar la oportunidad.');
      }
      return;
    }

    try {
      await onTransicionarOportunidad({
        oportunidadId: op.id,
        nuevaEtapa,
      });
      notifyOk(`Etapa actualizada a ${ETIQUETAS_ETAPA_OPORTUNIDAD[nuevaEtapa]}.`);
    } catch (err: unknown) {
      setAvisoError(err instanceof Error ? err.message : 'No se pudo mover la oportunidad.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.024em] text-[#0F2942]">
            <SplitText text="Comercial y Licitaciones" delay={18} duration={0.4} fromY={10} />
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Pipeline de oportunidades públicas y privadas, checklist de pliegos y cartera de contactos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onCargarDemoComercial && (
            <button
              type="button"
              disabled={cargandoDemo}
              onClick={async () => {
                setAvisoError(null);
                setAvisoOk(null);
                setCargandoDemo(true);
                try {
                  const res = await onCargarDemoComercial();
                  if (
                    res.oportunidadesAgregadas === 0 &&
                    res.clientesAgregados === 0 &&
                    res.contactosAgregados === 0
                  ) {
                    setAvisoOk('Los datos demo comerciales ya están cargados en el tablero.');
                  } else {
                    setAvisoOk(
                      `Datos demo cargados: ${res.oportunidadesAgregadas} oportunidad(es), ${res.clientesAgregados} cliente(s) y ${res.contactosAgregados} contacto(s).`
                    );
                  }
                } catch (err) {
                  setAvisoError(
                    err instanceof Error ? err.message : 'No se pudieron cargar los datos demo.'
                  );
                } finally {
                  setCargandoDemo(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F2942]/[0.1] bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-[#FAFAFC] transition-colors whitespace-nowrap min-h-[42px] disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#0284C7]" />
              {cargandoDemo ? 'Cargando...' : 'Cargar demo'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMostrarImportCsv(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0F2942]/[0.1] bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-[#FAFAFC] transition-colors whitespace-nowrap min-h-[42px]"
          >
            <Upload className="h-3.5 w-3.5 text-[#0284C7]" />
            Importar CSV
          </button>
          <button
            type="button"
            onClick={() => setMostrarAltaRapida(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0284C7] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0369A1] transition-colors whitespace-nowrap min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            Alta rápida
          </button>
        </div>
      </div>

      {/* Resumen numérico y sub-vistas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-4">
          <div className="text-xs text-[#475569]">En gestión activa</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-semibold text-[#0F2942] tabular-nums">
              {kpis.activasCount}
            </span>
            <span className="font-mono text-xs font-semibold text-[#0284C7] tabular-nums">
              {formatRD(kpis.montoActivo, moneda)}
            </span>
          </div>
        </div>
        <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-4">
          <div className="text-xs text-[#475569]">Ganadas</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-xl font-semibold text-[#15803D] tabular-nums">
              {kpis.ganadasCount}
            </span>
            <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums">
              {formatRD(kpis.montoGanado, moneda)}
            </span>
          </div>
        </div>
        <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-4">
          <div className="text-xs text-[#475569]">Estancadas (&ge;{reglasComerciales.diasEstancamiento}d)</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#B45309] tabular-nums">
            {kpis.estancadasCount}
          </div>
        </div>
        <div className="rounded-[18px] border border-[#0F2942]/[0.08] bg-white p-4">
          <div className="text-xs text-[#475569]">Alertas activas</div>
          <div className="mt-1 font-mono text-xl font-semibold text-[#0F2942] tabular-nums">
            {alertasComerciales.length}
          </div>
        </div>
      </div>

      {/* Selector de sub-vista */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/70">
          {(
            [
              { id: 'pipeline', label: 'Pipeline Kanban' },
              { id: 'licitaciones', label: `Licitaciones (${licitacionesOrdenadas.length})` },
              { id: 'clientes', label: `Clientes y Contactos (${clientes.length})` },
            ] as Array<{ id: SubVistaComercial; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubVista(tab.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                subVista === tab.id
                  ? 'bg-white text-[#0F2942] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F2942]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-xs text-slate-500">
          Plazos legales sujetos a validación Ley 340-06 / DGCP
        </span>
      </div>

      {avisoError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{avisoError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAvisoError(null)}
            className="text-rose-700 hover:text-rose-950"
            aria-label="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {avisoOk && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{avisoOk}</span>
          </div>
          <button
            type="button"
            onClick={() => setAvisoOk(null)}
            className="text-emerald-700 hover:text-emerald-950"
            aria-label="Cerrar confirmación"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* SUB-VISTA 1: PIPELINE KANBAN (Desktop DnD + Mobile lista por etapa) */}
      {subVista === 'pipeline' && (
        <div className="space-y-4">
          {/* Filtros */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar cliente, título o proceso..."
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] pl-8 pr-3 py-2 text-xs text-[#0F2942] min-h-[40px] focus:border-[#0284C7] focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={filtroResponsable}
              onChange={(e) => setFiltroResponsable(e.target.value)}
              aria-label="Filtrar por responsable"
              className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-[#0F2942] min-h-[40px]"
            >
              <option value="ALL">Todos los responsables</option>
              {usuariosComerciales.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre}
                </option>
              ))}
            </select>

            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value as 'ALL' | TipoOportunidad)}
              aria-label="Filtrar por tipo de oportunidad"
              className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-[#0F2942] min-h-[40px]"
            >
              <option value="ALL">Pública y Privada</option>
              <option value="publica">Solo licitación pública</option>
              <option value="privada">Solo privada</option>
            </select>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSoloVencimientos((v) => !v)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                  soloVencimientos
                    ? 'border-[#0284C7] bg-[#0F2942] text-white'
                    : 'border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]'
                }`}
              >
                Vencimientos próximos
              </button>
              <button
                type="button"
                onClick={() => setSoloEstancadas((v) => !v)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                  soloEstancadas
                    ? 'border-[#B45309] bg-amber-600 text-white'
                    : 'border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]'
                }`}
              >
                Estancadas
              </button>
              <button
                type="button"
                onClick={() => setSoloSinSeguimiento((v) => !v)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                  soloSinSeguimiento
                    ? 'border-[#0284C7] bg-[#0284C7] text-white'
                    : 'border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]'
                }`}
              >
                Sin seguimiento
              </button>
            </div>
          </div>

          {oportunidadesFiltradas.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 px-4 text-center space-y-3">
              <Filter className="h-7 w-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-[#0F2942]">
                No hay oportunidades que coincidan con los filtros actuales.
              </p>
              <button
                type="button"
                onClick={() => {
                  setBusqueda('');
                  setFiltroResponsable('ALL');
                  setFiltroTipo('ALL');
                  setSoloVencimientos(false);
                  setSoloEstancadas(false);
                  setSoloSinSeguimiento(false);
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
              >
                Limpiar filtros
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Kanban con drag & drop */}
              <div className="hidden md:flex gap-3.5 overflow-x-auto pb-4 items-start">
                {ETAPAS_OPORTUNIDAD.map((etapa) => {
                  const items = oportunidadesFiltradas.filter((o) => o.etapa === etapa);
                  const totalCol = items.reduce((s, o) => s + o.valorEstimadoRD, 0);
                  const isDropTarget = dragOverEtapa === etapa;

                  return (
                    <section
                      key={etapa}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverEtapa !== etapa) setDragOverEtapa(etapa);
                      }}
                      onDragLeave={() => {
                        if (dragOverEtapa === etapa) setDragOverEtapa(null);
                      }}
                      onDrop={async (e) => {
                        e.preventDefault();
                        const oppId = e.dataTransfer.getData('text/plain') || draggedOppId;
                        setDragOverEtapa(null);
                        setDraggedOppId(null);
                        if (!oppId) return;
                        const op = oportunidades.find((x) => x.id === oppId);
                        if (op) {
                          await solicitarCambioEtapa(op, etapa);
                        }
                      }}
                      className={`w-[272px] shrink-0 rounded-2xl border p-3 transition-colors ${
                        isDropTarget
                          ? 'border-[#0284C7] bg-sky-50/70'
                          : 'border-slate-200/90 bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-200/80">
                        <div className="min-w-0">
                          <h3 className="text-xs font-bold text-[#0F2942] truncate">
                            {ETIQUETAS_ETAPA_OPORTUNIDAD[etapa]}
                          </h3>
                          <div className="font-mono text-[11px] text-[#475569] tabular-nums">
                            {items.length} · {formatRD(totalCol, moneda)}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5 min-h-[120px]">
                        {items.map((op) => {
                          const cliente = clientePorId.get(op.clienteId);
                          const resp = usuarioPorId.get(op.responsableUsuarioId);
                          const diasSinMov = calcularDiasSinMovimiento(op, actividades, hoyIso);
                          const estancada = esOportunidadEstancada(
                            op,
                            actividades,
                            reglasComerciales,
                            hoyIso
                          );
                          const limiteLic = op.datosLicitacion?.fechaLimiteOfertas;
                          const diasLimite = limiteLic
                            ? calcularDiasEntreIso(hoyIso, limiteLic)
                            : null;
                          const proyecto = op.proyectoId ? proyectoPorId.get(op.proyectoId) : undefined;

                          return (
                            <article
                              key={op.id}
                              draggable
                              onDragStart={(e) => {
                                setDraggedOppId(op.id);
                                e.dataTransfer.setData('text/plain', op.id);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={() => {
                                setDraggedOppId(null);
                                setDragOverEtapa(null);
                              }}
                              onClick={() => setOportunidadDetalleId(op.id)}
                              className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3 space-y-2 hover:border-[#0284C7] transition-colors"
                            >
                              <div className="text-[11px] text-[#475569] flex items-center justify-between gap-2">
                                <span className="truncate font-medium">
                                  {op.tipo === 'publica' ? 'Licitación pública' : 'Privada'}
                                </span>
                                <span
                                  className={`font-mono tabular-nums shrink-0 ${
                                    estancada ? 'text-[#B45309] font-semibold' : 'text-slate-500'
                                  }`}
                                >
                                  {diasSinMov}d sin mov.
                                </span>
                              </div>

                              <div>
                                <div className="text-xs font-bold text-[#0F2942] leading-snug line-clamp-2">
                                  {op.titulo || cliente?.nombre || 'Oportunidad'}
                                </div>
                                <div className="text-[11px] text-[#475569] truncate mt-0.5">
                                  {cliente?.nombre ?? 'Cliente'}
                                </div>
                              </div>

                              <div className="font-mono text-xs font-bold text-[#0F2942] tabular-nums">
                                {formatRD(op.valorEstimadoRD, moneda)}
                              </div>

                              {limiteLic && (
                                <div
                                  className={`text-[11px] font-medium tabular-nums flex items-center gap-1 ${
                                    diasLimite !== null && diasLimite <= 3
                                      ? 'text-[#DC2626]'
                                      : 'text-[#0284C7]'
                                  }`}
                                >
                                  <CalendarClock className="h-3 w-3 shrink-0" />
                                  <span>
                                    Límite ofertas: {limiteLic}
                                    {diasLimite !== null ? ` (${diasLimite}d)` : ''}
                                  </span>
                                </div>
                              )}

                              <div className="pt-1.5 border-t border-slate-100 text-[11px] text-[#475569] space-y-0.5">
                                <div className="truncate">
                                  Resp.: <span className="font-medium text-[#0F2942]">{resp?.nombre.split(' ')[0] ?? 'Equipo'}</span>
                                </div>
                                <div className="truncate text-slate-600">
                                  Próx.: {op.proximaAccion || 'Sin definir'}
                                </div>
                              </div>

                              {proyecto && (
                                <div className="pt-1 text-[11px] font-mono font-semibold text-[#15803D]">
                                  Proyecto: {proyecto.codigoContrato}
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>

              {/* Mobile Lista agrupada por etapa (sin drag & drop, selector táctil >=44px) */}
              <div className="md:hidden space-y-4">
                {ETAPAS_OPORTUNIDAD.map((etapa) => {
                  const items = oportunidadesFiltradas.filter((o) => o.etapa === etapa);
                  if (items.length === 0) return null;
                  const transicionesValidas = TRANSICIONES_PERMITIDAS_OPORTUNIDAD[etapa].filter(
                    (dest) => dest !== 'desierta'
                  );

                  return (
                    <div
                      key={etapa}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <h3 className="text-sm font-bold text-[#0F2942]">
                          {ETIQUETAS_ETAPA_OPORTUNIDAD[etapa]}
                        </h3>
                        <span className="font-mono text-xs text-[#475569] tabular-nums">
                          {items.length}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {items.map((op) => {
                          const cliente = clientePorId.get(op.clienteId);
                          const resp = usuarioPorId.get(op.responsableUsuarioId);
                          const diasSinMov = calcularDiasSinMovimiento(op, actividades, hoyIso);
                          const opcionesCambio = TRANSICIONES_PERMITIDAS_OPORTUNIDAD[op.etapa].filter(
                            (dest) =>
                              (dest !== 'desierta' || op.tipo === 'publica') &&
                              (dest !== 'adjudicada' || op.tipo === 'publica')
                          );
                          void transicionesValidas;

                          return (
                            <div
                              key={op.id}
                              className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setOportunidadDetalleId(op.id)}
                                  className="text-left min-w-0 flex-1"
                                >
                                  <div className="text-sm font-bold text-[#0F2942] leading-snug">
                                    {op.titulo || cliente?.nombre}
                                  </div>
                                  <div className="text-xs text-[#475569] mt-0.5">
                                    {cliente?.nombre} · {op.tipo === 'publica' ? 'Pública' : 'Privada'}
                                  </div>
                                </button>
                                <div className="font-mono text-sm font-bold text-[#0F2942] tabular-nums shrink-0">
                                  {formatRD(op.valorEstimadoRD, moneda)}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                                <span>{resp?.nombre ?? 'Responsable'}</span>
                                <span className="font-mono tabular-nums">{diasSinMov}d sin mov.</span>
                              </div>

                              <div className="flex items-center gap-2 pt-1">
                                <select
                                  aria-label={`Mover etapa de ${op.titulo || cliente?.nombre}`}
                                  value={op.etapa}
                                  onChange={(e) =>
                                    solicitarCambioEtapa(op, e.target.value as EtapaOportunidad)
                                  }
                                  disabled={opcionesCambio.length === 0}
                                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] disabled:opacity-60"
                                >
                                  <option value={op.etapa}>
                                    Etapa: {ETIQUETAS_ETAPA_OPORTUNIDAD[op.etapa]}
                                  </option>
                                  {opcionesCambio.map((dest) => (
                                    <option key={dest} value={dest}>
                                      Mover a → {ETIQUETAS_ETAPA_OPORTUNIDAD[dest]}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => setOportunidadDetalleId(op.id)}
                                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#0284C7]"
                                >
                                  Abrir
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* SUB-VISTA 2: LICITACIONES (Checklist + Fechas límite) */}
      {subVista === 'licitaciones' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            Lista de documentos de ejemplo marcada <strong>EJEMPLO – PENDIENTE DE CONFIRMAR</strong>.
            Sujeta a validación legal conforme a la Ley 340-06 y DGCP.
          </div>

          {licitacionesOrdenadas.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 px-4 text-center text-sm text-slate-600">
              No hay procesos de licitación registrados todavía.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {licitacionesOrdenadas.map((op) => {
                const lic = op.datosLicitacion!;
                const cli = clientePorId.get(op.clienteId);
                const entregados = lic.documentosRequeridos.filter((d) => d.entregado).length;
                const totalDocs = lic.documentosRequeridos.length;
                const diasRestantes = calcularDiasEntreIso(hoyIso, lic.fechaLimiteOfertas);

                return (
                  <div
                    key={op.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-mono text-[#0284C7] font-semibold">
                          {lic.numeroProceso || 'Sin número'} ·{' '}
                          {op.tipo === 'publica' ? 'Pública' : 'Privada formal'}
                        </div>
                        <h3 className="text-base font-bold text-[#0F2942] mt-0.5">
                          {op.titulo || cli?.nombre}
                        </h3>
                        <p className="text-xs text-[#475569] mt-0.5">
                          Convoca: {lic.entidadConvocante || cli?.nombre}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOportunidadDetalleId(op.id)}
                        className="shrink-0 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
                      >
                        Detalle
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 py-2.5 text-xs tabular-nums">
                      <div>
                        <span className="text-[#475569]">Fecha límite ofertas: </span>
                        <span
                          className={`font-mono font-bold ${
                            diasRestantes < 0
                              ? 'text-[#DC2626]'
                              : diasRestantes <= reglasComerciales.diasAntelacionRecordatorio
                              ? 'text-[#B45309]'
                              : 'text-[#0F2942]'
                          }`}
                        >
                          {lic.fechaLimiteOfertas} ({diasRestantes >= 0 ? `en ${diasRestantes}d` : `vencida ${Math.abs(diasRestantes)}d`})
                        </span>
                      </div>
                      <div className="font-mono font-semibold text-[#0F2942]">
                        Docs: {entregados}/{totalDocs}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {lic.documentosRequeridos.map((doc, idx) => (
                        <label
                          key={`${op.id}-doc-${idx}`}
                          className="flex items-start gap-2.5 rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2 text-xs cursor-pointer hover:bg-slate-100/70"
                        >
                          <input
                            type="checkbox"
                            checked={doc.entregado}
                            onChange={() =>
                              onToggleDocumentoLicitacion({
                                oportunidadId: op.id,
                                indiceDocumento: idx,
                              })
                            }
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0284C7]"
                          />
                          <span
                            className={
                              doc.entregado ? 'line-through text-slate-400' : 'text-[#0F2942]'
                            }
                          >
                            {doc.nombre}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-VISTA 3: CLIENTES Y MÚLTIPLES CONTACTOS */}
      {subVista === 'clientes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar cliente por nombre o RNC..."
                className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-[#0F2942] min-h-[40px]"
              />
            </div>
            <button
              type="button"
              onClick={() => setMostrarNuevoClienteModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[40px]"
            >
              <Building2 className="h-3.5 w-3.5" />
              Nuevo cliente con contactos
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {clientes
              .filter(
                (c) =>
                  !busqueda.trim() ||
                  coincideBusquedaFlexible(c.nombre, busqueda) ||
                  coincideBusquedaFlexible(c.rnc, busqueda)
              )
              .map((cliente) => {
                const delCliente = contactos
                  .filter((ct) => ct.clienteId === cliente.id)
                  .sort((a, b) => Number(b.esPrincipal) - Number(a.esPrincipal));
                const principal = obtenerContactoPrincipalCliente(cliente, contactos);

                return (
                  <div
                    key={cliente.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#0F2942] truncate">
                          {cliente.nombre}
                        </h3>
                        <p className="font-mono text-xs text-[#0284C7] tabular-nums">
                          RNC {cliente.rnc || 'N/A'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setClienteParaNuevoContacto(cliente)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 shrink-0"
                      >
                        <UserPlus className="h-3.5 w-3.5 text-[#0284C7]" />
                        Agregar contacto
                      </button>
                    </div>

                    {delCliente.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8FAFC] p-3 text-xs text-[#475569]">
                        Respaldo solo lectura: {principal.nombre}
                        {principal.telefono ? ` · ${principal.telefono}` : ''}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
                        {delCliente.map((ct) => (
                          <div
                            key={ct.id}
                            className="p-3 bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[#0F2942] flex flex-wrap items-center gap-2">
                                <span className="truncate">{ct.nombre}</span>
                                {ct.esPrincipal && (
                                  <span className="text-[11px] font-bold text-[#0284C7]">
                                    Principal
                                  </span>
                                )}
                                {ct.contactoPendiente &&
                                  !ct.telefono &&
                                  !ct.correo &&
                                  !ct.whatsapp && (
                                    <span className="text-[11px] font-bold text-amber-700">
                                      Contacto pendiente
                                    </span>
                                  )}
                              </div>
                              <div className="text-[11px] text-[#475569]">
                                {ct.cargo} · Prefiere {PREFERENCIA_LABEL[ct.preferenciaContacto]}
                              </div>
                              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600 font-mono">
                                {ct.telefono && <span>Tel: {ct.telefono}</span>}
                                {ct.whatsapp && <span>WA: {ct.whatsapp}</span>}
                                {ct.correo && <span>{ct.correo}</span>}
                              </div>
                            </div>

                            {!ct.esPrincipal && (
                              <button
                                type="button"
                                onClick={() =>
                                  onActualizarContactoCliente({ ...ct, esPrincipal: true })
                                }
                                className="self-start sm:self-center text-[11px] font-semibold text-[#0284C7] hover:text-[#0F2942] whitespace-nowrap"
                              >
                                Hacer principal
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* MODAL DETALLE DE OPORTUNIDAD */}
      {oportunidadDetalle && (
        <OportunidadDetalleModal
          oportunidad={oportunidadDetalle}
          rol={rol}
          moneda={moneda}
          cliente={clientePorId.get(oportunidadDetalle.clienteId)}
          contactosCliente={contactos.filter((c) => c.clienteId === oportunidadDetalle.clienteId)}
          actividades={actividades.filter((a) => a.oportunidadId === oportunidadDetalle.id)}
          proyectoVinculado={
            oportunidadDetalle.proyectoId
              ? proyectoPorId.get(oportunidadDetalle.proyectoId)
              : undefined
          }
          configuracion={configuracion}
          correoHabilitado={reglasComerciales.recordatoriosCorreoHabilitados}
          onClose={() => setOportunidadDetalleId(null)}
          onActualizarOportunidad={onActualizarOportunidad}
          onTransicionar={(etapa, extra) =>
            onTransicionarOportunidad({
              oportunidadId: oportunidadDetalle.id,
              nuevaEtapa: etapa,
              ...extra,
            })
          }
          onSaltarVisita={async () => {
            await onSaltarVisitaTecnica({ oportunidadId: oportunidadDetalle.id });
            notifyOk('Visita técnica omitida sin datos incompletos.');
          }}
          onToggleDoc={(idx) =>
            onToggleDocumentoLicitacion({
              oportunidadId: oportunidadDetalle.id,
              indiceDocumento: idx,
            })
          }
          onRegistrarActividad={(act) =>
            onRegistrarActividad({
              oportunidadId: oportunidadDetalle.id,
              ...act,
            })
          }
          onIrAProyecto={onIrAProyecto}
          empresa={empresa}
          responsableNombre={usuarioPorId.get(oportunidadDetalle.responsableUsuarioId)?.nombre}
          serviciosCatalogo={serviciosCatalogo}
          onIrACotizador={onIrACotizador}
        />
      )}

      {/* MODAL TRANSICIÓN CON MOTIVO (PERDIDA / DESIERTA / EXCEPCIÓN ADMIN GANADA) */}
      {transicionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const payload =
                  transicionModal.nuevaEtapa === 'ganada'
                    ? { motivoExcepcionAdmin: motivoTransicion }
                    : { motivoPerdida: motivoTransicion };
                const res = await onTransicionarOportunidad({
                  oportunidadId: transicionModal.oportunidad.id,
                  nuevaEtapa: transicionModal.nuevaEtapa,
                  ...payload,
                });
                setTransicionModal(null);
                setMotivoTransicion('');
                notifyOk(
                  res.proyectoCreado
                    ? `Oportunidad ganada. Proyecto creado: ${res.proyectoCreado.codigoContrato}.`
                    : `Oportunidad movida a ${ETIQUETAS_ETAPA_OPORTUNIDAD[transicionModal.nuevaEtapa]}.`
                );
              } catch (err: unknown) {
                setAvisoError(
                  err instanceof Error ? err.message : 'No se pudo completar la transición.'
                );
              }
            }}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-[#0F2942]">
                Confirmar paso a {ETIQUETAS_ETAPA_OPORTUNIDAD[transicionModal.nuevaEtapa]}
              </h3>
              <button
                type="button"
                onClick={() => setTransicionModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[#475569]">
              {transicionModal.nuevaEtapa === 'ganada'
                ? 'Excepción solo Admin: ganando con contrato firmado sin cotización aprobada. Quedará registrado en el historial de auditoría.'
                : transicionModal.nuevaEtapa === 'desierta'
                ? 'Solo aplica a licitaciones públicas (término pendiente de validación DGCP). Indica el motivo obligatorio.'
                : 'Indica el motivo obligatorio por el cual se marca esta oportunidad como perdida.'}
            </p>

            <label className="block text-xs">
              <span className="font-semibold text-[#0F2942]">Motivo obligatorio</span>
              <textarea
                required
                minLength={3}
                rows={3}
                value={motivoTransicion}
                onChange={(e) => setMotivoTransicion(e.target.value)}
                placeholder="Describe el motivo..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-[#0284C7] focus:outline-none"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransicionModal(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7]"
              >
                Confirmar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL ALTA RÁPIDA + PEGAR FIRMA O CORREO */}
      {mostrarAltaRapida && (
        <AltaRapidaOportunidadModal
          clientes={clientes}
          contactos={contactos}
          serviciosCatalogo={serviciosCatalogo}
          responsableDefaultId={usuarioActualId}
          configuracion={configuracion}
          hoyIso={hoyIso}
          onClose={() => setMostrarAltaRapida(false)}
          onCrearClienteConContactos={onCrearClienteConContactos}
          onCrearOportunidad={onCrearOportunidad}
          onSuccess={(msg) => {
            setMostrarAltaRapida(false);
            notifyOk(msg);
          }}
        />
      )}

      {/* MODAL NUEVO CLIENTE CON CONTACTOS (UNIFICADO AJUSTE 1) */}
      {mostrarNuevoClienteModal && (
        <NuevoClienteConContactosModal
          onClose={() => setMostrarNuevoClienteModal(false)}
          onGuardar={async (payload) => {
            await onCrearClienteConContactos(payload);
            setMostrarNuevoClienteModal(false);
            notifyOk('Cliente y contacto principal registrados.');
          }}
        />
      )}

      {/* MODAL AGREGAR CONTACTO A CLIENTE EXISTENTE */}
      {clienteParaNuevoContacto && (
        <AgregarContactoModal
          cliente={clienteParaNuevoContacto}
          onClose={() => setClienteParaNuevoContacto(null)}
          onGuardar={async (contacto) => {
            await onAgregarContactoCliente({
              clienteId: clienteParaNuevoContacto.id,
              contacto,
            });
            setClienteParaNuevoContacto(null);
            notifyOk('Contacto agregado al cliente.');
          }}
        />
      )}

      {/* MODAL IMPORTAR CSV CLIENTES Y CONTACTOS CON VISTA PREVIA */}
      {mostrarImportCsv && (
        <ImportCsvContactosModal
          clientes={clientes}
          contactos={contactos}
          onClose={() => setMostrarImportCsv(false)}
          onConfirmar={async (items) => {
            const res = await onImportarCsvContactos(items);
            setMostrarImportCsv(false);
            notifyOk(
              `CSV importado: ${res.clientesCreados} cliente(s) nuevo(s) y ${res.contactosCreados} contacto(s).`
            );
          }}
        />
      )}
    </div>
  );
};

// ============================================================================
// Subcomponentes Modales
// ============================================================================

const AltaRapidaOportunidadModal: React.FC<{
  clientes: Cliente[];
  contactos: Contacto[];
  serviciosCatalogo: ServicioCatalogoVigente[];
  responsableDefaultId: string;
  configuracion: ConfiguracionEmpresa;
  hoyIso: string;
  onClose: () => void;
  onCrearClienteConContactos: (
    datos: Omit<CrearClienteConContactosInput, 'empresaId'>
  ) => Promise<{ cliente: Cliente; contactos: Contacto[]; contactoPrincipal: Contacto }>;
  onCrearOportunidad: (
    datos: Omit<Oportunidad, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'>
  ) => Promise<Oportunidad>;
  onSuccess: (msg: string) => void;
}> = ({
  clientes,
  contactos,
  serviciosCatalogo,
  responsableDefaultId,
  configuracion,
  hoyIso,
  onClose,
  onCrearClienteConContactos,
  onCrearOportunidad,
  onSuccess,
}) => {
  const activos = serviciosCatalogo.filter((s) => s.activo);
  const [clienteQuery, setClienteQuery] = useState('');
  const [clienteRnc, setClienteRnc] = useState('');
  const [clienteExistenteId, setClienteExistenteId] = useState<string | null>(null);
  const [servicioCodigo, setServicioCodigo] = useState(activos[0]?.codigo ?? 'deslinde');
  const [tipo, setTipo] = useState<TipoOportunidad>('publica');
  const [titulo, setTitulo] = useState('');
  const [valorRD, setValorRD] = useState(String(activos[0]?.precioBaseRD ?? 125000));

  const [contactoNombre, setContactoNombre] = useState('');
  const [contactoCargo, setContactoCargo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [whatsapp, setWhatsapp] = useState('');

  const [firmaTexto, setFirmaTexto] = useState('');
  const [firmaPreview, setFirmaPreview] = useState<ReturnType<typeof parsearFirmaOCorreo> | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sugerencias = useMemo(
    () => (clienteExistenteId ? [] : sugerirClienteExistente(clienteQuery, clientes)),
    [clienteQuery, clientes, clienteExistenteId]
  );

  const seleccionarExistente = (c: Cliente) => {
    setClienteExistenteId(c.id);
    setClienteQuery(c.nombre);
    setClienteRnc(c.rnc);
    const principal = obtenerContactoPrincipalCliente(c, contactos);
    if (principal.nombre && principal.nombre !== 'Sin contacto registrado') {
      setContactoNombre(principal.nombre);
      setContactoCargo(principal.cargo ?? '');
      setTelefono(principal.telefono ?? '');
      setCorreo(principal.correo ?? '');
      setWhatsapp(principal.whatsapp ?? '');
    }
  };

  const handleParseFirma = () => {
    const parsed = parsearFirmaOCorreo(firmaTexto);
    setFirmaPreview(parsed);
  };

  const confirmarFirmaPreview = () => {
    if (!firmaPreview) return;
    if (firmaPreview.nombre) setContactoNombre(firmaPreview.nombre);
    if (firmaPreview.cargo) setContactoCargo(firmaPreview.cargo);
    if (firmaPreview.telefono) setTelefono(firmaPreview.telefono);
    if (firmaPreview.correo) setCorreo(firmaPreview.correo);
    if (firmaPreview.whatsapp) setWhatsapp(firmaPreview.whatsapp);
    if (!clienteQuery.trim() && firmaPreview.empresa) setClienteQuery(firmaPreview.empresa);
    setFirmaPreview(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const valid = validarCamposAltaRapida({
      clienteNombre: clienteQuery,
      servicioCodigo,
      contactoNombre,
      telefono,
      correo,
      whatsapp,
    });
    if (!valid.valido) {
      setError(valid.error || 'Revisa los campos obligatorios.');
      return;
    }

    setSubmitting(true);
    try {
      let clienteIdFinal = clienteExistenteId;
      let contactoIdFinal = '';

      if (clienteIdFinal) {
        const cli = clientes.find((c) => c.id === clienteIdFinal);
        const principal = obtenerContactoPrincipalCliente(cli, contactos);
        contactoIdFinal = principal.contactoId ?? '';
      } else {
        if (!clienteRnc.trim()) {
          setError('El RNC es obligatorio para registrar un cliente nuevo.');
          setSubmitting(false);
          return;
        }
        const creado = await onCrearClienteConContactos({
          nombre: clienteQuery,
          rnc: clienteRnc,
          contactos: [
            {
              nombre: contactoNombre,
              cargo: contactoCargo || 'Contacto principal',
              telefono,
              correo,
              whatsapp,
              esPrincipal: true,
            },
          ],
        });
        clienteIdFinal = creado.cliente.id;
        contactoIdFinal = creado.contactoPrincipal.id;
      }

      const docsIniciales =
        tipo === 'publica'
          ? crearDocumentosLicitacionIniciales('publica', configuracion, hoyIso)
          : undefined;

      await onCrearOportunidad({
        clienteId: clienteIdFinal,
        contactoId: contactoIdFinal,
        tipo,
        etapa: 'prospecto',
        titulo:
          titulo.trim() ||
          `${serviciosCatalogo.find((s) => s.codigo === servicioCodigo)?.nombre ?? 'Servicio'} — ${clienteQuery.trim()}`,
        servicioCodigo,
        valorEstimadoRD: Number(valorRD) || 0,
        responsableUsuarioId: responsableDefaultId,
        proximaAccion: 'Realizar contacto inicial',
        fechaProximaAccion: hoyIso,
        ...(docsIniciales
          ? {
              datosLicitacion: {
                entidadConvocante: clienteQuery.trim(),
                numeroProceso: 'PENDIENTE',
                fechaLimiteOfertas: hoyIso,
                documentosRequeridos: docsIniciales,
              },
            }
          : {}),
      });

      onSuccess('Oportunidad registrada en Prospecto.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la oportunidad.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 my-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0F2942]">Alta rápida de oportunidad</h3>
            <p className="text-xs text-[#475569]">
              Solo exige cliente, servicio y contacto principal con un medio de contacto.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        {/* Pegar firma o correo */}
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0F2942] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#0284C7]" />
              Pegar firma o correo (opcional)
            </span>
            <button
              type="button"
              onClick={handleParseFirma}
              disabled={!firmaTexto.trim()}
              className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] hover:bg-slate-50 disabled:opacity-50"
            >
              Analizar firma
            </button>
          </div>
          <textarea
            rows={2}
            value={firmaTexto}
            onChange={(e) => setFirmaTexto(e.target.value)}
            placeholder="Pega aquí la firma del correo (ej. Ing. Ana López · Gerente · 809-555-0123 · ana@empresa.do)"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          {firmaPreview && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 text-xs space-y-1.5">
              <div className="font-semibold text-[#0F2942]">
                Vista previa detectada (confirma para rellenar):
              </div>
              <div className="text-[11px] text-[#475569] flex flex-wrap gap-x-3 gap-y-0.5">
                {firmaPreview.nombre && <span>Nombre: {firmaPreview.nombre}</span>}
                {firmaPreview.cargo && <span>Cargo: {firmaPreview.cargo}</span>}
                {firmaPreview.telefono && <span>Tel: {firmaPreview.telefono}</span>}
                {firmaPreview.whatsapp && <span>WA: {firmaPreview.whatsapp}</span>}
                {firmaPreview.correo && <span>Correo: {firmaPreview.correo}</span>}
                {firmaPreview.empresa && <span>Empresa: {firmaPreview.empresa}</span>}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={confirmarFirmaPreview}
                  className="rounded-lg bg-[#0F2942] px-3 py-1 text-[11px] font-semibold text-white"
                >
                  Confirmar y rellenar
                </button>
                <button
                  type="button"
                  onClick={() => setFirmaPreview(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] text-slate-600"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2 relative">
            <label className="block">
              <span className="font-semibold text-[#0F2942]">Cliente *</span>
              <input
                type="text"
                required
                value={clienteQuery}
                onChange={(e) => {
                  setClienteQuery(e.target.value);
                  setClienteExistenteId(null);
                }}
                placeholder="Escribe para buscar existente o crear nuevo..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </label>
            {clienteExistenteId && (
              <span className="mt-1 inline-block text-[11px] font-semibold text-[#15803D]">
                Asociado a cliente existente (no se duplicará)
              </span>
            )}
            {sugerencias.length > 0 && (
              <div className="mt-1 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
                {sugerencias.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => seleccionarExistente(s)}
                    className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-[#0F2942]">{s.nombre}</span>
                    <span className="font-mono text-[11px] text-slate-500">{s.rnc}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {!clienteExistenteId && (
            <label className="block">
              <span className="font-semibold text-[#0F2942]">RNC cliente nuevo *</span>
              <input
                type="text"
                required
                value={clienteRnc}
                onChange={(e) => setClienteRnc(e.target.value)}
                placeholder="Ej. 1-31-45892-1"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
            </label>
          )}

          <label className="block">
            <span className="font-semibold text-[#0F2942]">Servicio del catálogo *</span>
            <select
              value={servicioCodigo}
              onChange={(e) => {
                setServicioCodigo(e.target.value);
                const srv = activos.find((s) => s.codigo === e.target.value);
                if (srv) setValorRD(String(srv.precioBaseRD));
              }}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
            >
              {activos.map((s) => (
                <option key={s.codigo} value={s.codigo}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="font-semibold text-[#0F2942]">Tipo</span>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoOportunidad)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
            >
              <option value="publica">Licitación pública</option>
              <option value="privada">Oportunidad privada</option>
            </select>
          </label>

          <label className="block">
            <span className="font-semibold text-[#0F2942]">Valor estimado (RD$)</span>
            <input
              type="number"
              min={0}
              value={valorRD}
              onChange={(e) => setValorRD(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono tabular-nums"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="font-semibold text-[#0F2942]">Título de oportunidad (opcional)</span>
            <input
              type="text"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Si se deja vacío se genera desde servicio y cliente"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-[#0F2942]">Contacto principal *</span>
            <input
              type="text"
              required
              value={contactoNombre}
              onChange={(e) => setContactoNombre(e.target.value)}
              placeholder="Nombre completo"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-[#0F2942]">Cargo</span>
            <input
              type="text"
              value={contactoCargo}
              onChange={(e) => setContactoCargo(e.target.value)}
              placeholder="Ej. Gerente de Ingeniería"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-[#0F2942]">Teléfono</span>
            <input
              type="text"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              placeholder="809-555-0000"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-[#0F2942]">Correo electrónico</span>
            <input
              type="email"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              placeholder="contacto@cliente.do"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="font-semibold text-[#0F2942]">WhatsApp</span>
            <input
              type="text"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="809-555-0000 (al menos un medio requerido)"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
          >
            {submitting ? 'Guardando...' : 'Crear en Prospecto'}
          </button>
        </div>
      </form>
    </div>
  );
};

const OportunidadDetalleModal: React.FC<{
  oportunidad: Oportunidad;
  rol: RolEmpresa;
  moneda: string;
  cliente?: Cliente;
  contactosCliente: Contacto[];
  actividades: ActividadComercial[];
  proyectoVinculado?: Proyecto;
  configuracion: ConfiguracionEmpresa;
  correoHabilitado: boolean;
  onClose: () => void;
  onActualizarOportunidad: (op: Oportunidad) => Promise<Oportunidad>;
  onTransicionar: (
    etapa: EtapaOportunidad,
    extra?: { motivoPerdida?: string; motivoExcepcionAdmin?: string }
  ) => Promise<{
    oportunidad: Oportunidad;
    proyectoCreado?: Proyecto;
    alertaFormalizacionVencida?: boolean;
  }>;
  onSaltarVisita: () => Promise<void>;
  onToggleDoc: (idx: number) => Promise<Oportunidad>;
  onRegistrarActividad: (act: {
    tipo: TipoActividadComercial;
    fecha?: string;
    resultado: string;
  }) => Promise<ActividadComercial>;
  onIrAProyecto?: (proyectoId: string) => void;
  empresa?: Pick<Empresa, 'nombre' | 'rnc' | 'telefono' | 'direccionBase' | 'moneda'>;
  responsableNombre?: string;
  serviciosCatalogo?: ServicioCatalogoVigente[];
  onIrACotizador?: () => void;
}> = ({
  oportunidad,
  rol,
  moneda,
  cliente,
  contactosCliente,
  actividades,
  proyectoVinculado,
  configuracion,
  correoHabilitado,
  onClose,
  onActualizarOportunidad,
  onTransicionar,
  onSaltarVisita,
  onToggleDoc,
  onRegistrarActividad,
  onIrAProyecto,
  empresa,
  responsableNombre,
  serviciosCatalogo = [],
  onIrACotizador,
}) => {
  const [actTipo, setActTipo] = useState<TipoActividadComercial>('llamada');
  const [actResultado, setActResultado] = useState('');
  const [fechaFirma, setFechaFirma] = useState(oportunidad.contratoFirmado?.fechaFirma ?? '');
  const [docContrato, setDocContrato] = useState(
    oportunidad.contratoFirmado?.documentoAdjunto ?? ''
  );
  const [plazoDias, setPlazoDias] = useState(
    String(
      oportunidad.contratoFirmado?.plazoFormalizarCotizacionDias ??
        obtenerReglasComercialesVigentes(configuracion).plazoFormalizarCotizacionPorTipo[
          oportunidad.tipo
        ]
    )
  );
  const [motivoExcepcion, setMotivoExcepcion] = useState(
    oportunidad.excepcionSinCotizacionMotivo ?? ''
  );
  const [fechaAdjudicacion, setFechaAdjudicacion] = useState(
    oportunidad.datosLicitacion?.fechaAdjudicacion ?? ''
  );
  const [motivoCierre, setMotivoCierre] = useState('');
  const [incluirItbisPdf, setIncluirItbisPdf] = useState(true);
  const [validezPdfDias, setValidezPdfDias] = useState('30');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const contactoActual =
    contactosCliente.find((c) => c.id === oportunidad.contactoId) ?? contactosCliente[0];

  const handleGuardarContrato = async () => {
    setError(null);
    try {
      const plazoDefaultTipo =
        obtenerReglasComercialesVigentes(configuracion).plazoFormalizarCotizacionPorTipo[
          oportunidad.tipo
        ];
      await onActualizarOportunidad({
        ...oportunidad,
        contratoFirmado: {
          fechaFirma,
          documentoAdjunto: docContrato.trim(),
          plazoFormalizarCotizacionDias: Number(plazoDias) || plazoDefaultTipo,
        },
      });
      setFeedback('Datos de contrato firmado guardados.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error guardando contrato.');
    }
  };

  const handleToggleCotizacion = async () => {
    setError(null);
    await onActualizarOportunidad({
      ...oportunidad,
      cotizacionAprobada: !oportunidad.cotizacionAprobada,
    });
    setFeedback(
      !oportunidad.cotizacionAprobada
        ? 'Cotización marcada como aprobada.'
        : 'Cotización marcada como pendiente.'
    );
  };

  const handleProbarCorreo = () => {
    setError(null);
    if (!contactoActual) {
      setError('Esta oportunidad no tiene contacto asignado.');
      return;
    }
    const res = enviarRecordatorioCorreo({
      contacto: contactoActual,
      oportunidad,
      asunto: `Seguimiento: ${oportunidad.titulo || cliente?.nombre}`,
      cuerpo: `Próxima acción: ${oportunidad.proximaAccion}`,
      habilitado: correoHabilitado,
    });
    setFeedback(res.motivo);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 my-auto max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs text-[#0284C7] font-semibold">
              {ETIQUETAS_ETAPA_OPORTUNIDAD[oportunidad.etapa]} ·{' '}
              {oportunidad.tipo === 'publica' ? 'Licitación pública' : 'Oportunidad privada'}
            </div>
            <h3 className="text-lg font-bold text-[#0F2942] mt-0.5">
              {oportunidad.titulo || cliente?.nombre}
            </h3>
            <p className="text-xs text-[#475569]">
              {cliente?.nombre} (RNC {cliente?.rnc || 'N/A'}) ·{' '}
              <span className="font-mono font-semibold text-[#0F2942]">
                {formatRD(oportunidad.valorEstimadoRD, moneda)}
              </span>
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}
        {feedback && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-[#0F2942]">
            {feedback}
          </div>
        )}

        {/* Proyecto generado */}
        {proyectoVinculado && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-bold text-emerald-900">
                Proyecto generado: {proyectoVinculado.codigoContrato}
              </div>
              <div className="text-emerald-800">{proyectoVinculado.nombre}</div>
            </div>
            {onIrAProyecto && (
              <button
                type="button"
                onClick={() => onIrAProyecto(proyectoVinculado.id)}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
              >
                Ver proyecto
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Contacto y recordatorio */}
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-semibold text-[#0F2942]">
              Contacto: {contactoActual?.nombre ?? 'Sin contacto'} ({contactoActual?.cargo ?? '—'})
            </div>
            <div className="text-[#475569] mt-0.5 font-mono">
              {contactoActual?.telefono ? `Tel: ${contactoActual.telefono} ` : ''}
              {contactoActual?.correo ? `· ${contactoActual.correo}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={handleProbarCorreo}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 shrink-0"
          >
            <Mail className="h-3.5 w-3.5 text-[#0284C7]" />
            Enviar recordatorio correo
          </button>
        </div>

        {/* Cotización Formal PDF */}
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-3.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[#0F2942]">Cotización formal en PDF</div>
              <div className="text-[#475569]">
                Exporta la propuesta comercial con datos del cliente{oportunidad.datosLicitacion ? ' y licitación' : ''}.
              </div>
            </div>
            <div className="text-right font-mono font-bold text-[#0F2942]">
              {formatRD(
                incluirItbisPdf
                  ? oportunidad.valorEstimadoRD * 1.18
                  : oportunidad.valorEstimadoRD,
                moneda
              )}
              <div className="text-[10px] font-normal text-[#475569]">
                {incluirItbisPdf ? 'Incluye 18% ITBIS' : 'Subtotal exento / sin ITBIS'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-[#0F2942]">
                <input
                  type="checkbox"
                  checked={incluirItbisPdf}
                  onChange={(e) => setIncluirItbisPdf(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Incluir ITBIS (18%)
              </label>
              <label className="inline-flex items-center gap-1.5 text-[#475569]">
                Validez (días):
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={validezPdfDias}
                  onChange={(e) => setValidezPdfDias(e.target.value)}
                  className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-mono text-[#0F2942]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onIrACotizador && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onIrACotizador();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
                >
                  <Calculator className="h-3.5 w-3.5 text-[#0284C7]" />
                  Calculadora KMZ
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const res = generarPdfCotizacionOportunidad({
                    oportunidad,
                    empresa: empresa ?? {
                      nombre: 'AIA Services',
                      rnc: '131-00000-0',
                      direccionBase: 'Santo Domingo, RD',
                      moneda,
                    },
                    cliente,
                    contacto: contactoActual,
                    responsableNombre,
                    serviciosCatalogo,
                    incluirItbis: incluirItbisPdf,
                    validezDias: Number(validezPdfDias) || 30,
                  });
                  setFeedback(`Cotización formal descargada: ${res.fileName}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7]"
              >
                <FileDown className="h-3.5 w-3.5" />
                Descargar Cotización PDF
              </button>
            </div>
          </div>
        </div>

        {/* Visita técnica opcional + Cotización / Contrato */}
        {!ETAPAS_CERRADAS_OPORTUNIDAD.includes(oportunidad.etapa) && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#0F2942]">Condiciones de avance y cierre</span>
              {(oportunidad.etapa === 'contacto_inicial' ||
                oportunidad.etapa === 'visita_tecnica') && (
                <button
                  type="button"
                  onClick={onSaltarVisita}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 font-semibold text-[#0284C7] hover:bg-sky-50"
                >
                  Omitir visita técnica
                </button>
              )}
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(oportunidad.cotizacionAprobada)}
                onChange={handleToggleCotizacion}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span className="font-semibold text-[#0F2942]">
                Cotización aprobada por el cliente
              </span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
              <label className="block">
                <span className="text-slate-600 font-semibold">Fecha firma contrato</span>
                <input
                  type="date"
                  value={fechaFirma}
                  onChange={(e) => setFechaFirma(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="text-slate-600 font-semibold">Referencia adjunto</span>
                <input
                  type="text"
                  value={docContrato}
                  onChange={(e) => setDocContrato(e.target.value)}
                  placeholder="Contrato_firmado.pdf"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5"
                />
              </label>
              <label className="block">
                <span className="text-slate-600 font-semibold">Plazo formalizar (días)</span>
                <input
                  type="number"
                  min={1}
                  value={plazoDias}
                  onChange={(e) => setPlazoDias(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleGuardarContrato}
                className="rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-[#0F2942] hover:bg-slate-50"
              >
                Guardar contrato firmado
              </button>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await onTransicionar('ganada', {
                        motivoExcepcionAdmin: motivoExcepcion,
                      });
                      setFeedback('Oportunidad marcada como Ganada y proyecto generado.');
                    } catch (err: unknown) {
                      setError(
                        err instanceof Error ? err.message : 'No se pudo ganar la oportunidad.'
                      );
                    }
                  }}
                  className="rounded-xl bg-[#15803D] px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-800"
                >
                  Marcar Ganada
                </button>
              </div>
            </div>

            {!oportunidad.cotizacionAprobada && puedeGanarSinCotizacion(rol) && (
              <label className="block pt-1">
                <span className="text-amber-800 font-semibold">
                  Motivo excepción Admin (requerido para ganar con contrato sin cotización aprobada)
                </span>
                <input
                  type="text"
                  value={motivoExcepcion}
                  onChange={(e) => setMotivoExcepcion(e.target.value)}
                  placeholder="Ej. Contrato marco urgente firmado por cliente"
                  className="mt-1 w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-1.5"
                />
              </label>
            )}

            {/* Cierre negativo rápido */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={motivoCierre}
                onChange={(e) => setMotivoCierre(e.target.value)}
                placeholder="Motivo si se declara Perdida o Desierta..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5"
              />
              <button
                type="button"
                onClick={async () => {
                  setError(null);
                  try {
                    await onTransicionar('perdida', { motivoPerdida: motivoCierre });
                    setFeedback('Oportunidad marcada como Perdida.');
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : 'Error marcando pérdida.');
                  }
                }}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800"
              >
                Perdida
              </button>
              {oportunidad.tipo === 'publica' && (
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await onTransicionar('desierta', { motivoPerdida: motivoCierre });
                      setFeedback('Licitación declarada Desierta.');
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Error declarando desierta.');
                    }
                  }}
                  className="rounded-xl border border-slate-300 bg-slate-100 px-3 py-1.5 font-semibold text-slate-800"
                >
                  Desierta
                </button>
              )}
            </div>
          </div>
        )}

        {/* Documentos de licitación si aplica */}
        {oportunidad.datosLicitacion && (
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-[#0F2942] flex items-center gap-1.5">
              <FileCheck2 className="h-4 w-4 text-[#0284C7]" />
              Documentos de licitación ({oportunidad.datosLicitacion.numeroProceso})
            </div>
            {oportunidad.tipo === 'publica' && (
              <div className="flex flex-col sm:flex-row sm:items-end gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs">
                <label className="flex-1">
                  <span className="font-semibold text-slate-700">
                    Fecha de adjudicación (requerida para pasar a Adjudicada)
                  </span>
                  <input
                    type="date"
                    value={fechaAdjudicacion}
                    onChange={(e) => setFechaAdjudicacion(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await onActualizarOportunidad({
                        ...oportunidad,
                        datosLicitacion: {
                          ...oportunidad.datosLicitacion!,
                          fechaAdjudicacion: fechaAdjudicacion.trim() || undefined,
                        },
                      });
                      setFeedback('Fecha de adjudicación actualizada.');
                    } catch (err: unknown) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : 'No se pudo guardar la fecha de adjudicación.'
                      );
                    }
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-[#0F2942] hover:bg-slate-50 shrink-0"
                >
                  Guardar fecha
                </button>
              </div>
            )}
            <div className="space-y-1.5">
              {oportunidad.datosLicitacion.documentosRequeridos.map((d, idx) => (
                <label
                  key={idx}
                  className="flex items-start gap-2 rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={d.entregado}
                    onChange={() => onToggleDoc(idx)}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span className={d.entregado ? 'line-through text-slate-400' : 'text-[#0F2942]'}>
                    {d.nombre}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Historial y nueva actividad */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <div className="text-xs font-bold text-[#0F2942] flex items-center gap-1.5">
            <MessageSquare className="h-4 w-4 text-[#0284C7]" />
            Actividades de seguimiento ({actividades.length})
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!actResultado.trim()) return;
              await onRegistrarActividad({ tipo: actTipo, resultado: actResultado });
              setActResultado('');
              setFeedback('Actividad registrada.');
            }}
            className="flex flex-col sm:flex-row gap-2 text-xs"
          >
            <select
              value={actTipo}
              onChange={(e) => setActTipo(e.target.value as TipoActividadComercial)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
              {(Object.keys(ETIQUETA_ACTIVIDAD) as TipoActividadComercial[]).map((k) => (
                <option key={k} value={k}>
                  {ETIQUETA_ACTIVIDAD[k]}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={actResultado}
              onChange={(e) => setActResultado(e.target.value)}
              placeholder="Resultado de la llamada, visita o correo..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#0284C7]"
            >
              Registrar
            </button>
          </form>

          {actividades.length > 0 && (
            <div className="space-y-2 max-h-44 overflow-y-auto">
              {actividades.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#475569]">
                    <span className="font-semibold text-[#0F2942]">
                      {ETIQUETA_ACTIVIDAD[a.tipo]} · {a.autorNombre ?? 'Equipo'}
                    </span>
                    <span className="font-mono">{a.fecha}</span>
                  </div>
                  <p className="text-[#0F2942] mt-0.5">{a.resultado}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const NuevoClienteConContactosModal: React.FC<{
  onClose: () => void;
  onGuardar: (datos: Omit<CrearClienteConContactosInput, 'empresaId'>) => Promise<void>;
}> = ({ onClose, onGuardar }) => {
  const [nombre, setNombre] = useState('');
  const [rnc, setRnc] = useState('');
  const [cNombre, setCNombre] = useState('');
  const [cCargo, setCCargo] = useState('');
  const [cTel, setCTel] = useState('');
  const [cCorreo, setCCorreo] = useState('');
  const [cWhatsapp, setCWhatsapp] = useState('');
  const [cPref, setCPref] = useState<PreferenciaContacto>('telefono');
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await onGuardar({
              nombre,
              rnc,
              contactos: [
                {
                  nombre: cNombre,
                  cargo: cCargo || 'Contacto principal',
                  telefono: cTel,
                  correo: cCorreo,
                  whatsapp: cWhatsapp,
                  preferenciaContacto: cPref,
                  esPrincipal: true,
                },
              ],
            });
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'No se pudo registrar el cliente.');
          }
        }}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5 text-xs"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#0F2942]">Nuevo cliente y contacto principal</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
            {error}
          </div>
        )}
        <input
          type="text"
          required
          placeholder="Razón social *"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        <input
          type="text"
          required
          placeholder="RNC *"
          value={rnc}
          onChange={(e) => setRnc(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
        />
        <input
          type="text"
          required
          placeholder="Nombre contacto principal *"
          value={cNombre}
          onChange={(e) => setCNombre(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        <input
          type="text"
          placeholder="Cargo (ej. Director de Proyectos)"
          value={cCargo}
          onChange={(e) => setCCargo(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            placeholder="Teléfono"
            value={cTel}
            onChange={(e) => setCTel(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
          <input
            type="text"
            placeholder="WhatsApp"
            value={cWhatsapp}
            onChange={(e) => setCWhatsapp(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
        </div>
        <input
          type="email"
          placeholder="Correo electrónico"
          value={cCorreo}
          onChange={(e) => setCCorreo(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        <select
          value={cPref}
          onChange={(e) => setCPref(e.target.value as PreferenciaContacto)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
        >
          <option value="telefono">Preferencia: Teléfono</option>
          <option value="correo">Preferencia: Correo</option>
          <option value="whatsapp">Preferencia: WhatsApp</option>
        </select>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#0284C7]"
          >
            Guardar cliente
          </button>
        </div>
      </form>
    </div>
  );
};

const AgregarContactoModal: React.FC<{
  cliente: Cliente;
  onClose: () => void;
  onGuardar: (contacto: ContactoInput) => Promise<void>;
}> = ({ cliente, onClose, onGuardar }) => {
  const [nombre, setNombre] = useState('');
  const [cargo, setCargo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [preferencia, setPreferencia] = useState<PreferenciaContacto>('telefono');
  const [esPrincipal, setEsPrincipal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await onGuardar({
              nombre,
              cargo,
              telefono,
              correo,
              whatsapp,
              preferenciaContacto: preferencia,
              esPrincipal,
            });
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'No se pudo agregar el contacto.');
          }
        }}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#0F2942]">Agregar contacto</h3>
            <p className="text-[#475569]">{cliente.nombre}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
            {error}
          </div>
        )}
        <input
          type="text"
          required
          placeholder="Nombre completo *"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        <input
          type="text"
          placeholder="Cargo"
          value={cargo}
          onChange={(e) => setCargo(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            placeholder="Teléfono"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
          <input
            type="text"
            placeholder="WhatsApp"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
        </div>
        <input
          type="email"
          placeholder="Correo electrónico"
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2"
        />
        <select
          value={preferencia}
          onChange={(e) => setPreferencia(e.target.value as PreferenciaContacto)}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 bg-white"
        >
          <option value="telefono">Preferencia: Teléfono</option>
          <option value="correo">Preferencia: Correo</option>
          <option value="whatsapp">Preferencia: WhatsApp</option>
        </select>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={esPrincipal}
            onChange={(e) => setEsPrincipal(e.target.checked)}
          />
          <span className="font-semibold text-[#0F2942]">Establecer como contacto principal</span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#0284C7]"
          >
            Guardar contacto
          </button>
        </div>
      </form>
    </div>
  );
};

const ImportCsvContactosModal: React.FC<{
  clientes: Cliente[];
  contactos: Contacto[];
  onClose: () => void;
  onConfirmar: (items: CsvContactoPreviewItem[]) => Promise<void>;
}> = ({ clientes, contactos, onClose, onConfirmar }) => {
  const [csvText, setCsvText] = useState(
    'Cliente,RNC,Contacto,Cargo,Telefono,Correo,Whatsapp,Preferencia\nConstructora Norte SRL,131-55210-1,Ing. Pedro Núñez,Gerente,809-555-2211,pnunez@norte.do,,correo'
  );
  const [duplicadosIncluidosIds, setDuplicadosIncluidosIds] = useState<Set<number>>(new Set());

  const preview = useMemo(
    () =>
      previsualizarImportacionCsvContactos({
        csvText,
        clientesExistentes: clientes,
        contactosExistentes: contactos,
      }),
    [csvText, clientes, contactos]
  );

  const duplicadosIncluidos = useMemo(
    () => preview.duplicados.filter((d) => duplicadosIncluidosIds.has(d.rowNumber)),
    [preview.duplicados, duplicadosIncluidosIds]
  );

  const itemsAImportar = useMemo(
    () => [...preview.validos, ...duplicadosIncluidos],
    [preview.validos, duplicadosIncluidos]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs my-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#0F2942]">
              Importar clientes y contactos desde CSV
            </h3>
            <p className="text-[#475569]">
              Revisa la vista previa antes de confirmar. Las filas con errores se omiten y los duplicados se omiten por defecto.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const txt = await file.text();
            setCsvText(txt);
            setDuplicadosIncluidosIds(new Set());
          }}
          className="block w-full text-xs text-slate-600"
        />

        <textarea
          rows={5}
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            setDuplicadosIncluidosIds(new Set());
          }}
          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-[11px]"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="font-bold text-emerald-900">
              Válidos para importar: {preview.validos.length}
            </div>
            <ul className="mt-1 space-y-1 text-[11px] text-emerald-800 max-h-28 overflow-y-auto">
              {preview.validos.map((v) => (
                <li key={v.rowNumber}>
                  #{v.rowNumber}: {v.clienteNombre} · {v.contactoNombre} (
                  {v.esClienteExistente ? 'asocia existente' : 'cliente nuevo'}
                  {v.contactoPendiente ? ' · contacto pendiente' : ''})
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
            <div className="font-bold text-rose-900">
              Filas con error (omitidas): {preview.errores.length}
            </div>
            <ul className="mt-1 space-y-1 text-[11px] text-rose-800 max-h-28 overflow-y-auto">
              {preview.errores.map((er) => (
                <li key={er.rowNumber}>
                  #{er.rowNumber}: {er.error}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {preview.advertencias.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 space-y-1">
            <div className="font-bold text-amber-900">
              Advertencias — contacto pendiente ({preview.advertencias.length})
            </div>
            <ul className="space-y-1 text-[11px] text-amber-900 max-h-24 overflow-y-auto">
              {preview.advertencias.map((adv) => (
                <li key={`pend-${adv.rowNumber}`}>
                  #{adv.rowNumber}: {adv.clienteNombre} · {adv.contactoNombre} —{' '}
                  {adv.advertenciaPendiente}
                </li>
              ))}
            </ul>
          </div>
        )}

        {preview.duplicados.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 space-y-1.5">
            <div className="font-bold text-amber-900">
              Advertencias de duplicados ({preview.duplicados.length})
            </div>
            <ul className="space-y-1.5 text-[11px] text-amber-900 max-h-32 overflow-y-auto">
              {preview.duplicados.map((d) => {
                const omitido = !duplicadosIncluidosIds.has(d.rowNumber);
                return (
                  <li
                    key={`dup-${d.rowNumber}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5 border border-amber-100"
                  >
                    <span>
                      #{d.rowNumber}: {d.clienteNombre} · {d.contactoNombre} —{' '}
                      {d.advertenciaDuplicado}
                    </span>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-amber-900 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={omitido}
                        onChange={(e) => {
                          setDuplicadosIncluidosIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.delete(d.rowNumber);
                            else next.add(d.rowNumber);
                            return next;
                          });
                        }}
                        className="h-3.5 w-3.5 rounded border-amber-300"
                      />
                      Omitir duplicado
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={itemsAImportar.length === 0}
            onClick={() => onConfirmar(itemsAImportar)}
            className="rounded-xl bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
          >
            Confirmar importación ({itemsAImportar.length})
          </button>
        </div>
      </div>
    </div>
  );
};
