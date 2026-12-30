import React, { useEffect, useState } from 'react';
import { SplitText } from './reactbits/SplitText';
import {
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Download,
  FlaskConical,
  HelpCircle,
  Layers,
  Plus,
  Receipt,
  RefreshCw,
  Satellite,
  Save,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import {
  SIRIUS_EMBLEM_SRC,
  SIRIUS_WORDMARK_SRC,
  SiriusEmblem,
  SiriusWordmark,
} from './SiriusLogo';
import { generarPdfGuiaUsoPorRol } from '../utils/guiaRolesPdf';
import {
  AVISO_USO_COMERCIAL_GEE,
  AVISO_USO_NO_COMERCIAL_GEE,
  CATEGORIAS_VIATICO,
  ETIQUETA_EJEMPLO_CONFIRMAR,
  FUENTES_KM_RENDIMIENTO,
  LIMITE_DIARIO_SATELITE_MAX,
  LIMITE_DIARIO_SATELITE_MIN,
  MONEDAS_SUGERIDAS,
  TIPOS_CUENTA_SATELITE,
  ZONAS_HORARIAS_SUGERIDAS,
  crearFeriadosInicialesRD,
  obtenerCombustiblesVigentes,
  obtenerConfiguracionSateliteVigente,
  obtenerCoordinadoresActivosParaDelegacion,
  obtenerFactoresTerrenoVigentes,
  obtenerFechaHoyAST,
  obtenerReglasComercialesVigentes,
  obtenerReglasViaticosVigentes,
  obtenerRendimientoConfigVigente,
  obtenerServiciosVigentes,
  obtenerTopesViaticoVigentes,
  puedeEditarConfiguracion,
  puedeVerSeccionConfiguracion,
  resolverEtiquetaCargo,
  validarFeriadoOperativo,
} from '../domain';
import type {
  CategoriaViatico,
  ComercialConfigVersion,
  ConceptoDistanciaGps,
  ConfiguracionEmpresa,
  ConfiguracionSateliteVersion,
  Empresa,
  FeriadoOperativo,
  FuenteKmRendimiento,
  MembresiaEmpresa,
  Personal,
  PresetViaticoConfig,
  ReglaRendimientoFlotaVersion,
  ReglasViaticosVersion,
  RolEmpresa,
  SeccionConfiguracion,
  TarifaServicioVersion,
  TerrenoFactorVersion,
  TipoCuentaSatelite,
  TipoFeriadoOperativo,
  Usuario,
  Vehiculo,
} from '../types/domain';
import { formatRD } from '../utils/geodesy';
import { ConfiguracionViewSkeleton } from './Skeletons';

interface ConfiguracionViewProps {
  rol: RolEmpresa;
  usuarioActualId: string;
  empresa: Empresa;
  configuracion: ConfiguracionEmpresa;
  membresias: MembresiaEmpresa[];
  usuarios: Usuario[];
  personal: Personal[];
  vehiculos: Vehiculo[];
  isDemo: boolean;
  isLoading?: boolean;
  seccionInicial?: SeccionConfiguracion;
  onActualizarEmpresa: (empresa: Empresa) => Promise<void>;
  onGuardarMembresiaUsuario: (params: {
    email: string;
    nombre: string;
    rol: RolEmpresa;
    personalId?: string;
    activo: boolean;
  }) => Promise<void>;
  onActualizarAccesoMembresia: (params: {
    usuarioId: string;
    rol: RolEmpresa;
    activo: boolean;
  }) => Promise<void>;
  onEstablecerDelegadoViaticos?: (delegadoUsuarioId?: string | null) => Promise<void>;
  onGuardarCargoConfig: (cargo: { codigo: string; etiqueta: string; activo: boolean }) => Promise<void>;
  onEliminarCargoConfig: (codigo: string) => Promise<void>;
  onCrearTipoCombustible: (params: {
    nombre: string;
    precioGalonRD: number;
    vigenciaDesde: string;
  }) => Promise<void>;
  onAgregarVigenciaCombustible: (params: {
    combustibleId: string;
    precioGalonRD: number;
    vigenciaDesde: string;
    activo?: boolean;
  }) => Promise<void>;
  onCrearServicioCatalogo: (params: {
    codigo: string;
    nombre: string;
    subtitulo: string;
    tarifaInicial: Omit<TarifaServicioVersion, 'version'>;
  }) => Promise<void>;
  onAgregarVigenciaServicio: (params: {
    servicioCodigo: string;
    nombre?: string;
    subtitulo?: string;
    activo?: boolean;
    tarifa: Omit<TarifaServicioVersion, 'version'>;
  }) => Promise<void>;
  onAgregarVigenciaFactoresTerreno: (factores: Omit<TerrenoFactorVersion, 'version'>) => Promise<void>;
  onAgregarVigenciaReglasViaticos: (reglas: Omit<ReglasViaticosVersion, 'version'>) => Promise<void>;
  onAgregarVigenciaTopeViatico?: (params: {
    cargoCodigo: string;
    categoria: CategoriaViatico;
    vigenciaDesde: string;
    montoMaximoPorMisionRD: number;
  }) => Promise<void>;
  onAgregarVigenciaRendimientoFlota?: (
    regla: Omit<ReglaRendimientoFlotaVersion, 'version'>
  ) => Promise<void>;
  onAgregarVigenciaSatelite?: (params: {
    satelite: Omit<ConfiguracionSateliteVersion, 'version'>;
    permitirMismaFecha?: boolean;
  }) => Promise<void>;
  onAgregarVigenciaComercial?: (params: {
    comercial: Omit<ComercialConfigVersion, 'version'>;
    permitirMismaFecha?: boolean;
  }) => Promise<void>;
  onGuardarFeriadosOperativos?: (feriados: FeriadoOperativo[], detalle?: string) => Promise<void>;
  onAbrirTutorial: () => void;
  onReiniciarOnboarding: () => Promise<void>;
}

const SECCIONES_META: Array<{
  id: SeccionConfiguracion;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'empresa', label: 'Empresa', icon: Building2 },
  { id: 'usuarios', label: 'Usuarios y roles', icon: Users },
  { id: 'cargos', label: 'Personal y cargos', icon: ClipboardCheck },
  { id: 'flota', label: 'Flota y combustible', icon: Car },
  { id: 'servicios', label: 'Servicios y terreno', icon: Compass },
  { id: 'comercial', label: 'Comercial', icon: Briefcase },
  { id: 'calendario', label: 'Feriados RD', icon: CalendarDays },
  { id: 'viaticos_reglas', label: 'Reglas de viáticos', icon: Receipt },
  { id: 'viaticos_categorias', label: 'Viáticos por cargo', icon: Layers },
  { id: 'satelite', label: 'Análisis satelital', icon: Satellite },
  { id: 'ensayos', label: 'Ensayos', icon: FlaskConical },
  { id: 'ayuda', label: 'Ayuda y tutorial', icon: HelpCircle },
];

export const ConfiguracionView: React.FC<ConfiguracionViewProps> = ({
  rol,
  usuarioActualId,
  empresa,
  configuracion,
  membresias,
  usuarios,
  personal,
  vehiculos,
  isDemo,
  isLoading = false,
  seccionInicial,
  onActualizarEmpresa,
  onGuardarMembresiaUsuario,
  onActualizarAccesoMembresia,
  onEstablecerDelegadoViaticos,
  onGuardarCargoConfig,
  onEliminarCargoConfig,
  onCrearTipoCombustible,
  onAgregarVigenciaCombustible,
  onCrearServicioCatalogo,
  onAgregarVigenciaServicio,
  onAgregarVigenciaFactoresTerreno,
  onAgregarVigenciaReglasViaticos,
  onAgregarVigenciaTopeViatico,
  onAgregarVigenciaRendimientoFlota,
  onAgregarVigenciaSatelite,
  onAgregarVigenciaComercial,
  onGuardarFeriadosOperativos,
  onAbrirTutorial,
  onReiniciarOnboarding,
}) => {
  const canEdit = puedeEditarConfiguracion(rol);
  const visibles = SECCIONES_META.filter((s) => puedeVerSeccionConfiguracion(rol, s.id));

  const [seccion, setSeccion] = useState<SeccionConfiguracion>(() => {
    if (seccionInicial && puedeVerSeccionConfiguracion(rol, seccionInicial)) {
      return seccionInicial;
    }
    return visibles[0]?.id ?? 'servicios';
  });

  useEffect(() => {
    if (seccionInicial && puedeVerSeccionConfiguracion(rol, seccionInicial)) {
      setSeccion(seccionInicial);
    } else if (!puedeVerSeccionConfiguracion(rol, seccion)) {
      setSeccion(visibles[0]?.id ?? 'servicios');
    }
  }, [seccionInicial, rol]);

  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const notify = (msg: string) => {
    setError(null);
    setOkMsg(msg);
    setTimeout(() => setOkMsg((prev) => (prev === msg ? null : prev)), 4000);
  };

  const handleAction = async (fn: () => Promise<void>, successMessage: string) => {
    setError(null);
    try {
      await fn();
      notify(successMessage);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo aplicar el cambio.');
    }
  };

  // --- Empresa form ---
  const [empNombre, setEmpNombre] = useState(empresa.nombre);
  const [empRnc, setEmpRnc] = useState(empresa.rnc);
  const [empTelefono, setEmpTelefono] = useState(empresa.telefono ?? '');
  const [empDireccion, setEmpDireccion] = useState(empresa.direccionBase);
  const [empZona, setEmpZona] = useState(empresa.zonaHoraria);
  const [empMoneda, setEmpMoneda] = useState(empresa.moneda);

  useEffect(() => {
    setEmpNombre(empresa.nombre);
    setEmpRnc(empresa.rnc);
    setEmpTelefono(empresa.telefono ?? '');
    setEmpDireccion(empresa.direccionBase);
    setEmpZona(empresa.zonaHoraria);
    setEmpMoneda(empresa.moneda);
  }, [empresa]);

  // --- Nuevo usuario ---
  const [usrEmail, setUsrEmail] = useState('');
  const [usrNombre, setUsrNombre] = useState('');
  const [usrRol, setUsrRol] = useState<RolEmpresa>('tecnico');
  const [usrPersonalId, setUsrPersonalId] = useState('');

  // --- Nuevo cargo ---
  const [cargoCodigo, setCargoCodigo] = useState('');
  const [cargoEtiqueta, setCargoEtiqueta] = useState('');
  const [editingCargoCode, setEditingCargoCode] = useState<string | null>(null);
  const [editingCargoEtiqueta, setEditingCargoEtiqueta] = useState('');

  // --- Flota / Combustibles ---
  const hoyIso = obtenerFechaHoyAST();
  const [newFuelNombre, setNewFuelNombre] = useState('');
  const [newFuelPrecio, setNewFuelPrecio] = useState('');
  const [newFuelVigencia, setNewFuelVigencia] = useState(hoyIso);

  const [fuelVigId, setFuelVigId] = useState<string>(configuracion.combustibles[0]?.id ?? '');
  const [fuelVigPrecio, setFuelVigPrecio] = useState('');
  const [fuelVigFecha, setFuelVigFecha] = useState(hoyIso);

  // --- Servicios ---
  const [newSrvCodigo, setNewSrvCodigo] = useState('');
  const [newSrvNombre, setNewSrvNombre] = useState('');
  const [newSrvSubtitulo, setNewSrvSubtitulo] = useState('');
  const [newSrvPrecioBase, setNewSrvPrecioBase] = useState('25000');
  const [newSrvCorredor, setNewSrvCorredor] = useState('0');
  const [newSrvAreaExtra, setNewSrvAreaExtra] = useState('3500');
  const [newSrvUmbralArea, setNewSrvUmbralArea] = useState('10000');
  const [newSrvVigencia, setNewSrvVigencia] = useState(hoyIso);

  const [srvVigCodigo, setSrvVigCodigo] = useState<string>(configuracion.servicios[0]?.codigo ?? '');
  const [srvVigPrecioBase, setSrvVigPrecioBase] = useState('');
  const [srvVigCorredor, setSrvVigCorredor] = useState('');
  const [srvVigAreaExtra, setSrvVigAreaExtra] = useState('');
  const [srvVigUmbralArea, setSrvVigUmbralArea] = useState('');
  const [srvVigFecha, setSrvVigFecha] = useState(hoyIso);

  // --- Terreno ---
  const terrenoVigente = obtenerFactoresTerrenoVigentes(configuracion);
  const [terVigFecha, setTerVigFecha] = useState(hoyIso);
  const [terLlano, setTerLlano] = useState(String(terrenoVigente.Llano));
  const [terOndulado, setTerOndulado] = useState(String(terrenoVigente.Ondulado));
  const [terMontanoso, setTerMontanoso] = useState(String(terrenoVigente.Montañoso));

  // --- Reglas viáticos ---
  const reglasVigente = obtenerReglasViaticosVigentes(configuracion);
  const [rvVigencia, setRvVigencia] = useState(hoyIso);
  const [rvTarifaKm, setRvTarifaKm] = useState(String(reglasVigente.gpsRuta.tarifaPorKmRD));
  const [rvMinKm, setRvMinKm] = useState(String(reglasVigente.gpsRuta.minimoKm));
  const [rvConceptoDist, setRvConceptoDist] = useState<ConceptoDistanciaGps>(
    reglasVigente.gpsRuta.conceptoDistancia
  );
  const [rvDietaUrbana, setRvDietaUrbana] = useState(String(reglasVigente.dietaUrbanaRD));
  const [rvDietaCampo, setRvDietaCampo] = useState(String(reglasVigente.dietaCampoRD));
  const [rvUmbralUrbana, setRvUmbralUrbana] = useState(String(reglasVigente.umbralDistanciaUrbanaKm));
  const [rvHospedaje, setRvHospedaje] = useState(String(reglasVigente.hospedajePorNocheRD));
  const [rvUmbralHospedaje, setRvUmbralHospedaje] = useState(String(reglasVigente.umbralHospedajeKm));
  const [rvKmzPeajeUmbral, setRvKmzPeajeUmbral] = useState(String(reglasVigente.kmzPeajeUmbralKm));
  const [rvKmzPeajeTramo, setRvKmzPeajeTramo] = useState(String(reglasVigente.kmzPeajePorTramo50KmRD));
  const [rvKmzPersonas, setRvKmzPersonas] = useState(String(reglasVigente.kmzPersonasDietaDefault));
  const [rvPeajes, setRvPeajes] = useState({ ...reglasVigente.peajesCorredor });
  const [rvPresets, setRvPresets] = useState<PresetViaticoConfig[]>(
    reglasVigente.presetsRapidos.map((p) => ({ ...p }))
  );

  useEffect(() => {
    setTerLlano(String(terrenoVigente.Llano));
    setTerOndulado(String(terrenoVigente.Ondulado));
    setTerMontanoso(String(terrenoVigente.Montañoso));
  }, [terrenoVigente]);

  useEffect(() => {
    setRvTarifaKm(String(reglasVigente.gpsRuta.tarifaPorKmRD));
    setRvMinKm(String(reglasVigente.gpsRuta.minimoKm));
    setRvConceptoDist(reglasVigente.gpsRuta.conceptoDistancia);
    setRvDietaUrbana(String(reglasVigente.dietaUrbanaRD));
    setRvDietaCampo(String(reglasVigente.dietaCampoRD));
    setRvUmbralUrbana(String(reglasVigente.umbralDistanciaUrbanaKm));
    setRvHospedaje(String(reglasVigente.hospedajePorNocheRD));
    setRvUmbralHospedaje(String(reglasVigente.umbralHospedajeKm));
    setRvKmzPeajeUmbral(String(reglasVigente.kmzPeajeUmbralKm));
    setRvKmzPeajeTramo(String(reglasVigente.kmzPeajePorTramo50KmRD));
    setRvKmzPersonas(String(reglasVigente.kmzPersonasDietaDefault));
    setRvPeajes({ ...reglasVigente.peajesCorredor });
    setRvPresets(reglasVigente.presetsRapidos.map((p) => ({ ...p })));
  }, [reglasVigente]);

  const combustiblesVigentes = obtenerCombustiblesVigentes(configuracion);
  const serviciosVigentes = obtenerServiciosVigentes(configuracion);
  const rendimientoVigente = obtenerRendimientoConfigVigente(configuracion);
  const sateliteVigente = obtenerConfiguracionSateliteVigente(configuracion);
  const comercialVigente = obtenerReglasComercialesVigentes(configuracion);
  const topesVigentes = obtenerTopesViaticoVigentes(configuracion);

  const [rfFuenteKm, setRfFuenteKm] = useState<FuenteKmRendimiento>(rendimientoVigente.fuenteKm);
  const [rfUmbralAlertaPct, setRfUmbralAlertaPct] = useState(
    String(rendimientoVigente.umbralAlertaPct)
  );
  const [rfUmbralCercaniaKm, setRfUmbralCercaniaKm] = useState(
    String(rendimientoVigente.umbralCercaniaRentaKm)
  );
  const [rfVigencia, setRfVigencia] = useState(hoyIso);

  const [satHabilitado, setSatHabilitado] = useState<boolean>(sateliteVigente.habilitado);
  const [satTipoCuenta, setSatTipoCuenta] = useState<TipoCuentaSatelite>(
    sateliteVigente.tipoCuenta
  );
  const [satLimiteDiario, setSatLimiteDiario] = useState<string>(
    String(sateliteVigente.limiteDiarioConsultas)
  );
  const [satVigencia, setSatVigencia] = useState<string>(hoyIso);

  const [comPlazoPublica, setComPlazoPublica] = useState<string>(
    String(comercialVigente.plazoFormalizarCotizacionPorTipo.publica)
  );
  const [comPlazoPrivada, setComPlazoPrivada] = useState<string>(
    String(comercialVigente.plazoFormalizarCotizacionPorTipo.privada)
  );
  const [comDiasEstancamiento, setComDiasEstancamiento] = useState<string>(
    String(comercialVigente.diasEstancamiento)
  );
  const [comDiasAntelacion, setComDiasAntelacion] = useState<string>(
    String(comercialVigente.diasAntelacionRecordatorio)
  );
  const [comUmbralCriticoLic, setComUmbralCriticoLic] = useState<string>(
    String(comercialVigente.umbralCriticoDiasLicitacion ?? 2)
  );
  const [comDocsPublica, setComDocsPublica] = useState<string>(
    comercialVigente.documentosPorTipoLicitacion.publica.join('\n')
  );
  const [comDocsPrivada, setComDocsPrivada] = useState<string>(
    comercialVigente.documentosPorTipoLicitacion.privada.join('\n')
  );
  const [comCorreoHabilitado, setComCorreoHabilitado] = useState<boolean>(
    comercialVigente.recordatoriosCorreoHabilitados
  );
  const [comPrefijoContrato, setComPrefijoContrato] = useState<string>(
    comercialVigente.prefijoContrato ?? 'PRY'
  );
  const [comPctViaticosContrato, setComPctViaticosContrato] = useState<string>(
    String(comercialVigente.porcentajeViaticosContrato ?? 15)
  );
  const [comMinViaticosContrato, setComMinViaticosContrato] = useState<string>(
    String(comercialVigente.minimoViaticosContratoRD ?? 5000)
  );
  const [comVigencia, setComVigencia] = useState<string>(hoyIso);

  useEffect(() => {
    setRfFuenteKm(rendimientoVigente.fuenteKm);
    setRfUmbralAlertaPct(String(rendimientoVigente.umbralAlertaPct));
    setRfUmbralCercaniaKm(String(rendimientoVigente.umbralCercaniaRentaKm));
  }, [rendimientoVigente]);

  useEffect(() => {
    setSatHabilitado(sateliteVigente.habilitado);
    setSatTipoCuenta(sateliteVigente.tipoCuenta);
    setSatLimiteDiario(String(sateliteVigente.limiteDiarioConsultas));
  }, [sateliteVigente]);

  useEffect(() => {
    setComPlazoPublica(String(comercialVigente.plazoFormalizarCotizacionPorTipo.publica));
    setComPlazoPrivada(String(comercialVigente.plazoFormalizarCotizacionPorTipo.privada));
    setComDiasEstancamiento(String(comercialVigente.diasEstancamiento));
    setComDiasAntelacion(String(comercialVigente.diasAntelacionRecordatorio));
    setComUmbralCriticoLic(String(comercialVigente.umbralCriticoDiasLicitacion ?? 2));
    setComDocsPublica(comercialVigente.documentosPorTipoLicitacion.publica.join('\n'));
    setComDocsPrivada(comercialVigente.documentosPorTipoLicitacion.privada.join('\n'));
    setComCorreoHabilitado(comercialVigente.recordatoriosCorreoHabilitados);
    setComPrefijoContrato(comercialVigente.prefijoContrato ?? 'PRY');
    setComPctViaticosContrato(String(comercialVigente.porcentajeViaticosContrato ?? 15));
    setComMinViaticosContrato(String(comercialVigente.minimoViaticosContratoRD ?? 5000));
  }, [comercialVigente]);

  // --- Calendario operativo (Feriados RD) ---
  const feriadosConfig = configuracion.feriados ?? crearFeriadosInicialesRD();
  const [feriadoFecha, setFeriadoFecha] = useState(hoyIso);
  const [feriadoNombre, setFeriadoNombre] = useState('');
  const [feriadoTipo, setFeriadoTipo] = useState<TipoFeriadoOperativo>('inamovible');
  const [feriadoAnioFiltro, setFeriadoAnioFiltro] = useState<string>('ALL');

  const [topeCargo, setTopeCargo] = useState<string>(configuracion.cargos[0]?.codigo ?? 'tecnico');
  const [topeCategoria, setTopeCategoria] = useState<CategoriaViatico>(CATEGORIAS_VIATICO[0]);
  const [topeMonto, setTopeMonto] = useState<string>('2000');
  const [topeVigencia, setTopeVigencia] = useState<string>(hoyIso);

  useEffect(() => {
    const match = topesVigentes.find(
      (t) => t.cargoCodigo === topeCargo && t.categoria === topeCategoria
    );
    if (match) {
      setTopeMonto(String(match.montoMaximoPorMisionRD));
    }
  }, [topeCargo, topeCategoria, configuracion.topesViatico]);

  const selectedSrv =
    configuracion.servicios.find((s) => s.codigo === srvVigCodigo) ?? configuracion.servicios[0];

  useEffect(() => {
    if (!selectedSrv) return;
    const latest = selectedSrv.versiones[selectedSrv.versiones.length - 1];
    if (latest) {
      setSrvVigPrecioBase(String(latest.precioBaseRD));
      setSrvVigCorredor(String(latest.recargoCorredorPorKmRD));
      setSrvVigAreaExtra(String(latest.recargoAreaPorHaExtraRD));
      setSrvVigUmbralArea(String(latest.umbralAreaBaseM2));
    }
  }, [srvVigCodigo, configuracion.servicios]);

  const selectedFuel =
    configuracion.combustibles.find((c) => c.id === fuelVigId) ?? configuracion.combustibles[0];

  useEffect(() => {
    if (!selectedFuel) return;
    const latest = selectedFuel.versiones[selectedFuel.versiones.length - 1];
    if (latest) {
      setFuelVigPrecio(String(latest.precioGalonRD));
    }
  }, [fuelVigId, configuracion.combustibles]);

  const moneda = empresa.moneda || 'RD$';

  if (isLoading && configuracion.servicios.length === 0) {
    return <ConfiguracionViewSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0F2942]">
            <SplitText text="Configuración de Empresa y Tarifas" delay={16} duration={0.4} fromY={10} />
          </h2>
          <p className="text-sm text-[#475569] mt-0.5">
            Parámetros versionados por fecha de vigencia. Los registros históricos conservan su tarifa original.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-right text-xs text-[#475569]">
            <div className="font-mono font-semibold text-[#0F2942]">Versión global v{configuracion.versionGlobal}</div>
            <div>{canEdit ? 'Edición Administrador' : 'Solo lectura (Coordinador)'}</div>
          </div>
          <button
            type="button"
            onClick={onAbrirTutorial}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2942] bg-white hover:bg-slate-50 border border-slate-200 rounded-xl whitespace-nowrap min-h-[42px]"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#0284C7]" />
            Ver tutorial
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-sm font-medium">
          {error}
        </div>
      )}
      {okMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl px-4 py-3 text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{okMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Navegación interna de secciones */}
        <nav className="lg:col-span-3 bg-white border border-slate-200/90 rounded-2xl p-2 sm:p-2.5 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {visibles.map((item) => {
            const Icon = item.icon;
            const active = seccion === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSeccion(item.id);
                  setError(null);
                }}
                className={`shrink-0 lg:w-full flex items-center gap-2 sm:gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-left transition-colors whitespace-nowrap min-h-[42px] ${
                  active
                    ? 'bg-[#0F2942] text-white shadow-sm'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F2942]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="lg:truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Contenido de la sección */}
        <div className="lg:col-span-9 space-y-6 min-w-0">
          {/* 1. EMPRESA */}
          {seccion === 'empresa' && canEdit && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Datos de la Empresa</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Información fiscal, ubicación operativa, zona horaria y moneda predeterminada.
                  </p>
                </div>
                <div className="bg-[#F8FAFC] border border-slate-200/70 rounded-xl px-3.5 py-2.5 text-xs">
                  <div className="text-[#475569]">Plan de suscripción (solo lectura)</div>
                  <div className="font-bold text-[#0F2942] tabular-nums mt-0.5">
                    {formatRD(empresa.planMensualRD, moneda)} / mes · {empresa.estadoSuscripcion.toUpperCase()}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre comercial
                  </label>
                  <input
                    type="text"
                    value={empNombre}
                    onChange={(e) => setEmpNombre(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">RNC</label>
                  <input
                    type="text"
                    value={empRnc}
                    onChange={(e) => setEmpRnc(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={empTelefono}
                    onChange={(e) => setEmpTelefono(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dirección base (salida de rutas)
                  </label>
                  <input
                    type="text"
                    value={empDireccion}
                    onChange={(e) => setEmpDireccion(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Zona horaria
                  </label>
                  <select
                    value={empZona}
                    onChange={(e) => setEmpZona(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    {ZONAS_HORARIAS_SUGERIDAS.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Moneda</label>
                  <select
                    value={empMoneda}
                    onChange={(e) => setEmpMoneda(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    {MONEDAS_SUGERIDAS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() =>
                    handleAction(
                      () =>
                        onActualizarEmpresa({
                          ...empresa,
                          nombre: empNombre,
                          rnc: empRnc,
                          telefono: empTelefono,
                          direccionBase: empDireccion,
                          zonaHoraria: empZona,
                          moneda: empMoneda,
                        }),
                      'Datos de la empresa actualizados.'
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-sm font-semibold rounded-xl whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  Actualizar empresa
                </button>
              </div>
            </div>
          )}

          {seccion === 'empresa' && canEdit && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#0F2942]">
                    Identidad Visual Corporativa (SIRIUS)
                  </h3>
                  <p className="text-xs text-[#475569]">
                    Emblema geométrico e isotipo oficial para topografía, geodesia y operaciones en campo.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <SiriusEmblem size="xl" className="h-16 w-16 rounded-2xl" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-[#0F2942]">Emblema / Isotipo</div>
                      <p className="text-[11px] text-[#475569]">
                        Estrella Polar geodésica, curvas de nivel y retícula GNSS en formato 1:1.
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <a
                      href={SIRIUS_EMBLEM_SRC}
                      download="SIRIUS_Emblema.jpg"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5 text-[#0284C7]" />
                      Descargar emblema
                    </a>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-center rounded-xl border border-slate-100 bg-white py-2 px-3">
                    <SiriusWordmark heightClassName="h-14" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#475569]">
                      Logotipo horizontal corporativo (fondo claro)
                    </span>
                    <a
                      href={SIRIUS_WORDMARK_SRC}
                      download="SIRIUS_Logotipo_Horizontal.jpg"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 shrink-0"
                    >
                      <Download className="h-3.5 w-3.5 text-[#0284C7]" />
                      Descargar logotipo
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. USUARIOS Y ROLES */}
          {seccion === 'usuarios' && canEdit && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-slate-700" />
                  <h3 className="text-base font-bold text-slate-900">
                    Usuarios y Roles en {empresa.nombre}
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  Cambia el rol de cada usuario para esta empresa o activa/desactiva su acceso sin
                  alterar las reglas base de permisos.
                </p>

                {/* Cards Mobile de usuarios */}
                <div className="md:hidden space-y-2.5">
                  {membresias.map((m) => {
                    const u = usuarios.find((usr) => usr.id === m.usuarioId);
                    if (!u) return null;
                    const isSelf = u.id === usuarioActualId;
                    return (
                      <div
                        key={`mob-${m.id}`}
                        className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#0F2942] truncate">
                              {u.nombre} {isSelf && <span className="text-xs font-normal text-slate-500">(tú)</span>}
                            </div>
                            <div className="text-xs text-slate-600 truncate">{u.email}</div>
                          </div>
                          <span className={`text-xs font-semibold shrink-0 ${m.activo ? 'text-emerald-700' : 'text-slate-500'}`}>
                            {m.activo ? 'Activo' : 'Desactivado'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                          <select
                            value={m.rol}
                            disabled={isSelf}
                            onChange={(e) =>
                              handleAction(
                                () =>
                                  onActualizarAccesoMembresia({
                                    usuarioId: u.id,
                                    rol: e.target.value as RolEmpresa,
                                    activo: m.activo,
                                  }),
                                `Rol de ${u.nombre} actualizado.`
                              )
                            }
                            className="flex-1 min-h-[40px] px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs bg-white disabled:bg-slate-100"
                          >
                            <option value="admin">Administrador</option>
                            <option value="coordinador">Coordinador</option>
                            <option value="tecnico">Técnico</option>
                          </select>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() =>
                              handleAction(
                                () =>
                                  onActualizarAccesoMembresia({
                                    usuarioId: u.id,
                                    rol: m.rol,
                                    activo: !m.activo,
                                  }),
                                m.activo
                                  ? `Acceso desactivado para ${u.nombre}.`
                                  : `Acceso reactivado para ${u.nombre}.`
                              )
                            }
                            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold border border-slate-200 bg-white rounded-xl hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                          >
                            {m.activo ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-200/80 rounded-2xl">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#F8FAFC] text-xs text-[#475569] border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Usuario</th>
                        <th className="px-4 py-2.5 font-semibold">Correo</th>
                        <th className="px-4 py-2.5 font-semibold">Rol en empresa</th>
                        <th className="px-4 py-2.5 font-semibold">Estado</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Acceso</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {membresias.map((m) => {
                        const u = usuarios.find((usr) => usr.id === m.usuarioId);
                        if (!u) return null;
                        const isSelf = u.id === usuarioActualId;
                        return (
                          <tr key={m.id}>
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {u.nombre} {isSelf && <span className="text-xs text-slate-500">(tú)</span>}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">{u.email}</td>
                            <td className="px-4 py-2.5">
                              <select
                                value={m.rol}
                                disabled={isSelf}
                                onChange={(e) =>
                                  handleAction(
                                    () =>
                                      onActualizarAccesoMembresia({
                                        usuarioId: u.id,
                                        rol: e.target.value as RolEmpresa,
                                        activo: m.activo,
                                      }),
                                    `Rol de ${u.nombre} actualizado.`
                                  )
                                }
                                className="px-2.5 py-1.5 border border-slate-200 rounded-xl text-xs bg-white disabled:bg-slate-100"
                              >
                                <option value="admin">Administrador</option>
                                <option value="coordinador">Coordinador</option>
                                <option value="tecnico">Técnico</option>
                              </select>
                            </td>
                            <td className="px-4 py-2.5 text-xs font-semibold">
                              <span className={m.activo ? 'text-emerald-700' : 'text-slate-500'}>
                                {m.activo ? 'Activo' : 'Desactivado'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() =>
                                  handleAction(
                                    () =>
                                      onActualizarAccesoMembresia({
                                        usuarioId: u.id,
                                        rol: m.rol,
                                        activo: !m.activo,
                                      }),
                                    m.activo
                                      ? `Acceso desactivado para ${u.nombre}.`
                                      : `Acceso reactivado para ${u.nombre}.`
                                  )
                                }
                                className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                              >
                                {m.activo ? 'Desactivar' : 'Activar'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <h4 className="text-sm font-bold text-slate-900">Agregar o vincular usuario</h4>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
                  <input
                    type="email"
                    placeholder="Correo electrónico"
                    value={usrEmail}
                    onChange={(e) => setUsrEmail(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Nombre completo"
                    value={usrNombre}
                    onChange={(e) => setUsrNombre(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                  <select
                    value={usrRol}
                    onChange={(e) => setUsrRol(e.target.value as RolEmpresa)}
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    <option value="tecnico">Técnico</option>
                    <option value="coordinador">Coordinador</option>
                    <option value="admin">Administrador</option>
                  </select>
                  <select
                    value={usrPersonalId}
                    onChange={(e) => setUsrPersonalId(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    <option value="">Sin vincular a ficha personal</option>
                    {personal.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(async () => {
                        await onGuardarMembresiaUsuario({
                          email: usrEmail,
                          nombre: usrNombre,
                          rol: usrRol,
                          personalId: usrPersonalId || undefined,
                          activo: true,
                        });
                        setUsrEmail('');
                        setUsrNombre('');
                        setUsrPersonalId('');
                      }, 'Usuario agregado o actualizado en la empresa.')
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Guardar usuario
                  </button>
                </div>
              </div>

              {rol === 'admin' && onEstablecerDelegadoViaticos && (
                (() => {
                  const miMembresia = membresias.find(
                    (m) => m.usuarioId === usuarioActualId && m.empresaId === empresa.id
                  );
                  const coordinadoresActivos = obtenerCoordinadoresActivosParaDelegacion({
                    empresaId: empresa.id,
                    membresias,
                    usuarios,
                  });
                  const delegadoActualId = miMembresia?.aprobadorDelegadoId || '';
                  return (
                    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-[#0284C7]" />
                        <h4 className="text-sm font-bold text-[#0F2942]">
                          Delegación de aprobación de viáticos propios (Admin)
                        </h4>
                      </div>
                      <p className="text-xs text-slate-600">
                        Nadie puede aprobar, rechazar ni repartir sus propios viáticos. Designa a un coordinador activo para revisar los viáticos que registres; el delegado no puede re-delegar esta función.
                      </p>

                      {coordinadoresActivos.length === 0 ? (
                        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                          No hay coordinadores activos en esta empresa. Puedes seguir registrando tus viáticos, pero necesitarás asignar al menos un coordinador activo para aprobarlos.
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                          <select
                            aria-label="Coordinador delegado para viáticos del administrador"
                            value={delegadoActualId}
                            onChange={(e) =>
                              handleAction(
                                () => onEstablecerDelegadoViaticos(e.target.value || null),
                                e.target.value
                                  ? 'Coordinador delegado actualizado para aprobar viáticos propios.'
                                  : 'Delegación de viáticos removida.'
                              )
                            }
                            className="flex-1 min-h-[42px] px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-[#0F2942]"
                          >
                            <option value="">Sin coordinador delegado asignado</option>
                            {coordinadoresActivos.map((c) => (
                              <option key={c.usuarioId} value={c.usuarioId}>
                                {c.nombre} ({c.email})
                              </option>
                            ))}
                          </select>
                          {delegadoActualId && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(
                                  () => onEstablecerDelegadoViaticos(null),
                                  'Delegación de viáticos removida.'
                                )
                              }
                              className="min-h-[42px] px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              Quitar delegación
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          )}

          {/* 3. PERSONAL Y CARGOS */}
          {seccion === 'cargos' && canEdit && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Catálogo de Cargos</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Cada cargo posee un código estable inmutable. Los cuatro cargos base no pueden
                    eliminarse; tampoco los cargos con personal asignado.
                  </p>
                </div>

                {/* Cards Mobile de cargos */}
                <div className="md:hidden space-y-2.5">
                  {configuracion.cargos.map((c) => {
                    const countAsignados = personal.filter((p) => p.cargo === c.codigo).length;
                    const isEditing = editingCargoCode === c.codigo;
                    return (
                      <div
                        key={`mob-${c.codigo}`}
                        className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono text-xs text-[#0284C7]">{c.codigo}</div>
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingCargoEtiqueta}
                                onChange={(e) => setEditingCargoEtiqueta(e.target.value)}
                                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-xl text-sm bg-white"
                              />
                            ) : (
                              <div className="text-sm font-bold text-[#0F2942]">{c.etiqueta}</div>
                            )}
                            <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                              {c.esBase ? 'Base del sistema' : 'Personalizado'} · {countAsignados} asignado(s)
                            </div>
                          </div>
                          <span className={`text-xs font-semibold shrink-0 ${c.activo ? 'text-emerald-700' : 'text-slate-500'}`}>
                            {c.activo ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70">
                          {isEditing ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(async () => {
                                  await onGuardarCargoConfig({
                                    codigo: c.codigo,
                                    etiqueta: editingCargoEtiqueta,
                                    activo: c.activo,
                                  });
                                  setEditingCargoCode(null);
                                }, `Etiqueta de cargo "${c.codigo}" actualizada.`)
                              }
                              className="min-h-[40px] px-3 py-1.5 text-xs font-semibold bg-[#0F2942] text-white rounded-xl whitespace-nowrap"
                            >
                              Guardar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCargoCode(c.codigo);
                                setEditingCargoEtiqueta(c.etiqueta);
                              }}
                              className="min-h-[40px] px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white rounded-xl hover:bg-slate-50 whitespace-nowrap"
                            >
                              Renombrar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleAction(
                                () =>
                                  onGuardarCargoConfig({
                                    codigo: c.codigo,
                                    etiqueta: c.etiqueta,
                                    activo: !c.activo,
                                  }),
                                c.activo ? 'Cargo desactivado.' : 'Cargo activado.'
                              )
                            }
                            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white rounded-xl hover:bg-slate-50 whitespace-nowrap"
                          >
                            {c.activo ? 'Desactivar' : 'Activar'}
                          </button>
                          {!c.esBase && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(
                                  () => onEliminarCargoConfig(c.codigo),
                                  `Cargo "${c.etiqueta}" eliminado.`
                                )
                              }
                              className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 border border-rose-200 bg-white rounded-xl hover:bg-rose-50 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Eliminar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-200/80 rounded-2xl">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#F8FAFC] text-xs text-[#475569] border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Código estable</th>
                        <th className="px-4 py-2.5 font-semibold">Etiqueta visible</th>
                        <th className="px-4 py-2.5 font-semibold">Tipo</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Asignados</th>
                        <th className="px-4 py-2.5 font-semibold">Estado</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {configuracion.cargos.map((c) => {
                        const countAsignados = personal.filter((p) => p.cargo === c.codigo).length;
                        const isEditing = editingCargoCode === c.codigo;
                        return (
                          <tr key={c.codigo}>
                            <td className="px-4 py-2.5 font-mono text-xs text-slate-700">
                              {c.codigo}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editingCargoEtiqueta}
                                  onChange={(e) => setEditingCargoEtiqueta(e.target.value)}
                                  className="px-2.5 py-1 border border-slate-300 rounded text-sm w-48"
                                />
                              ) : (
                                c.etiqueta
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">
                              {c.esBase ? 'Base del sistema' : 'Personalizado'}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                              {countAsignados}
                            </td>
                            <td className="px-4 py-2.5 text-xs font-semibold">
                              <span className={c.activo ? 'text-emerald-700' : 'text-slate-500'}>
                                {c.activo ? 'Activo' : 'Inactivo'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-2">
                                {isEditing ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAction(async () => {
                                        await onGuardarCargoConfig({
                                          codigo: c.codigo,
                                          etiqueta: editingCargoEtiqueta,
                                          activo: c.activo,
                                        });
                                        setEditingCargoCode(null);
                                      }, `Etiqueta de cargo "${c.codigo}" actualizada.`)
                                    }
                                    className="px-2.5 py-1 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    Actualizar cargo
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCargoCode(c.codigo);
                                      setEditingCargoEtiqueta(c.etiqueta);
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                                  >
                                    Renombrar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAction(
                                      () =>
                                        onGuardarCargoConfig({
                                          codigo: c.codigo,
                                          etiqueta: c.etiqueta,
                                          activo: !c.activo,
                                        }),
                                      c.activo ? 'Cargo desactivado.' : 'Cargo activado.'
                                    )
                                  }
                                  className="px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                                >
                                  {c.activo ? 'Desactivar' : 'Activar'}
                                </button>
                                {!c.esBase && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAction(
                                        () => onEliminarCargoConfig(c.codigo),
                                        `Cargo "${c.etiqueta}" eliminado.`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 border border-rose-200 rounded hover:bg-rose-50 whitespace-nowrap"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Eliminar
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <h4 className="text-sm font-bold text-slate-900">Agregar nuevo cargo</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input
                      type="text"
                      placeholder="Código estable (ej. piloto_dron)"
                      value={cargoCodigo}
                      onChange={(e) => setCargoCodigo(e.target.value)}
                      className="px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono"
                    />
                    <input
                      type="text"
                      placeholder="Etiqueta visible (ej. Piloto de Dron)"
                      value={cargoEtiqueta}
                      onChange={(e) => setCargoEtiqueta(e.target.value)}
                      className="px-3 py-2 border border-slate-200 rounded-xl text-sm"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(async () => {
                          await onGuardarCargoConfig({
                            codigo: cargoCodigo || cargoEtiqueta,
                            etiqueta: cargoEtiqueta,
                            activo: true,
                          });
                          setCargoCodigo('');
                          setCargoEtiqueta('');
                        }, 'Cargo agregado al catálogo.')
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-sm font-semibold rounded-xl whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      Agregar cargo
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. FLOTA Y COMBUSTIBLE */}
          {seccion === 'flota' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Tipos de Combustible y Tarifas por Vigencia
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {canEdit
                      ? 'Define el precio por galón vigente por fecha para cálculos de ruta.'
                      : 'Consulta de solo lectura de los combustibles vigentes de la empresa.'}
                  </p>
                </div>

                {/* Cards Mobile combustibles */}
                <div className="md:hidden space-y-2.5">
                  {combustiblesVigentes.map((cv) => {
                    const raw = configuracion.combustibles.find((c) => c.id === cv.id);
                    return (
                      <div key={`mob-${cv.id}`} className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#0F2942]">{cv.nombre}</span>
                          <span className="font-mono text-sm font-bold text-[#0284C7] tabular-nums">
                            {formatRD(cv.precioGalonRD, moneda)} / gal
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 tabular-nums">
                          Vigencia: v{cv.version} · desde {cv.vigenciaDesde}
                        </div>
                        {raw && raw.versiones.length > 0 && (
                          <div className="text-xs text-slate-500">
                            {raw.versiones
                              .map((v) => `v${v.version} (${v.vigenciaDesde}: ${formatRD(v.precioGalonRD, moneda)})`)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-200/80 rounded-2xl">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#F8FAFC] text-xs text-[#475569] border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Combustible</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Tarifa vigente</th>
                        <th className="px-4 py-2.5 font-semibold">Vigencia activa</th>
                        <th className="px-4 py-2.5 font-semibold">Historial de versiones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {combustiblesVigentes.map((cv) => {
                        const raw = configuracion.combustibles.find((c) => c.id === cv.id);
                        return (
                          <tr key={cv.id}>
                            <td className="px-4 py-2.5 font-medium text-slate-900">{cv.nombre}</td>
                            <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                              {formatRD(cv.precioGalonRD, moneda)} / gal
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums">
                              v{cv.version} · desde {cv.vigenciaDesde}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">
                              {raw?.versiones
                                .map((v) => `v${v.version} (${v.vigenciaDesde}: ${formatRD(v.precioGalonRD, moneda)})`)
                                .join(' · ')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {canEdit && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Programar nueva vigencia de precio
                      </h4>
                      <select
                        value={fuelVigId}
                        onChange={(e) => setFuelVigId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                      >
                        {configuracion.combustibles.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          placeholder="Precio galón"
                          value={fuelVigPrecio}
                          onChange={(e) => setFuelVigPrecio(e.target.value)}
                          className="px-3 py-2 border border-slate-200 rounded-xl text-sm tabular-nums"
                        />
                        <input
                          type="date"
                          value={fuelVigFecha}
                          onChange={(e) => setFuelVigFecha(e.target.value)}
                          className="px-3 py-2 border border-slate-200 rounded-xl text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(
                            () =>
                              onAgregarVigenciaCombustible({
                                combustibleId: fuelVigId,
                                precioGalonRD: Number(fuelVigPrecio),
                                vigenciaDesde: fuelVigFecha,
                              }),
                            'Nueva vigencia de combustible registrada.'
                          )
                        }
                        className="w-full min-h-[42px] px-3 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors"
                      >
                        Aplicar vigencia de precio
                      </button>
                    </div>

                    <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Agregar tipo de combustible
                      </h4>
                      <input
                        type="text"
                        placeholder="Nombre (ej. GLP Automotriz)"
                        value={newFuelNombre}
                        onChange={(e) => setNewFuelNombre(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          placeholder="Precio inicial galón"
                          value={newFuelPrecio}
                          onChange={(e) => setNewFuelPrecio(e.target.value)}
                          className="px-3 py-2 border border-slate-200 rounded-xl text-sm tabular-nums"
                        />
                        <input
                          type="date"
                          value={newFuelVigencia}
                          onChange={(e) => setNewFuelVigencia(e.target.value)}
                          className="px-3 py-2 border border-slate-200 rounded-xl text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(async () => {
                            await onCrearTipoCombustible({
                              nombre: newFuelNombre,
                              precioGalonRD: Number(newFuelPrecio),
                              vigenciaDesde: newFuelVigencia,
                            });
                            setNewFuelNombre('');
                            setNewFuelPrecio('');
                          }, 'Tipo de combustible agregado.')
                        }
                        className="w-full min-h-[42px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl transition-colors"
                      >
                        Crear combustible
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">
                  Parámetros actuales de flota registrada
                </h4>
                <p className="text-xs text-slate-500">
                  La asignación de combustible, rendimiento (km/gal) y costo de mantenimiento/km por
                  unidad se edita en Catálogos &rarr; Vehículos.
                </p>

                <div className="md:hidden space-y-2.5">
                  {vehiculos.map((v) => (
                    <div key={`mob-${v.id}`} className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2">
                      <div className="text-sm font-bold text-[#0F2942]">
                        {v.etiqueta} <span className="font-mono text-xs text-[#475569]">({v.placa})</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums pt-1 border-t border-slate-200/60">
                        <div>
                          <div className="text-slate-500">{v.tipoCombustible}</div>
                          <div className="font-mono font-semibold text-[#0F2942]">{formatRD(v.precioGalonRD, moneda)}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Rendim.</div>
                          <div className="font-mono font-semibold text-[#0F2942]">{v.kmPorGal} km/g</div>
                        </div>
                        <div className="text-right">
                          <div className="text-slate-500">Mant./km</div>
                          <div className="font-mono font-semibold text-[#0F2942]">{formatRD(v.mantenimientoPorKmRD, moneda)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-200/80 rounded-2xl">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#F8FAFC] text-xs text-[#475569] border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Vehículo</th>
                        <th className="px-4 py-2 font-semibold">Combustible</th>
                        <th className="px-4 py-2 font-semibold text-right">Precio / gal</th>
                        <th className="px-4 py-2 font-semibold text-right">Rendimiento</th>
                        <th className="px-4 py-2 font-semibold text-right">Mant. / km</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vehiculos.map((v) => (
                        <tr key={v.id}>
                          <td className="px-4 py-2 font-medium text-slate-900">
                            {v.etiqueta} ({v.placa})
                          </td>
                          <td className="px-4 py-2 text-slate-600">{v.tipoCombustible}</td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {formatRD(v.precioGalonRD, moneda)}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">{v.kmPorGal} km/gal</td>
                          <td className="px-4 py-2 text-right tabular-nums">
                            {formatRD(v.mantenimientoPorKmRD, moneda)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Reglas de Rendimiento de Flota (B4) y Cercanía de Rentas (B3) */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900">
                        Rendimiento de Flota y Umbral de Cercanía en Rentas
                      </h4>
                      {rendimientoVigente.esEjemploPendienteConfirmar && (
                        <span className="rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          {ETIQUETA_EJEMPLO_CONFIRMAR}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Vigencia activa: v{rendimientoVigente.version} · desde{' '}
                      {rendimientoVigente.vigenciaDesde}.{' '}
                      {canEdit
                        ? 'Define la fuente de km para evaluar cargas aprobadas (mín. 3 cargas), el % de desviación y el radio de cercanía en rentas.'
                        : 'Consulta de solo lectura.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">
                      Fuente de kilómetros
                    </span>
                    <select
                      disabled={!canEdit}
                      value={rfFuenteKm}
                      onChange={(e) => setRfFuenteKm(e.target.value as FuenteKmRendimiento)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                    >
                      {FUENTES_KM_RENDIMIENTO.map((f) => (
                        <option key={f} value={f} disabled={f !== 'ruta_asignada'}>
                          {f === 'ruta_asignada'
                            ? 'Ruta asignada (según GPS Ruta)'
                            : f === 'bitacora'
                            ? 'Bitácora de campo (Próximamente)'
                            : 'Captura manual (Próximamente)'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">
                      Umbral alerta rendimiento (%)
                    </span>
                    <input
                      type="number"
                      min="1"
                      step="0.5"
                      disabled={!canEdit}
                      value={rfUmbralAlertaPct}
                      onChange={(e) => setRfUmbralAlertaPct(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums disabled:bg-slate-50"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">
                      Umbral cercanía rentas (km)
                    </span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      disabled={!canEdit}
                      value={rfUmbralCercaniaKm}
                      onChange={(e) => setRfUmbralCercaniaKm(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums disabled:bg-slate-50"
                    />
                  </label>
                  {canEdit && (
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-600">Vigencia desde</span>
                      <input
                        type="date"
                        value={rfVigencia}
                        onChange={(e) => setRfVigencia(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl"
                      />
                    </label>
                  )}
                </div>

                {canEdit && onAgregarVigenciaRendimientoFlota && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(
                          () =>
                            onAgregarVigenciaRendimientoFlota({
                              vigenciaDesde: rfVigencia,
                              fuenteKm: rfFuenteKm,
                              umbralAlertaPct: Number(rfUmbralAlertaPct),
                              umbralCercaniaRentaKm: Number(rfUmbralCercaniaKm),
                              esEjemploPendienteConfirmar: false,
                            }),
                          'Regla de rendimiento y cercanía de rentas guardada.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Aplicar vigencia de rendimiento
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. SERVICIOS Y TERRENO */}
          {seccion === 'servicios' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Catálogo de Servicios y Tarifas Base
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {canEdit
                      ? 'Versiona precios base, recargos de corredor por km y recargos por hectárea adicional.'
                      : 'Vista de solo lectura del catálogo vigente usado al cotizar proyectos y rutas.'}
                  </p>
                </div>

                <div className="md:hidden space-y-2.5">
                  {serviciosVigentes.map((sv) => (
                    <div key={`mob-${sv.codigo}`} className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0F2942]">{sv.nombre}</div>
                          <div className="text-xs text-slate-500 truncate">
                            {sv.subtitulo} · {sv.codigo}
                          </div>
                        </div>
                        <span className="font-mono text-xs text-slate-600 shrink-0 tabular-nums">
                          v{sv.version}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums pt-1 border-t border-slate-200/60">
                        <div>
                          <div className="text-slate-500">Base</div>
                          <div className="font-mono font-bold text-[#0F2942]">{formatRD(sv.precioBaseRD, moneda)}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Corredor/km</div>
                          <div className="font-mono font-semibold text-[#0F2942]">{formatRD(sv.recargoCorredorPorKmRD, moneda)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-slate-500">Ha extra</div>
                          <div className="font-mono font-semibold text-[#0F2942]">{formatRD(sv.recargoAreaPorHaExtraRD, moneda)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto border border-slate-200/80 rounded-2xl">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#F8FAFC] text-xs text-[#475569] border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Servicio</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Precio base</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Recargo corredor/km</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Recargo ha extra</th>
                        <th className="px-4 py-2.5 font-semibold">Vigencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {serviciosVigentes.map((sv) => (
                        <tr key={sv.codigo}>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{sv.nombre}</div>
                            <div className="text-xs text-slate-500">
                              {sv.subtitulo} · {sv.codigo}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                            {formatRD(sv.precioBaseRD, moneda)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {formatRD(sv.recargoCorredorPorKmRD, moneda)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {formatRD(sv.recargoAreaPorHaExtraRD, moneda)}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600 tabular-nums">
                            v{sv.version} · {sv.vigenciaDesde}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {canEdit && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Programar nueva vigencia de servicio
                      </h4>
                      <select
                        value={srvVigCodigo}
                        onChange={(e) => setSrvVigCodigo(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                      >
                        {configuracion.servicios.map((s) => (
                          <option key={s.codigo} value={s.codigo}>
                            {s.nombre} ({s.codigo})
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <label className="block">
                          <span className="text-slate-600">Precio base</span>
                          <input
                            type="number"
                            min="0"
                            value={srvVigPrecioBase}
                            onChange={(e) => setSrvVigPrecioBase(e.target.value)}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm tabular-nums"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-600">Corredor / km</span>
                          <input
                            type="number"
                            min="0"
                            value={srvVigCorredor}
                            onChange={(e) => setSrvVigCorredor(e.target.value)}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm tabular-nums"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-600">Extra ha adicional</span>
                          <input
                            type="number"
                            min="0"
                            value={srvVigAreaExtra}
                            onChange={(e) => setSrvVigAreaExtra(e.target.value)}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm tabular-nums"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-600">Vigencia desde</span>
                          <input
                            type="date"
                            value={srvVigFecha}
                            onChange={(e) => setSrvVigFecha(e.target.value)}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(
                            () =>
                              onAgregarVigenciaServicio({
                                servicioCodigo: srvVigCodigo,
                                tarifa: {
                                  vigenciaDesde: srvVigFecha,
                                  precioBaseRD: Number(srvVigPrecioBase),
                                  recargoCorredorPorKmRD: Number(srvVigCorredor),
                                  recargoAreaPorHaExtraRD: Number(srvVigAreaExtra),
                                  umbralAreaBaseM2: Number(srvVigUmbralArea) || 10000,
                                },
                              }),
                            'Nueva vigencia de tarifa de servicio registrada.'
                          )
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors"
                      >
                        Aplicar vigencia de tarifa
                      </button>
                    </div>

                    <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Agregar servicio al catálogo
                      </h4>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Código (ej. batimetria)"
                          value={newSrvCodigo}
                          onChange={(e) => setNewSrvCodigo(e.target.value)}
                          className="px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Nombre visible"
                          value={newSrvNombre}
                          onChange={(e) => setNewSrvNombre(e.target.value)}
                          className="px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Subtítulo o especialidad"
                        value={newSrvSubtitulo}
                        onChange={(e) => setNewSrvSubtitulo(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm"
                      />
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <label className="block">
                          <span className="text-slate-600">Precio base</span>
                          <input
                            type="number"
                            min="0"
                            value={newSrvPrecioBase}
                            onChange={(e) => setNewSrvPrecioBase(e.target.value)}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm tabular-nums"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-600">Vigencia inicial</span>
                          <input
                            type="date"
                            value={newSrvVigencia}
                            onChange={(e) => setNewSrvVigencia(e.target.value)}
                            className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(async () => {
                            await onCrearServicioCatalogo({
                              codigo: newSrvCodigo || newSrvNombre,
                              nombre: newSrvNombre,
                              subtitulo: newSrvSubtitulo || 'Servicio técnico',
                              tarifaInicial: {
                                vigenciaDesde: newSrvVigencia,
                                precioBaseRD: Number(newSrvPrecioBase),
                                recargoCorredorPorKmRD: Number(newSrvCorredor) || 0,
                                recargoAreaPorHaExtraRD: Number(newSrvAreaExtra) || 0,
                                umbralAreaBaseM2: Number(newSrvUmbralArea) || 10000,
                              },
                            });
                            setNewSrvCodigo('');
                            setNewSrvNombre('');
                            setNewSrvSubtitulo('');
                          }, 'Nuevo servicio añadido al catálogo.')
                        }
                        className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl transition-colors"
                      >
                        Crear servicio
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Factores de terreno */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Multiplicadores por Topografía (Terreno)
                    </h4>
                    <p className="text-xs text-slate-500">
                      Vigencia activa: v{terrenoVigente.version} · desde {terrenoVigente.vigenciaDesde}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">Llano</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      disabled={!canEdit}
                      value={terLlano}
                      onChange={(e) => setTerLlano(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums disabled:bg-slate-50"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">Ondulado</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      disabled={!canEdit}
                      value={terOndulado}
                      onChange={(e) => setTerOndulado(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums disabled:bg-slate-50"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">Montañoso</span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      disabled={!canEdit}
                      value={terMontanoso}
                      onChange={(e) => setTerMontanoso(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums disabled:bg-slate-50"
                    />
                  </label>
                  {canEdit && (
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-600">Vigencia desde</span>
                      <input
                        type="date"
                        value={terVigFecha}
                        onChange={(e) => setTerVigFecha(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl"
                      />
                    </label>
                  )}
                </div>
                {canEdit && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(
                          () =>
                            onAgregarVigenciaFactoresTerreno({
                              vigenciaDesde: terVigFecha,
                              Llano: Number(terLlano),
                              Ondulado: Number(terOndulado),
                              Montañoso: Number(terMontanoso),
                            }),
                          'Nueva vigencia de factores de terreno guardada.'
                        )
                      }
                      className="min-h-[40px] px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors"
                    >
                      Aplicar vigencia de terreno
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5B. CALENDARIO OPERATIVO / FERIADOS NACIONALES RD */}
          {seccion === 'calendario' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2 text-[#0F2942]">
                    <CalendarDays className="w-5 h-5 text-[#0284C7]" />
                    <h3 className="text-base font-bold">Calendario Operativo — Feriados Nacionales RD</h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Los feriados activos se excluyen automáticamente del cálculo de días de campo en presupuestos y de la agenda semanal del técnico.
                    {!canEdit && ' · Vista en solo lectura'}
                  </p>
                </div>

                {canEdit && onGuardarFeriadosOperativos && (
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(
                        () =>
                          onGuardarFeriadosOperativos(
                            crearFeriadosInicialesRD(),
                            'Calendario de feriados nacionales RD restablecido a los valores oficiales (Ley 139-97).'
                          ),
                        'Calendario oficial de feriados RD restablecido.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[40px] whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#0284C7]" />
                    Restablecer feriados RD
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-4 tabular-nums">
                  <span className="font-semibold text-[#0F2942]">
                    Total registrados: <span className="font-mono">{feriadosConfig.length}</span>
                  </span>
                  <span className="font-semibold text-[#15803D]">
                    Activos (excluidos de campo):{' '}
                    <span className="font-mono">
                      {feriadosConfig.filter((f) => f.activo).length}
                    </span>
                  </span>
                </div>
                <select
                  value={feriadoAnioFiltro}
                  onChange={(e) => setFeriadoAnioFiltro(e.target.value)}
                  aria-label="Filtrar feriados por año"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2942]"
                >
                  <option value="ALL">Todos los años</option>
                  {Array.from(new Set(feriadosConfig.map((f) => f.fechaIso.slice(0, 4))))
                    .sort()
                    .map((yr) => (
                      <option key={yr} value={yr}>
                        Año {yr}
                      </option>
                    ))}
                </select>
              </div>

              {canEdit && onGuardarFeriadosOperativos && (
                <div className="border border-slate-200/80 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                  <div className="text-xs font-bold text-[#0F2942]">
                    Agregar feriado o día no laborable
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <label className="block">
                      <span className="font-semibold text-slate-600">Fecha</span>
                      <input
                        type="date"
                        value={feriadoFecha}
                        onChange={(e) => setFeriadoFecha(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono text-xs min-h-[38px]"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="font-semibold text-slate-600">Descripción del feriado</span>
                      <input
                        type="text"
                        value={feriadoNombre}
                        onChange={(e) => setFeriadoNombre(e.target.value)}
                        placeholder="Ej: Día de la Constitución / Parada técnica"
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs min-h-[38px]"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-600">Tipo</span>
                      <select
                        value={feriadoTipo}
                        onChange={(e) => setFeriadoTipo(e.target.value as TipoFeriadoOperativo)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-xs min-h-[38px]"
                      >
                        <option value="inamovible">Inamovible</option>
                        <option value="trasladado">Trasladado</option>
                        <option value="variable">Variable</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const nuevo: FeriadoOperativo = {
                          fechaIso: feriadoFecha.trim(),
                          nombre: feriadoNombre.trim(),
                          tipo: feriadoTipo,
                          activo: true,
                        };
                        const check = validarFeriadoOperativo(nuevo, feriadosConfig);
                        if (!check.valido) {
                          setError(check.error || 'Datos del feriado inválidos.');
                          return;
                        }
                        handleAction(async () => {
                          await onGuardarFeriadosOperativos(
                            [...feriadosConfig, nuevo],
                            `Feriado agregado: ${nuevo.fechaIso} — ${nuevo.nombre}.`
                          );
                          setFeriadoNombre('');
                        }, `Feriado "${nuevo.nombre}" agregado al calendario operativo.`);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agregar feriado
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-slate-200/80 rounded-xl overflow-hidden divide-y divide-slate-100">
                {feriadosConfig
                  .filter(
                    (f) => feriadoAnioFiltro === 'ALL' || f.fechaIso.startsWith(feriadoAnioFiltro)
                  )
                  .sort((a, b) => a.fechaIso.localeCompare(b.fechaIso))
                  .map((f) => (
                    <div
                      key={f.fechaIso}
                      className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                        f.activo ? 'bg-white' : 'bg-slate-50/70 opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="font-mono font-bold text-[#0F2942] tabular-nums">
                          {f.fechaIso}
                        </span>
                        <span className="font-semibold text-slate-800 truncate">{f.nombre}</span>
                        <span className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-slate-600 capitalize">
                          {f.tipo}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canEdit && onGuardarFeriadosOperativos ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(
                                  () =>
                                    onGuardarFeriadosOperativos(
                                      feriadosConfig.map((item) =>
                                        item.fechaIso === f.fechaIso
                                          ? { ...item, activo: !item.activo }
                                          : item
                                      ),
                                      `${f.activo ? 'Desactivado' : 'Activado'} feriado ${f.fechaIso} (${f.nombre}).`
                                    ),
                                  f.activo
                                    ? `Feriado ${f.fechaIso} desactivado.`
                                    : `Feriado ${f.fechaIso} activado.`
                                )
                              }
                              className={`rounded-xl border px-3 py-1.5 text-[11px] font-semibold min-h-[34px] whitespace-nowrap transition-colors ${
                                f.activo
                                  ? 'border-emerald-200 bg-emerald-50 text-[#15803D] hover:bg-emerald-100'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {f.activo ? 'Activo' : 'Inactivo'}
                            </button>
                            <button
                              type="button"
                              aria-label={`Eliminar feriado ${f.fechaIso}`}
                              onClick={() =>
                                handleAction(
                                  () =>
                                    onGuardarFeriadosOperativos(
                                      feriadosConfig.filter((item) => item.fechaIso !== f.fechaIso),
                                      `Feriado eliminado: ${f.fechaIso} — ${f.nombre}.`
                                    ),
                                  `Feriado ${f.fechaIso} eliminado.`
                                )
                              }
                              className="rounded-xl border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50 min-h-[34px] min-w-[34px] flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold ${
                              f.activo ? 'text-[#15803D]' : 'text-slate-500'
                            }`}
                          >
                            {f.activo ? 'Activo' : 'Inactivo'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* 6. REGLAS DE VIÁTICOS Y GPS RUTA */}
          {seccion === 'viaticos_reglas' && canEdit && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Reglas de Distancia, GPS Ruta, Viáticos y Tarifas Rápidas
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Vigencia activa: v{reglasVigente.version} · desde {reglasVigente.vigenciaDesde}
                  </p>
                </div>
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-2">
                  Nueva vigencia desde:
                  <input
                    type="date"
                    value={rvVigencia}
                    onChange={(e) => setRvVigencia(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm"
                  />
                </label>
              </div>

              {/* Regla GPS Ruta */}
              <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Regla oficial de GPS Ruta</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">
                      Tarifa por km ({moneda})
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={rvTarifaKm}
                      onChange={(e) => setRvTarifaKm(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">Mínimo facturable (km)</span>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={rvMinKm}
                      onChange={(e) => setRvMinKm(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-600">Concepto de distancia</span>
                    <select
                      value={rvConceptoDist}
                      onChange={(e) => setRvConceptoDist(e.target.value as ConceptoDistanciaGps)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="ida_vuelta">Ida y vuelta (× 2)</option>
                      <option value="solo_ida">Solo ida (× 1)</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Dietas, Hospedaje y Umbrales */}
              <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">
                  Dietas, Hospedaje y Umbrales de Ruta / KMZ
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                  <label className="block">
                    <span className="text-xs text-slate-600">Dieta urbana ({moneda})</span>
                    <input
                      type="number"
                      min="0"
                      value={rvDietaUrbana}
                      onChange={(e) => setRvDietaUrbana(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-600">Dieta campo ({moneda})</span>
                    <input
                      type="number"
                      min="0"
                      value={rvDietaCampo}
                      onChange={(e) => setRvDietaCampo(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-600">Umbral tarifa urbana (km)</span>
                    <input
                      type="number"
                      min="0"
                      value={rvUmbralUrbana}
                      onChange={(e) => setRvUmbralUrbana(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-600">Hospedaje / noche ({moneda})</span>
                    <input
                      type="number"
                      min="0"
                      value={rvHospedaje}
                      onChange={(e) => setRvHospedaje(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-600">Umbral hospedaje (km)</span>
                    <input
                      type="number"
                      min="0"
                      value={rvUmbralHospedaje}
                      onChange={(e) => setRvUmbralHospedaje(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-600">Peaje KMZ umbral (km)</span>
                    <input
                      type="number"
                      min="0"
                      value={rvKmzPeajeUmbral}
                      onChange={(e) => setRvKmzPeajeUmbral(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-600">Peaje KMZ tramo 50 km ({moneda})</span>
                    <input
                      type="number"
                      min="0"
                      value={rvKmzPeajeTramo}
                      onChange={(e) => setRvKmzPeajeTramo(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-600">Personas dieta KMZ default</span>
                    <input
                      type="number"
                      min="0"
                      value={rvKmzPersonas}
                      onChange={(e) => setRvKmzPersonas(e.target.value)}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums"
                    />
                  </label>
                </div>
              </div>

              {/* Peajes por corredor */}
              <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Peajes por Corredor Vial ({moneda})</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {(
                    [
                      ['urbanoExpresoRD', 'Urbano expreso'],
                      ['nacionalBaseRD', 'Nacional base'],
                      ['norteExpresoRD', 'Corredor Norte'],
                      ['suroesteExpresoRD', 'Corredor Suroeste'],
                      ['otroExpresoRD', 'Otros corredores'],
                      ['estePorEstacionRD', 'Este (por estación)'],
                      ['esteEstacionesCerca', 'Este estaciones (<80 km)'],
                      ['esteEstacionesLejos', 'Este estaciones (≥80 km)'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="block">
                      <span className="text-slate-600">{label}</span>
                      <input
                        type="number"
                        min="0"
                        value={rvPeajes[field]}
                        onChange={(e) =>
                          setRvPeajes((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                        }
                        className="mt-1 w-full px-2.5 py-1.5 border border-slate-200 rounded-xl text-sm tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Tarifas rápidas (presets) */}
              <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900">
                    Tarifas Rápidas de Captura en Campo
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setRvPresets((prev) => [
                        ...prev,
                        {
                          id: `preset_${Date.now()}`,
                          etiqueta: 'Nuevo preset',
                          categoria: 'Otro',
                          comercio: 'Concepto estándar',
                          montoRD: 500,
                          notas: '',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-slate-200 rounded-xl hover:bg-slate-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar preset
                  </button>
                </div>

                <div className="space-y-2">
                  {rvPresets.map((preset, idx) => (
                    <div
                      key={preset.id}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-white p-3 rounded-xl border border-slate-200/80 text-xs"
                    >
                      <input
                        type="text"
                        value={preset.etiqueta}
                        onChange={(e) =>
                          setRvPresets((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, etiqueta: e.target.value } : x))
                          )
                        }
                        placeholder="Etiqueta botón"
                        className="md:col-span-3 px-2.5 py-2 border border-slate-200 rounded-xl bg-white focus:border-[#0284C7] focus:outline-none"
                      />
                      <select
                        value={preset.categoria}
                        onChange={(e) =>
                          setRvPresets((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, categoria: e.target.value as CategoriaViatico } : x
                            )
                          )
                        }
                        className="md:col-span-2 px-2.5 py-2 border border-slate-200 rounded-xl bg-white focus:border-[#0284C7] focus:outline-none"
                      >
                        {CATEGORIAS_VIATICO.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={preset.comercio}
                        onChange={(e) =>
                          setRvPresets((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, comercio: e.target.value } : x))
                          )
                        }
                        placeholder="Comercio / concepto"
                        className="md:col-span-4 px-2.5 py-2 border border-slate-200 rounded-xl bg-white focus:border-[#0284C7] focus:outline-none"
                      />
                      <input
                        type="number"
                        min="0"
                        value={preset.montoRD}
                        onChange={(e) =>
                          setRvPresets((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, montoRD: Number(e.target.value) } : x
                            )
                          )
                        }
                        className="md:col-span-2 px-2.5 py-2 border border-slate-200 rounded-xl bg-white tabular-nums focus:border-[#0284C7] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setRvPresets((prev) => prev.filter((_, i) => i !== idx))}
                        className="md:col-span-1 px-2 py-2 text-rose-700 hover:bg-rose-50 rounded-xl text-center font-semibold"
                        title="Quitar preset"
                      >
                        <Trash2 className="w-3.5 h-3.5 mx-auto" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    handleAction(
                      () =>
                        onAgregarVigenciaReglasViaticos({
                          vigenciaDesde: rvVigencia,
                          gpsRuta: {
                            tarifaPorKmRD: Number(rvTarifaKm),
                            minimoKm: Number(rvMinKm),
                            conceptoDistancia: rvConceptoDist,
                          },
                          dietaUrbanaRD: Number(rvDietaUrbana),
                          dietaCampoRD: Number(rvDietaCampo),
                          umbralDistanciaUrbanaKm: Number(rvUmbralUrbana),
                          hospedajePorNocheRD: Number(rvHospedaje),
                          umbralHospedajeKm: Number(rvUmbralHospedaje),
                          kmzPeajeUmbralKm: Number(rvKmzPeajeUmbral),
                          kmzPeajePorTramo50KmRD: Number(rvKmzPeajeTramo),
                          kmzPersonasDietaDefault: Number(rvKmzPersonas),
                          peajesCorredor: rvPeajes,
                          presetsRapidos: rvPresets,
                        }),
                      'Nueva vigencia de reglas de viáticos registrada.'
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-sm font-semibold rounded-xl whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  Aplicar vigencia de reglas
                </button>
              </div>
            </div>
          )}

          {/* 7. TOPES DE VIÁTICOS POR CARGO Y CATEGORÍA (B1) */}
          {seccion === 'viaticos_categorias' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Topes de Viáticos por Cargo y Categoría (por Misión)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {canEdit
                      ? 'Define el tope máximo acumulado por persona en cada misión. Un tope de RD$ 0 indica categoría no permitida para ese cargo (avisa y exige motivo).'
                      : 'Consulta de solo lectura de los topes máximos por misión vigentes para cada cargo.'}
                  </p>
                </div>
                {topesVigentes.some((t) => t.esEjemploPendienteConfirmar) && (
                  <span className="rounded bg-amber-100 border border-amber-300 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                    {ETIQUETA_EJEMPLO_CONFIRMAR}
                  </span>
                )}
              </div>

              <div className="md:hidden space-y-2.5">
                {CATEGORIAS_VIATICO.map((cat) => (
                  <div key={`mob-${cat}`} className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2">
                    <div className="text-sm font-bold text-[#0F2942]">{cat}</div>
                    <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 pt-1.5 border-t border-slate-200/70">
                      {configuracion.cargos.map((c) => {
                        const tope = topesVigentes.find(
                          (t) => t.cargoCodigo === c.codigo && t.categoria === cat
                        );
                        const monto = tope?.montoMaximoPorMisionRD;
                        return (
                          <div key={`mob-${cat}-${c.codigo}`} className="rounded-lg bg-white border border-slate-200/70 p-2 text-xs">
                            <div className="text-slate-500 truncate">{c.etiqueta}</div>
                            {monto === undefined ? (
                              <div className="text-slate-400 font-medium">Sin tope</div>
                            ) : monto === 0 ? (
                              <div className="font-bold text-rose-700">No permitida</div>
                            ) : (
                              <div className="font-mono font-bold text-[#0F2942] tabular-nums">
                                {formatRD(monto, moneda)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto border border-slate-200/80 rounded-2xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F8FAFC] text-xs text-[#475569] border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Categoría</th>
                      {configuracion.cargos.map((c) => (
                        <th key={c.codigo} className="px-4 py-2.5 font-semibold text-right">
                          {c.etiqueta}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {CATEGORIAS_VIATICO.map((cat) => (
                      <tr key={cat}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{cat}</td>
                        {configuracion.cargos.map((c) => {
                          const tope = topesVigentes.find(
                            (t) => t.cargoCodigo === c.codigo && t.categoria === cat
                          );
                          const monto = tope?.montoMaximoPorMisionRD;
                          return (
                            <td key={c.codigo} className="px-4 py-2.5 text-right text-xs">
                              {monto === undefined ? (
                                <span className="text-slate-400">Sin tope</span>
                              ) : monto === 0 ? (
                                <div>
                                  <span className="inline-block rounded bg-rose-100 border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                                    No permitida ({formatRD(0, moneda)})
                                  </span>
                                  <div className="text-[10px] text-slate-400 mt-0.5">
                                    v{tope?.version} · {tope?.vigenciaDesde}
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <div className="font-semibold text-slate-900 tabular-nums">
                                    {formatRD(monto, moneda)}
                                  </div>
                                  <div className="text-[10px] text-slate-500 tabular-nums">
                                    v{tope?.version} · {tope?.vigenciaDesde}
                                    {tope?.esEjemploPendienteConfirmar && (
                                      <span className="ml-1 text-amber-700 font-semibold">
                                        (Ejemplo)
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {canEdit && onAgregarVigenciaTopeViatico && (
                <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Programar nueva vigencia de tope por cargo y categoría
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <label className="block">
                      <span className="font-semibold text-slate-600">Cargo</span>
                      <select
                        value={topeCargo}
                        onChange={(e) => setTopeCargo(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-sm"
                      >
                        {configuracion.cargos.map((c) => (
                          <option key={c.codigo} value={c.codigo}>
                            {resolverEtiquetaCargo(c.codigo, configuracion.cargos)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-600">Categoría</span>
                      <select
                        value={topeCategoria}
                        onChange={(e) => setTopeCategoria(e.target.value as CategoriaViatico)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-sm"
                      >
                        {CATEGORIAS_VIATICO.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-600">
                        Tope máximo por misión ({moneda})
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="50"
                        value={topeMonto}
                        onChange={(e) => setTopeMonto(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl text-sm tabular-nums bg-white"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-600">Vigencia desde</span>
                      <input
                        type="date"
                        value={topeVigencia}
                        onChange={(e) => setTopeVigencia(e.target.value)}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                      />
                    </label>
                  </div>

                  {Number(topeMonto) === 0 && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Aviso: un tope de {formatRD(0, moneda)} indica que la categoría{' '}
                      <strong>{topeCategoria}</strong> no está permitida para este cargo y exigirá
                      motivo de excedente al registrarse.
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(
                          () =>
                            onAgregarVigenciaTopeViatico({
                              cargoCodigo: topeCargo,
                              categoria: topeCategoria,
                              vigenciaDesde: topeVigencia,
                              montoMaximoPorMisionRD: Number(topeMonto),
                            }),
                          'Nueva vigencia de tope por cargo registrada.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Aplicar vigencia de tope
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 8. ANÁLISIS SATELITAL (GOOGLE EARTH ENGINE / NDVI) */}
          {seccion === 'satelite' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[#0F2942]">
                    <Satellite className="w-5 h-5 text-[#0284C7]" />
                    <h3 className="text-base font-bold">Análisis satelital</h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Vigencia activa: v{sateliteVigente.version} · desde {sateliteVigente.vigenciaDesde}
                    {' · '}
                    Estado actual: {sateliteVigente.habilitado ? 'Habilitado' : 'Deshabilitado'}
                    {!canEdit && ' · Vista en solo lectura'}
                  </p>
                </div>
              </div>

              {/* Aviso dinámico según tipo de cuenta + aviso fijo obligatorio */}
              <div
                role="status"
                className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                  satTipoCuenta === 'comercial'
                    ? 'border-sky-200 bg-[#F0F9FF] text-[#0F2942]'
                    : 'border-amber-200 bg-amber-50 text-amber-950'
                }`}
              >
                <div className="font-semibold mb-1">
                  {satTipoCuenta === 'comercial'
                    ? 'Cuenta configurada para uso comercial'
                    : 'Aviso de uso no comercial'}
                </div>
                <p>
                  {satTipoCuenta === 'comercial'
                    ? AVISO_USO_COMERCIAL_GEE
                    : AVISO_USO_NO_COMERCIAL_GEE}
                </p>
              </div>

              {satTipoCuenta === 'comercial' && (
                <p className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-2.5 text-[11px] text-slate-600 leading-relaxed">
                  Aviso fijo de referencia: {AVISO_USO_NO_COMERCIAL_GEE}
                </p>
              )}

              {!canEdit && (
                <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-2.5 text-xs text-slate-600">
                  Solo el Administrador puede modificar la activación, tipo de cuenta y límite diario de consultas satelitales.
                </div>
              )}

              {/* Interruptor Habilitar NDVI satelital */}
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900">
                    Habilitar NDVI satelital
                  </div>
                  <p className="text-xs text-slate-600">
                    Muestra el cálculo de índice de vegetación Sentinel-2 en proyectos y parcelas KMZ. Apagado por defecto.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={satHabilitado}
                  aria-label="Habilitar NDVI satelital"
                  disabled={!canEdit}
                  onClick={() => canEdit && setSatHabilitado((prev) => !prev)}
                  className={`inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap shrink-0 transition-colors ${
                    satHabilitado
                      ? 'border-[#0284C7] bg-[#0F2942] text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  } disabled:opacity-65 disabled:cursor-not-allowed`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                      satHabilitado ? 'bg-[#0284C7] justify-end' : 'bg-slate-300 justify-start'
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full bg-white shadow-sm" />
                  </span>
                  {satHabilitado ? 'Encendido' : 'Apagado'}
                </button>
              </div>

              {/* Parámetros: Tipo de cuenta, límite diario y vigencia */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <label className="block">
                  <span className="text-xs font-semibold text-slate-600">Tipo de cuenta</span>
                  <select
                    disabled={!canEdit}
                    value={satTipoCuenta}
                    onChange={(e) => setSatTipoCuenta(e.target.value as TipoCuentaSatelite)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                  >
                    {TIPOS_CUENTA_SATELITE.map((tipo) => (
                      <option key={tipo} value={tipo}>
                        {tipo === 'prueba' ? 'prueba (Uso no comercial)' : 'comercial'}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-slate-600">
                    Límite diario de consultas (1–500)
                  </span>
                  <input
                    type="number"
                    min={LIMITE_DIARIO_SATELITE_MIN}
                    max={LIMITE_DIARIO_SATELITE_MAX}
                    step={1}
                    disabled={!canEdit}
                    value={satLimiteDiario}
                    onChange={(e) => setSatLimiteDiario(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-semibold text-slate-600">Vigencia desde</span>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={satVigencia}
                    onChange={(e) => setSatVigencia(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                  />
                </label>
              </div>

              {canEdit && onAgregarVigenciaSatelite && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(
                        () =>
                          onAgregarVigenciaSatelite({
                            satelite: {
                              vigenciaDesde: satVigencia,
                              habilitado: satHabilitado,
                              tipoCuenta: satTipoCuenta,
                              limiteDiarioConsultas: Number(satLimiteDiario),
                            },
                            permitirMismaFecha: true,
                          }),
                        `Configuración satelital guardada (vigente desde ${satVigencia}).`
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Guardar vigencia satelital
                  </button>
                </div>
              )}

              {/* Historial de vigencias satelitales */}
              {(configuracion.satelite?.length ?? 0) > 0 && (
                <div className="border-t border-slate-200/80 pt-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Historial de vigencias satelitales
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                    {[...(configuracion.satelite ?? [])]
                      .sort((a, b) => b.version - a.version)
                      .map((ver) => (
                        <div
                          key={`${ver.version}-${ver.vigenciaDesde}`}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-slate-700 tabular-nums">
                            <span className="font-mono font-bold text-[#0F2942]">v{ver.version}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span>Desde {ver.vigenciaDesde}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span>Cuenta {ver.tipoCuenta}</span>
                          </div>
                          <div className="flex items-center gap-2 text-slate-600 tabular-nums">
                            <span>{ver.habilitado ? 'Habilitado' : 'Apagado'}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="font-mono">{ver.limiteDiarioConsultas} consultas/día</span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 8B. COMERCIAL Y LICITACIONES */}
          {seccion === 'comercial' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-[#0F2942]">
                    <Briefcase className="w-5 h-5 text-[#0284C7]" />
                    <h3 className="text-base font-bold">Comercial y Licitaciones</h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Vigencia activa: v{comercialVigente.version} · desde {comercialVigente.vigenciaDesde}
                    {!canEdit && ' · Vista en solo lectura'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 leading-relaxed space-y-1">
                <div className="font-bold">
                  {ETIQUETA_EJEMPLO_CONFIRMAR} · Validación legal pendiente (Ley 340-06 y DGCP)
                </div>
                <p>
                  Los plazos entre firma de contrato y formalización de cotización, las listas de
                  documentos requeridos y el uso del estado &ldquo;Desierta&rdquo; son parámetros de
                  ejemplo configurables. Deben ser validados por un especialista en compras públicas
                  (Ley 340-06 y reglamento DGCP) antes de uso comercial definitivo.
                </p>
              </div>

              {!canEdit && (
                <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-2.5 text-xs text-slate-600">
                  Vista en solo lectura para Coordinación. Solo el Administrador puede crear nuevas
                  vigencias de reglas comerciales.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Plazo formalizar pública (días)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!canEdit}
                    value={comPlazoPublica}
                    onChange={(e) => setComPlazoPublica(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-amber-700">
                    {ETIQUETA_EJEMPLO_CONFIRMAR}
                  </span>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Plazo formalizar privada (días)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!canEdit}
                    value={comPlazoPrivada}
                    onChange={(e) => setComPlazoPrivada(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-amber-700">
                    {ETIQUETA_EJEMPLO_CONFIRMAR}
                  </span>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Días para marcar estancada
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    disabled={!canEdit}
                    value={comDiasEstancamiento}
                    onChange={(e) => setComDiasEstancamiento(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">Por defecto: 10 días</span>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Antelación recordatorio (días)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    disabled={!canEdit}
                    value={comDiasAntelacion}
                    onChange={(e) => setComDiasAntelacion(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">Por defecto: 7 días</span>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">Vigencia desde</span>
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={comVigencia}
                    onChange={(e) => setComVigencia(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Prefijo de código de contrato
                  </span>
                  <input
                    type="text"
                    maxLength={12}
                    disabled={!canEdit}
                    value={comPrefijoContrato}
                    onChange={(e) => setComPrefijoContrato(e.target.value.toUpperCase())}
                    placeholder="PRY"
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl font-mono uppercase bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-amber-700">
                    {ETIQUETA_EJEMPLO_CONFIRMAR} · Ej.: PRY → PRY-2026-C001
                  </span>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Viáticos sobre contrato (%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    disabled={!canEdit}
                    value={comPctViaticosContrato}
                    onChange={(e) => setComPctViaticosContrato(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-amber-700">
                    {ETIQUETA_EJEMPLO_CONFIRMAR} · Defecto: 15%
                  </span>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Mínimo viáticos por proyecto (RD$)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="100"
                    disabled={!canEdit}
                    value={comMinViaticosContrato}
                    onChange={(e) => setComMinViaticosContrato(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-amber-700">
                    {ETIQUETA_EJEMPLO_CONFIRMAR} · Defecto: RD$ 5,000
                  </span>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Umbral crítico licitación (días)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={Number(comDiasAntelacion) || 90}
                    disabled={!canEdit}
                    value={comUmbralCriticoLic}
                    onChange={(e) => setComUmbralCriticoLic(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl tabular-nums bg-white disabled:bg-slate-50"
                  />
                  <span className="mt-1 block text-[11px] text-amber-700">
                    {ETIQUETA_EJEMPLO_CONFIRMAR} · Defecto: 2 días
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Documentos requeridos — Licitación pública (uno por línea)
                  </span>
                  <textarea
                    rows={5}
                    disabled={!canEdit}
                    value={comDocsPublica}
                    onChange={(e) => setComDocsPublica(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50 leading-relaxed"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">
                    Documentos requeridos — Proceso formal privado (uno por línea)
                  </span>
                  <textarea
                    rows={5}
                    disabled={!canEdit}
                    value={comDocsPrivada}
                    onChange={(e) => setComDocsPrivada(e.target.value)}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-xl bg-white disabled:bg-slate-50 leading-relaxed"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900">
                    Recordatorios automáticos por correo electrónico
                  </div>
                  <p className="text-xs text-slate-600">
                    Apagado por defecto. Solo prepara avisos si el contacto tiene correo como
                    preferencia y existe transporte de correo configurado en el servidor.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={comCorreoHabilitado}
                  aria-label="Habilitar recordatorios por correo"
                  disabled={!canEdit}
                  onClick={() => canEdit && setComCorreoHabilitado((prev) => !prev)}
                  className={`inline-flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap shrink-0 transition-colors ${
                    comCorreoHabilitado
                      ? 'border-[#0284C7] bg-[#0F2942] text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  } disabled:opacity-65 disabled:cursor-not-allowed`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                      comCorreoHabilitado ? 'bg-[#0284C7] justify-end' : 'bg-slate-300 justify-start'
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full bg-white shadow-sm" />
                  </span>
                  {comCorreoHabilitado ? 'Encendido' : 'Apagado'}
                </button>
              </div>

              {canEdit && onAgregarVigenciaComercial && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(
                        () =>
                          onAgregarVigenciaComercial({
                            comercial: {
                              vigenciaDesde: comVigencia,
                              plazoFormalizarCotizacionPorTipo: {
                                publica: Number(comPlazoPublica),
                                privada: Number(comPlazoPrivada),
                              },
                              documentosPorTipoLicitacion: {
                                publica: comDocsPublica
                                  .split(/\r?\n/)
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                                privada: comDocsPrivada
                                  .split(/\r?\n/)
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              },
                              diasEstancamiento: Number(comDiasEstancamiento),
                              diasAntelacionRecordatorio: Number(comDiasAntelacion),
                              umbralCriticoDiasLicitacion: Number(comUmbralCriticoLic),
                              recordatoriosCorreoHabilitados: comCorreoHabilitado,
                              prefijoContrato: comPrefijoContrato.trim().toUpperCase(),
                              porcentajeViaticosContrato: Number(comPctViaticosContrato),
                              minimoViaticosContratoRD: Number(comMinViaticosContrato),
                              esEjemploPendienteConfirmar: true,
                            },
                            permitirMismaFecha: true,
                          }),
                        `Configuración comercial guardada (vigente desde ${comVigencia}).`
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Guardar vigencia comercial
                  </button>
                </div>
              )}

              {(configuracion.comercial?.length ?? 0) > 0 && (
                <div className="border-t border-slate-200/80 pt-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Historial de vigencias comerciales
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                    {[...(configuracion.comercial ?? [])]
                      .sort((a, b) => b.version - a.version)
                      .map((ver) => (
                        <div
                          key={`${ver.version}-${ver.vigenciaDesde}`}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-slate-700 tabular-nums">
                            <span className="font-mono font-bold text-[#0F2942]">v{ver.version}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span>Desde {ver.vigenciaDesde}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span>
                              Plazo {ver.plazoFormalizarCotizacionPorTipo.publica}d pub /{' '}
                              {ver.plazoFormalizarCotizacionPorTipo.privada}d priv
                            </span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="font-mono">
                              {ver.prefijoContrato} · {ver.porcentajeViaticosContrato}% viát. (mín. RD${' '}
                              {ver.minimoViaticosContratoRD.toLocaleString('en-US')})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-slate-600 tabular-nums">
                            <span>Estanc. {ver.diasEstancamiento}d</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span>Antel. {ver.diasAntelacionRecordatorio}d</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span>{ver.recordatoriosCorreoHabilitados ? 'Correo ON' : 'Correo OFF'}</span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 9. ENSAYOS (PLACEHOLDER) */}
          {seccion === 'ensayos' && canEdit && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#0F2942]">
                <FlaskConical className="w-5 h-5 text-[#0284C7]" />
                <h3 className="text-base font-bold">Módulo de Ensayos</h3>
              </div>
              <p className="text-sm font-medium text-slate-700 bg-[#F8FAFC] border border-slate-200/70 rounded-xl px-4 py-4">
                Parámetros de evaluación estructural: próximamente
              </p>
            </div>
          )}

          {/* 9. AYUDA Y TUTORIAL */}
          {seccion === 'ayuda' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Ayuda y Tutorial por Perfil</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Revisa la guía visual rápida correspondiente a tu rol o reinicia el asistente de
                  puesta en marcha.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                  <div className="text-sm font-bold text-slate-900">Tutorial visual del perfil</div>
                  <p className="text-xs text-slate-600">
                    Tarjetas visuales con los flujos clave para el rol activo ({rol}).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onAbrirTutorial}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F2942] hover:bg-[#0284C7] text-white text-xs font-semibold rounded-xl whitespace-nowrap"
                    >
                      <BookOpen className="w-4 h-4" />
                      Abrir tutorial visual
                    </button>
                    <button
                      type="button"
                      onClick={() => generarPdfGuiaUsoPorRol(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-[#0F2942] text-xs font-semibold rounded-xl whitespace-nowrap"
                    >
                      <Download className="w-4 h-4 text-[#0284C7]" />
                      Descargar guía por rol (PDF)
                    </button>
                  </div>
                </div>

                {canEdit && (
                  <div className="border border-slate-200/70 bg-[#F8FAFC] rounded-xl p-4 space-y-3">
                    <div className="text-sm font-bold text-slate-900">
                      Asistente de configuración inicial (Onboarding)
                    </div>
                    <p className="text-xs text-slate-600">
                      {isDemo
                        ? 'Modo demo activo: incluye el paso opcional para importar un KMZ de prueba.'
                        : 'Modo producción: guía paso a paso sin generar datos ficticios.'}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(
                          onReiniciarOnboarding,
                          'Asistente de configuración reiniciado en tu panel Hoy.'
                        )
                      }
                      className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl whitespace-nowrap"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Reiniciar asistente
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
