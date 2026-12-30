import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Briefcase,
  Building2,
  Calculator,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  Compass,
  FileUp,
  FolderKanban,
  FolderPlus,
  HelpCircle,
  History,
  Home,
  Layers,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  PlusCircle,
  Receipt,
  RefreshCw,
  Route,
  Settings,
  Truck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AdminHoyView } from './components/AdminHoyView';
import { AgendaView } from './components/AgendaView';
import { AuditoriaView } from './components/AuditoriaView';
import { AuthGate } from './components/AuthGate';
import {
  AlertaPushCampoOverlay,
  AvisoVisualCampoBanner,
} from './components/AvisoRutaCampoPush';
import { CatalogosView } from './components/CatalogosView';
import { CartaRutaMisionView } from './components/CartaRutaMisionView';
import { ComercialPipelineView } from './components/ComercialPipelineView';
import { ConfiguracionView } from './components/ConfiguracionView';
import { DwgPlanViewer } from './components/DwgPlanViewer';
import { KmzImportModal } from './components/KmzImportModal';
import { KmzOsmViewer } from './components/KmzOsmViewer';
import { MobileExpenseCaptureModal } from './components/MobileExpenseCaptureModal';
import { NotificationCenterButton } from './components/NotificationCenterButton';
import { NuevoProyectoModal } from './components/NuevoProyectoModal';
import { OfflineSyncBanner } from './components/OfflineSyncBanner';
import { OnboardingWizardModal } from './components/OnboardingWizardModal';
import { PresupuestosView } from './components/PresupuestosView';
import { ProyectosView } from './components/ProyectosView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ResourceConflictModal } from './components/ResourceConflictModal';
import { RouteServicesCalculator } from './components/RouteServicesCalculator';
import { SiriusEmblem } from './components/SiriusLogo';
import { AppShellSkeleton } from './components/Skeletons';
import { TecnicoAgendaView } from './components/tecnico/TecnicoAgendaView';
import { FotoCampoStatusBar } from './components/tecnico/FotoCampoStatusBar';
import { TecnicoBitacoraModal } from './components/tecnico/TecnicoBitacoraModal';
import { TecnicoHoyView } from './components/tecnico/TecnicoHoyView';
import { TecnicoReportarSelectorModal } from './components/tecnico/TecnicoReportarSelectorModal';
import { TecnicoRutaDetalleView } from './components/tecnico/TecnicoRutaDetalleView';
import { TecnicoRutasView } from './components/tecnico/TecnicoRutasView';
import { TecnicoTransicionModal } from './components/tecnico/TecnicoTransicionModal';
import { TecnicoViaticosView } from './components/tecnico/TecnicoViaticosView';
import { TutorialVisualModal } from './components/TutorialVisualModal';
import { ThemeToggleButton } from './components/ThemeToggleButton';
import { AsistenteChatWidget } from './components/AsistenteChatWidget';
import { NotificacionesVencimientoToast } from './components/NotificacionesVencimientoToast';
import { VencimientosProactivosPanel } from './components/VencimientosProactivosPanel';
import { ViaticosView } from './components/ViaticosView';
import { parsePublicShareToken, PublicShareRoute } from './routes/publico';
import {
  calcularAlertasComerciales,
  calcularNotificacionesVencimiento,
  cargarAlertasLeidas,
  cargarEstadoNotificacionesVencimiento,
  cargarEventosPushCampo,
  cargarPreferenciasPushCampo,
  crearEventoCampoPush,
  detectarConflictosAsignacion,
  dispararNotificacionNavegadorVencimiento,
  enviarNotificacionBrowserPush,
  esAccionPermitidaParaRol,
  filtrarNotificacionesVencimientoActivas,
  generarAlertasOperativasAdmin,
  generarAlertasOperativasTecnico,
  guardarAlertasLeidas,
  guardarEstadoNotificacionesVencimiento,
  guardarPreferenciasPushCampo,
  mapEventoCampoPushAAlertaOperativa,
  marcarEventoCampoLeido,
  marcarNotificacionVencimientoVista,
  marcarTodosEventosCampoLeidos,
  obtenerFechaDispositivoIso,
  obtenerFechaHoyAST,
  obtenerPermisoBrowserPush,
  obtenerReglasComercialesVigentes,
  obtenerRutasAsignadasAUsuario,
  ocultarTarjetaOnboarding,
  posponerNotificacionVencimiento,
  puedeCrearOEditarOperacion,
  puedeGestionarComercial,
  puedeVerAuditoria,
  puedeVerConfiguracion,
  PUSH_CAMPO_CHANNEL_NAME,
  PUSH_CAMPO_CUSTOM_EVENT,
  reactivarNotificacionVencimiento,
  registrarEventoCampoPush,
  reiniciarOnboarding,
  reproducirTonoPushSimulado,
  resolverPersonalYCargoUsuario,
  sanitizarCategoriaViatico,
  sanitizarTipoOportunidad,
  seleccionarPasoOnboarding,
  solicitarPermisoBrowserPush,
  type AccionAsistentePropuesta,
  type AlertaOperativa,
  type ContextoAppAsistente,
  type EstadoNotificacionesVencimiento,
  type EventoCampoPush,
  type NotificacionVencimientoItem,
  type PreferenciasPushCampo,
  type PreferenciasVencimientos,
  type TipoEventoCampoPush,
} from './domain';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useOperacionEmpresa } from './hooks/useOperacionEmpresa';
import { readStoredTheme, setGlobalTheme } from './hooks/useTheme';
import {
  GOOGLE_MAPS_API_KEY,
  GMP_QUOTA_EVENT,
  GoogleMapsProviderFlagContext,
} from './utils/googleMaps';
import { useFotosCampoSync } from './services/FotoCampoSyncManager';
import { consultarEstadoSateliteServidor } from './services/sateliteService';
import type {
  AreaUnit,
  CategoriaViatico,
  ConflictDetail,
  GeoPoint,
  OnboardingPasoId,
  OverrideConflicto,
  RegistroCheckInCampo,
  ReglasCapturaViaticosTecnico,
  Ruta,
  RutaTecnico,
  SeccionConfiguracion,
  Servicio,
  ServicioTecnico,
  Viatico,
} from './types/domain';
import { formatRD, formatSantoDomingoAST, latLonToUtm19N } from './utils/geodesy';
import type { ParsedDwgPlan } from './utils/dwgParser';
import { parseKmzOrKmlFile, type ParsedKmzResult } from './utils/kmzParser';
import { usePwaUpdateStatus } from './utils/pwaUpdater';

type AdminTab =
  | 'hoy'
  | 'comercial'
  | 'proyectos'
  | 'presupuestos'
  | 'agenda'
  | 'carta_ruta'
  | 'rutas'
  | 'map'
  | 'viaticos'
  | 'catalogos'
  | 'auditoria'
  | 'configuracion';

type TecnicoTab =
  | 'hoy'
  | 'carta_ruta'
  | 'rutas_tecnico'
  | 'ruta_detalle'
  | 'agenda_tecnico'
  | 'viaticos_tecnico';

function AppContent() {
  const [publicShareToken, setPublicShareToken] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parsePublicShareToken(window.location.pathname) : null
  );

  useEffect(() => {
    const syncPublicPath = () => {
      setPublicShareToken(parsePublicShareToken(window.location.pathname));
    };
    window.addEventListener('popstate', syncPublicPath);
    return () => window.removeEventListener('popstate', syncPublicPath);
  }, []);

  const isOnline = useOnlineStatus();
  const viewerFileInputRef = useRef<HTMLInputElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const adminCenterScrollRef = useRef<HTMLDivElement>(null);
  const tecnicoCenterScrollRef = useRef<HTMLDivElement>(null);

  const {
    sesion,
    empresasDisponibles,
    requiereElegirEmpresa,
    proyeccion,
    configuracion,
    cargos,
    combustiblesVigentes,
    serviciosVigentes,
    factoresTerrenoVigentes,
    reglasViaticosVigentes,
    rendimientoFlotaVigente,
    sateliteConfigVigente,
    onboarding,
    tutorialesPerfil,
    tutorialesVistos,
    isLoadingSnapshot,
    errorSnapshot,
    isSyncing,
    avisosLww,
    pendingCounts,
    hasConflict,
    isDemoActivo,
    cuentasDemo,
    iniciarSesion,
    entrarConCacheOffline,
    seleccionarEmpresa,
    cerrarSesion,
    refrescar,
    sincronizarAhora,
    marcarTutorialVisto,
    descartarAvisosLww,
    actions,
  } = useOperacionEmpresa(isOnline);

  const fotosSync = useFotosCampoSync({
    empresaId: proyeccion?.snapshot.empresa.id ?? sesion?.empresaActivaId ?? '',
    sessionToken: sesion?.token ?? '',
    isOnline,
  });

  const pwaUpdate = usePwaUpdateStatus();

  const [adminTab, setAdminTab] = useState<AdminTab>('hoy');
  const [auditoriaInitialMode, setAuditoriaInitialMode] = useState<'bitacora' | 'alertas'>('bitacora');
  const [alertasLeidasIds, setAlertasLeidasIds] = useState<Set<string>>(() => new Set());
  const [comercialDeepLink, setComercialDeepLink] = useState<{
    subVista: 'pipeline' | 'licitaciones' | 'clientes';
    soloVencimientos?: boolean;
    oportunidadId?: string | null;
    token: number;
  }>({ subVista: 'pipeline', token: 0 });
  const [estadoVencimientos, setEstadoVencimientos] =
    useState<EstadoNotificacionesVencimiento>(() =>
      cargarEstadoNotificacionesVencimiento('', '')
    );
  const [toastVencimientoVisible, setToastVencimientoVisible] = useState(false);
  const [toastVencimientoItemsOverride, setToastVencimientoItemsOverride] = useState<
    NotificacionVencimientoItem[] | null
  >(null);
  const vencimientoAutoDisparadoRef = useRef<string>('');
  const [isAsistenteOpen, setIsAsistenteOpen] = useState(false);
  const [tecnicoTab, setTecnicoTab] = useState<TecnicoTab>('hoy');
  const [tecnicoRutaDetalleId, setTecnicoRutaDetalleId] = useState<string>('');

  useEffect(() => {
    if (adminCenterScrollRef.current) {
      adminCenterScrollRef.current.scrollTop = 0;
    }
  }, [adminTab]);

  useEffect(() => {
    if (tecnicoCenterScrollRef.current) {
      tecnicoCenterScrollRef.current.scrollTop = 0;
    }
  }, [tecnicoTab]);
  const [configSeccionInicial, setConfigSeccionInicial] = useState<SeccionConfiguracion | undefined>(
    undefined
  );
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);

  const [selectedRutaId, setSelectedRutaId] = useState<string>('');
  const [areaUnit, setAreaUnit] = useState<AreaUnit>('tareas');

  const [standaloneKmz, setStandaloneKmz] = useState<ParsedKmzResult | null>(null);
  const [mapViewerMode, setMapViewerMode] = useState<'cartografia' | 'planos'>('cartografia');
  const [loadedDwgPlan, setLoadedDwgPlan] = useState<ParsedDwgPlan | null>(null);
  const [preloadedKmzForModal, setPreloadedKmzForModal] = useState<ParsedKmzResult | null>(null);
  const [defaultProyectoModal, setDefaultProyectoModal] = useState<string | undefined>(undefined);
  const [isKmzModalOpen, setIsKmzModalOpen] = useState(false);
  const [isNuevoProyectoModalOpen, setIsNuevoProyectoModalOpen] = useState(false);
  const [initialProyectoId, setInitialProyectoId] = useState<string | null>(null);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingViatico, setEditingViatico] = useState<Viatico | null>(null);
  const [expenseDefaultProyectoId, setExpenseDefaultProyectoId] = useState<string | undefined>(
    undefined
  );
  const [expenseDefaultRutaId, setExpenseDefaultRutaId] = useState<string | undefined>(undefined);
  const [expenseDefaultMisionId, setExpenseDefaultMisionId] = useState<string | undefined>(
    undefined
  );
  const [expenseDefaultCategory, setExpenseDefaultCategory] = useState<
    CategoriaViatico | undefined
  >(undefined);
  const [expenseDefaultNotes, setExpenseDefaultNotes] = useState<string | undefined>(undefined);

  // Modales exclusivos de campo para técnico
  const [isReportarSelectorOpen, setIsReportarSelectorOpen] = useState(false);
  const [isBitacoraModalOpen, setIsBitacoraModalOpen] = useState(false);
  const [bitacoraDefaultServicioId, setBitacoraDefaultServicioId] = useState<string | undefined>(
    undefined
  );
  const [transicionServicioId, setTransicionServicioId] = useState<string | null>(null);
  const [tecnicoSuccessBanner, setTecnicoSuccessBanner] = useState<string | null>(null);

  // Conflicto diferido al crear asignación opcional desde el wizard KMZ (admin/coordinador)
  const [pendingKmzAsig, setPendingKmzAsig] = useState<{
    rutaId: string;
    fechaInicio: string;
    fechaFin: string;
    cuadrillaId: string;
    vehiculoIds: string[];
    equipoIds: string[];
  } | null>(null);
  const [kmzAsigConflictos, setKmzAsigConflictos] = useState<ConflictDetail[]>([]);

  const [liveGpsPoint, setLiveGpsPoint] = useState<GeoPoint | null>(null);
  const [isCapturingGps, setIsCapturingGps] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [credencialesSateliteDisponibles, setCredencialesSateliteDisponibles] = useState(false);
  const [consultasSateliteHoy, setConsultasSateliteHoy] = useState<number | undefined>(undefined);
  const [eventosCampoPush, setEventosCampoPush] = useState<EventoCampoPush[]>([]);
  const [pushActivosIds, setPushActivosIds] = useState<string[]>([]);
  const [preferenciasPush, setPreferenciasPush] = useState<PreferenciasPushCampo>({
    sonidoActivo: true,
    notificacionBrowserActiva: false,
  });
  const [permisoBrowserPush, setPermisoBrowserPush] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >(() => obtenerPermisoBrowserPush());
  const pushTimeoutsRef = useRef<Map<string, number>>(new Map());
  const seenPushIdsRef = useRef<Set<string>>(new Set());
  const pushPrefsRef = useRef<PreferenciasPushCampo>(preferenciasPush);
  useEffect(() => {
    pushPrefsRef.current = preferenciasPush;
  }, [preferenciasPush]);

  const [isSidebarExpanded, setIsSidebarExpanded] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sirius_sidebar_expanded') === 'true';
    } catch {
      return false;
    }
  });
  const [isTecnicoSidebarExpanded, setIsTecnicoSidebarExpanded] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('sirius_tecnico_sidebar_expanded');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isTecnicoMenuOpen, setIsTecnicoMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const showTecnicoSuccess = (msg: string) => {
    setTecnicoSuccessBanner(msg);
    showToast(msg);
    setTimeout(() => {
      setTecnicoSuccessBanner((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  // Al iniciar sesión o cambiar de empresa: Admin y Coordinador abren en Inicio ('hoy'), Técnico en 'hoy'
  useEffect(() => {
    if (!sesion) return;
    setConfigSeccionInicial(undefined);
    setIsOnboardingOpen(false);
    if (sesion.rolActivo === 'tecnico') {
      setTecnicoTab('hoy');
      setTecnicoRutaDetalleId('');
    } else {
      setAdminTab('hoy');
    }
  }, [sesion?.usuario.id, sesion?.empresaActivaId, sesion?.rolActivo]);

  // Abrir automáticamente el tutorial visual la primera vez que el perfil ingresa
  const hasProyeccion = Boolean(proyeccion);
  useEffect(() => {
    if (!sesion || requiereElegirEmpresa || !hasProyeccion) return;
    if (!tutorialesVistos[sesion.rolActivo]) {
      setIsTutorialOpen(true);
    }
  }, [
    sesion?.usuario.id,
    sesion?.empresaActivaId,
    sesion?.rolActivo,
    requiereElegirEmpresa,
    hasProyeccion,
    tutorialesVistos,
  ]);

  // Mantener ruta activa seleccionada al actualizar snapshot
  useEffect(() => {
    if (!proyeccion) return;
    const rutas = proyeccion.snapshot.rutas;
    setSelectedRutaId((prev) =>
      prev && rutas.some((r) => r.id === prev) ? prev : rutas[0]?.id || ''
    );
  }, [proyeccion]);

  // Jakob's law: Escape cierra drawers móviles abiertos
  useEffect(() => {
    if (!isMobileDrawerOpen && !isTecnicoMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileDrawerOpen(false);
        setIsTecnicoMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMobileDrawerOpen, isTecnicoMenuOpen]);

  useEffect(() => {
    if (!sesion?.token || !isOnline) {
      setCredencialesSateliteDisponibles(false);
      return;
    }
    let active = true;
    consultarEstadoSateliteServidor(sesion.token)
      .then((estado) => {
        if (!active) return;
        setCredencialesSateliteDisponibles(estado.credencialesDisponibles);
        setConsultasSateliteHoy(estado.consultasHoy);
      })
      .catch(() => {
        if (!active) return;
        setCredencialesSateliteDisponibles(false);
      });
    return () => {
      active = false;
    };
  }, [sesion?.token, isOnline]);

  const handleCerrarTutorial = () => {
    setIsTutorialOpen(false);
    marcarTutorialVisto();
  };

  const handleLogin = async (email: string, password: string) => {
    const nuevaSesion = await iniciarSesion(email, password);
    if (nuevaSesion.rolActivo === 'tecnico') {
      setTecnicoTab('hoy');
    } else {
      setAdminTab('hoy');
    }
  };

  const handleEntrarConCacheOffline = async () => {
    const guardada = await entrarConCacheOffline();
    if (!guardada) return;
    if (guardada.rolActivo === 'tecnico') {
      setTecnicoTab('hoy');
    } else {
      setAdminTab('hoy');
    }
    showToast('Sesión restaurada desde caché offline.');
  };

  useEffect(() => {
    if (!isAccountMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAccountMenuOpen]);

  const toggleSidebarExpanded = () => {
    setIsSidebarExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sirius_sidebar_expanded', String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const toggleTecnicoSidebarExpanded = () => {
    setIsTecnicoSidebarExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('sirius_tecnico_sidebar_expanded', String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const handleSeleccionarEmpresa = async (empresaId: string) => {
    setIsAccountMenuOpen(false);
    const actualizada = await seleccionarEmpresa(empresaId);
    if (actualizada.rolActivo === 'tecnico') {
      setTecnicoTab('hoy');
    } else {
      setAdminTab('hoy');
    }
  };

  const handleCerrarSesion = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setIsAccountMenuOpen(false);
    try {
      await cerrarSesion();
      setSelectedRutaId('');
      setTecnicoRutaDetalleId('');
      setStandaloneKmz(null);
      setPreloadedKmzForModal(null);
      setLoadedDwgPlan(null);
      setDefaultProyectoModal(undefined);
      setIsKmzModalOpen(false);
      setIsExpenseModalOpen(false);
      setEditingViatico(null);
      setExpenseDefaultProyectoId(undefined);
      setExpenseDefaultRutaId(undefined);
      setExpenseDefaultMisionId(undefined);
      setExpenseDefaultCategory(undefined);
      setExpenseDefaultNotes(undefined);
      setIsReportarSelectorOpen(false);
      setIsBitacoraModalOpen(false);
      setBitacoraDefaultServicioId(undefined);
      setTransicionServicioId(null);
      setPendingKmzAsig(null);
      setKmzAsigConflictos([]);
      setConfigSeccionInicial(undefined);
      setAuditoriaInitialMode('bitacora');
      setAlertasLeidasIds(new Set());
      setEventosCampoPush([]);
      setPushActivosIds([]);
      seenPushIdsRef.current.clear();
      pushTimeoutsRef.current.forEach((timerId) => window.clearTimeout(timerId));
      pushTimeoutsRef.current.clear();
      setIsOnboardingOpen(false);
      setIsTutorialOpen(false);
      setTecnicoSuccessBanner(null);
      setToastMessage(null);
    } finally {
      setIsSigningOut(false);
    }
  };

  const handleSyncNow = async () => {
    try {
      const res = await sincronizarAhora();
      void fotosSync.reintentarTodo();
      if (!res) return;
      const extraOcr =
        res.ocrProcesados > 0 ? ` (${res.ocrProcesados} recibo(s) OCR procesados)` : '';
      const extraLww =
        res.sobrescritosLocales.length > 0
          ? ` · ${res.sobrescritosLocales.length} cambio(s) local(es) actualizado(s) por versión más reciente`
          : '';
      showToast(`Sincronización completada${extraOcr}${extraLww}.`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo completar la sincronización.');
    }
  };

  const rutasAsignadasAdminIds = useMemo(() => {
    if (!sesion || !proyeccion || proyeccion.rol === 'tecnico') return new Set<string>();
    const snap = proyeccion.snapshot;
    const mem = sesion.membresias.find((m) => m.empresaId === snap.empresa.id);
    return obtenerRutasAsignadasAUsuario({
      usuarioId: sesion.usuario.id,
      personalIdMembresia: mem?.personalId,
      personal: snap.personal,
      cuadrillas: snap.cuadrillas,
      asignaciones: snap.asignaciones,
    });
  }, [sesion, proyeccion]);

  useEffect(() => {
    if (!sesion || !proyeccion) {
      setAlertasLeidasIds(new Set());
      return;
    }
    setAlertasLeidasIds(cargarAlertasLeidas(proyeccion.snapshot.empresa.id, sesion.usuario.id));
  }, [sesion?.usuario.id, proyeccion?.snapshot.empresa.id]);

  const activeEmpresaId = proyeccion?.snapshot.empresa.id ?? '';
  const activeUsuarioId = sesion?.usuario.id ?? '';

  const desencadenarPushOverlay = useCallback((evento: EventoCampoPush, conAudio = true) => {
    if (seenPushIdsRef.current.has(evento.id)) return;
    seenPushIdsRef.current.add(evento.id);
    if (seenPushIdsRef.current.size > 150) {
      const oldest = seenPushIdsRef.current.values().next().value;
      if (oldest) seenPushIdsRef.current.delete(oldest);
    }

    setPushActivosIds((prev) => [evento.id, ...prev.filter((id) => id !== evento.id)].slice(0, 3));
    const existente = pushTimeoutsRef.current.get(evento.id);
    if (existente) window.clearTimeout(existente);
    const timer = window.setTimeout(() => {
      setPushActivosIds((prev) => prev.filter((id) => id !== evento.id));
      pushTimeoutsRef.current.delete(evento.id);
    }, 9500);
    pushTimeoutsRef.current.set(evento.id, timer);

    if (conAudio && pushPrefsRef.current.sonidoActivo) {
      reproducirTonoPushSimulado(evento.tipo);
    }
    if (conAudio && pushPrefsRef.current.notificacionBrowserActiva) {
      enviarNotificacionBrowserPush(evento);
    }
  }, []);

  useEffect(() => {
    if (!activeEmpresaId || !activeUsuarioId) {
      setEventosCampoPush([]);
      setPushActivosIds([]);
      return;
    }

    const cargados = cargarEventosPushCampo(activeEmpresaId);
    setEventosCampoPush(cargados);
    setPreferenciasPush(cargarPreferenciasPushCampo(activeUsuarioId));
    setPermisoBrowserPush(obtenerPermisoBrowserPush());

    // Si hay avisos recientes no leídos emitidos por otro usuario/rol, mostrarlos como push al entrar
    const ahoraMs = Date.now();
    const recientesNoLeidos = cargados.filter((ev) => {
      if (ev.leidoPorUsuarioIds.includes(activeUsuarioId)) return false;
      if (ev.tecnicoUsuarioId === activeUsuarioId) return false;
      const ts = Date.parse(ev.timestampIso);
      return Number.isFinite(ts) && ahoraMs - ts <= 12 * 3600 * 1000;
    });
    for (const ev of recientesNoLeidos.slice(0, 2).reverse()) {
      desencadenarPushOverlay(ev, false);
    }

    const recibirEvento = (ev: EventoCampoPush) => {
      if (!ev || ev.empresaId !== activeEmpresaId) return;
      setEventosCampoPush(cargarEventosPushCampo(activeEmpresaId));
      desencadenarPushOverlay(ev, true);
    };

    const handleCustom = (event: Event) => {
      const detail = (event as CustomEvent<EventoCampoPush>).detail;
      if (detail) recibirEvento(detail);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== `sirius_push_campo_v1:${activeEmpresaId}`) return;
      const actualizados = cargarEventosPushCampo(activeEmpresaId);
      setEventosCampoPush(actualizados);
      const masReciente = actualizados[0];
      if (masReciente && !masReciente.leidoPorUsuarioIds.includes(activeUsuarioId)) {
        desencadenarPushOverlay(masReciente, true);
      }
    };

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(PUSH_CAMPO_CHANNEL_NAME);
        channel.onmessage = (msg: MessageEvent<EventoCampoPush>) => {
          if (msg.data) recibirEvento(msg.data);
        };
      }
    } catch {
      channel = null;
    }

    window.addEventListener(PUSH_CAMPO_CUSTOM_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener(PUSH_CAMPO_CUSTOM_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
      if (channel) channel.close();
    };
  }, [activeEmpresaId, activeUsuarioId, desencadenarPushOverlay]);

  useEffect(() => {
    const timers = pushTimeoutsRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const alertasOperativas: AlertaOperativa[] = useMemo(() => {
    if (!sesion || !proyeccion) return [];
    const alertasPush = eventosCampoPush
      .slice(0, 8)
      .map((ev) => mapEventoCampoPushAAlertaOperativa(ev, proyeccion.rol));
    const alertasBase =
      proyeccion.rol === 'tecnico'
        ? generarAlertasOperativasTecnico({
            snapshot: proyeccion.snapshot,
            usuarioId: sesion.usuario.id,
            pendingCount: pendingCounts.total,
            hasConflict,
          })
        : generarAlertasOperativasAdmin({
            snapshot: proyeccion.snapshot,
            pendingCount: pendingCounts.total,
            hasConflict,
          });
    return [...alertasPush, ...alertasBase];
  }, [sesion, proyeccion, pendingCounts.total, hasConflict, eventosCampoPush]);

  const alertasNoLeidasCount = useMemo(
    () => alertasOperativas.filter((a) => !alertasLeidasIds.has(a.id)).length,
    [alertasOperativas, alertasLeidasIds]
  );

  const handleMarcarAlertaLeida = (alertaId: string) => {
    if (!sesion || !proyeccion) return;
    if (alertaId.startsWith('push-campo-')) {
      setEventosCampoPush(
        marcarEventoCampoLeido(proyeccion.snapshot.empresa.id, alertaId, sesion.usuario.id)
      );
      setPushActivosIds((prev) => prev.filter((id) => id !== alertaId));
    }
    setAlertasLeidasIds((prev) => {
      if (prev.has(alertaId)) return prev;
      const next = new Set(prev);
      next.add(alertaId);
      guardarAlertasLeidas(proyeccion.snapshot.empresa.id, sesion.usuario.id, next);
      return next;
    });
  };

  const handleMarcarTodasAlertasLeidas = () => {
    if (!sesion || !proyeccion) return;
    setEventosCampoPush(
      marcarTodosEventosCampoLeidos(proyeccion.snapshot.empresa.id, sesion.usuario.id)
    );
    setPushActivosIds([]);
    setAlertasLeidasIds((prev) => {
      const next = new Set(prev);
      for (const a of alertasOperativas) next.add(a.id);
      guardarAlertasLeidas(proyeccion.snapshot.empresa.id, sesion.usuario.id, next);
      return next;
    });
  };

  const emitirEventoRutaCampo = useCallback(
    (params: {
      tipo: TipoEventoCampoPush;
      servicioId: string;
      servicioFallback?: Servicio | ServicioTecnico | null;
      rutaFallback?: Ruta | RutaTecnico | null;
      checkInOut?: RegistroCheckInCampo;
      simulado?: boolean;
    }) => {
      if (!sesion || !proyeccion) return;
      const snap = proyeccion.snapshot;
      const srv =
        (snap.servicios as Array<Servicio | ServicioTecnico>).find(
          (s) => s.id === params.servicioId
        ) ?? params.servicioFallback;
      const ruta =
        (snap.rutas as Array<Ruta | RutaTecnico>).find(
          (r) => r.id === (srv?.rutaId ?? params.rutaFallback?.id)
        ) ?? params.rutaFallback;
      const proy = snap.proyectos.find((p) => p.id === ruta?.proyectoId);

      const evento = crearEventoCampoPush({
        empresaId: snap.empresa.id,
        tipo: params.tipo,
        rutaId: ruta?.id ?? 'ruta-campo',
        codigoParcela: ruta?.codigoParcela ?? 'PAR-CAMPO',
        rutaNombre: ruta?.nombre ?? 'Ruta de levantamiento',
        proyectoId: proy?.id ?? ruta?.proyectoId ?? '',
        proyectoNombre: proy?.nombre ?? 'Proyecto operativo',
        servicioId: srv?.id ?? params.servicioId,
        servicioNombre: srv?.nombre ?? 'Levantamiento topográfico',
        tecnicoUsuarioId: sesion.usuario.id,
        tecnicoNombre: sesion.usuario.nombre,
        checkInOut: params.checkInOut,
        simulado: params.simulado,
      });

      const actualizados = registrarEventoCampoPush(evento);
      setEventosCampoPush(actualizados);
    },
    [sesion, proyeccion]
  );

  const simularPushRutaCampo = useCallback(
    (tipo: TipoEventoCampoPush) => {
      if (!sesion || !proyeccion) return;
      const snap = proyeccion.snapshot;
      const servicios = snap.servicios as Array<Servicio | ServicioTecnico>;
      const rutas = snap.rutas as Array<Ruta | RutaTecnico>;

      const estadoObjetivo = tipo === 'inicio_campo' ? 'programado' : 'en_campo';
      const servicioElegido =
        servicios.find((s) => s.estado === estadoObjetivo) ??
        servicios.find((s) => s.estado === 'en_campo' || s.estado === 'programado') ??
        servicios[0];
      const rutaElegida =
        rutas.find((r) => r.id === servicioElegido?.rutaId) ?? rutas[0];
      const proyElegido = snap.proyectos.find((p) => p.id === rutaElegida?.proyectoId);

      const tecnicoSimuladoNombre =
        proyeccion.rol === 'tecnico'
          ? sesion.usuario.nombre
          : snap.personal.find((p) => p.cargo === 'tecnico' || p.cargo === 'topografo')?.nombre ??
            sesion.usuario.nombre;

      const checkInSimulado: RegistroCheckInCampo | undefined = rutaElegida
        ? {
            lat: rutaElegida.centroid.lat,
            lon: rutaElegida.centroid.lon,
            easting: rutaElegida.centroid.easting,
            northing: rutaElegida.centroid.northing,
            zone: rutaElegida.centroid.zone || '19Q',
            precisionM: 8,
            distanciaBordeM: tipo === 'inicio_campo' ? 0 : 12,
            dentroPoligono: tipo === 'inicio_campo',
            estadoGeocerca: 'en_parcela',
            capturadoEnIso: new Date().toISOString(),
            capturadoEnAST: '',
          }
        : undefined;

      const evento = crearEventoCampoPush({
        empresaId: snap.empresa.id,
        tipo,
        rutaId: rutaElegida?.id ?? 'ruta-simulada',
        codigoParcela: rutaElegida?.codigoParcela ?? 'PAR-SIM-01',
        rutaNombre: rutaElegida?.nombre ?? 'Parcela Demo Norte',
        proyectoId: proyElegido?.id ?? rutaElegida?.proyectoId ?? '',
        proyectoNombre: proyElegido?.nombre ?? 'Operación en Campo',
        servicioId: servicioElegido?.id ?? 'srv-simulado',
        servicioNombre: servicioElegido?.nombre ?? 'Levantamiento Topográfico GNSS',
        tecnicoUsuarioId: sesion.usuario.id,
        tecnicoNombre: tecnicoSimuladoNombre,
        checkInOut: checkInSimulado,
        simulado: true,
      });

      const actualizados = registrarEventoCampoPush(evento);
      setEventosCampoPush(actualizados);
    },
    [sesion, proyeccion]
  );

  const handleCambiarPreferenciasPush = (prefs: PreferenciasPushCampo) => {
    setPreferenciasPush(prefs);
    if (sesion?.usuario.id) {
      guardarPreferenciasPushCampo(sesion.usuario.id, prefs);
    }
  };

  const handleSolicitarPermisoBrowserPush = async () => {
    const permiso = await solicitarPermisoBrowserPush();
    setPermisoBrowserPush(permiso);
    if (permiso === 'granted') {
      handleCambiarPreferenciasPush({
        ...preferenciasPush,
        notificacionBrowserActiva: true,
      });
      showToast('Notificaciones push del navegador activadas.');
    } else if (permiso === 'denied') {
      showToast('Permiso de notificaciones bloqueado en el navegador.');
    }
  };

  const handleMarcarPushLeido = (eventoId: string) => {
    if (!sesion || !proyeccion) return;
    setEventosCampoPush(
      marcarEventoCampoLeido(proyeccion.snapshot.empresa.id, eventoId, sesion.usuario.id)
    );
    setPushActivosIds((prev) => prev.filter((id) => id !== eventoId));
    handleMarcarAlertaLeida(eventoId);
  };

  const handleMarcarTodosPushLeidos = () => {
    if (!sesion || !proyeccion) return;
    setEventosCampoPush(
      marcarTodosEventosCampoLeidos(proyeccion.snapshot.empresa.id, sesion.usuario.id)
    );
    setPushActivosIds([]);
  };

  const handleDismissPushOverlay = (eventoId: string) => {
    setPushActivosIds((prev) => prev.filter((id) => id !== eventoId));
    const timer = pushTimeoutsRef.current.get(eventoId);
    if (timer) {
      window.clearTimeout(timer);
      pushTimeoutsRef.current.delete(eventoId);
    }
    handleMarcarPushLeido(eventoId);
  };

  const eventosPushActivosOverlay = useMemo(
    () =>
      pushActivosIds
        .map((id) => eventosCampoPush.find((ev) => ev.id === id))
        .filter((ev): ev is EventoCampoPush => Boolean(ev)),
    [pushActivosIds, eventosCampoPush]
  );

  const alertasComercialesCount = useMemo(() => {
    if (!sesion || !proyeccion || proyeccion.rol === 'tecnico') return 0;
    if (!puedeGestionarComercial(proyeccion.rol)) return 0;
    return calcularAlertasComerciales({
      empresaId: proyeccion.snapshot.empresa.id,
      oportunidades: proyeccion.snapshot.oportunidades ?? [],
      actividades: proyeccion.snapshot.actividadesComerciales ?? [],
      clientes: proyeccion.snapshot.clientes,
      contactos: proyeccion.snapshot.contactos ?? [],
      configuracion: configuracion ?? undefined,
    }).length;
  }, [sesion, proyeccion, configuracion]);

  const hoyAstIso = obtenerFechaHoyAST();

  // Cargar preferencias/estado de vencimientos al cambiar empresa o usuario
  useEffect(() => {
    if (!activeEmpresaId || !activeUsuarioId) {
      setEstadoVencimientos(cargarEstadoNotificacionesVencimiento('', ''));
      setToastVencimientoVisible(false);
      setToastVencimientoItemsOverride(null);
      return;
    }
    setEstadoVencimientos(
      cargarEstadoNotificacionesVencimiento(activeEmpresaId, activeUsuarioId)
    );
    vencimientoAutoDisparadoRef.current = '';
  }, [activeEmpresaId, activeUsuarioId]);

  const persistirEstadoVencimientos = useCallback(
    (
      updater: (
        prev: EstadoNotificacionesVencimiento
      ) => EstadoNotificacionesVencimiento
    ) => {
      setEstadoVencimientos((prev) => {
        const next = updater(prev);
        if (activeEmpresaId && activeUsuarioId) {
          guardarEstadoNotificacionesVencimiento(
            activeEmpresaId,
            activeUsuarioId,
            next
          );
        }
        return next;
      });
    },
    [activeEmpresaId, activeUsuarioId]
  );

  const ventanaConfigDefaultVencimientos = useMemo(() => {
    if (!configuracion) return 14;
    return obtenerReglasComercialesVigentes(configuracion, hoyAstIso)
      .diasAntelacionRecordatorio;
  }, [configuracion, hoyAstIso]);

  const vencimientosCalculados = useMemo(() => {
    if (!sesion || !proyeccion || proyeccion.rol === 'tecnico') {
      return {
        items: [] as NotificacionVencimientoItem[],
        ventanaDiasUsada: ventanaConfigDefaultVencimientos,
        umbralCriticoUsado: 2,
      };
    }
    return calcularNotificacionesVencimiento({
      empresaId: proyeccion.snapshot.empresa.id,
      oportunidades: proyeccion.snapshot.oportunidades ?? [],
      clientes: proyeccion.snapshot.clientes,
      rentas: proyeccion.snapshot.rentas ?? [],
      configuracion: configuracion ?? undefined,
      hoyIso: hoyAstIso,
      ventanaDiasOverride: estadoVencimientos.preferencias.ventanaDiasOverride,
    });
  }, [
    sesion,
    proyeccion,
    configuracion,
    hoyAstIso,
    ventanaConfigDefaultVencimientos,
    estadoVencimientos.preferencias.ventanaDiasOverride,
  ]);

  const vencimientosFiltrados = useMemo(
    () =>
      filtrarNotificacionesVencimientoActivas(
        vencimientosCalculados.items,
        estadoVencimientos,
        hoyAstIso
      ),
    [vencimientosCalculados.items, estadoVencimientos, hoyAstIso]
  );

  const vistasVencimientoSet = useMemo(
    () => new Set(estadoVencimientos.vistasClaves),
    [estadoVencimientos.vistasClaves]
  );

  // Disparo proactivo al abrir el tablero si hay licitaciones/contratos vencidos o críticos sin ver
  useEffect(() => {
    if (!activeEmpresaId || !activeUsuarioId || !proyeccion) return;
    if (proyeccion.rol === 'tecnico') return;
    if (!puedeGestionarComercial(proyeccion.rol)) return;

    const sessionKey = `${activeEmpresaId}:${activeUsuarioId}:${hoyAstIso}`;
    if (vencimientoAutoDisparadoRef.current === sessionKey) return;

    const urgentes = vencimientosFiltrados.urgentesNoVistos;
    if (urgentes.length === 0) return;

    vencimientoAutoDisparadoRef.current = sessionKey;

    if (estadoVencimientos.preferencias.toastAutomaticoActivo) {
      setToastVencimientoItemsOverride(null);
      setToastVencimientoVisible(true);
    }

    if (
      estadoVencimientos.preferencias.notificacionBrowserActiva &&
      estadoVencimientos.ultimaNotificacionBrowserFechaIso !== hoyAstIso
    ) {
      const enviado = dispararNotificacionNavegadorVencimiento(
        urgentes,
        proyeccion.snapshot.empresa.nombre
      );
      if (enviado) {
        persistirEstadoVencimientos((prev) => ({
          ...prev,
          ultimaNotificacionBrowserFechaIso: hoyAstIso,
        }));
      }
    }
  }, [
    activeEmpresaId,
    activeUsuarioId,
    proyeccion,
    hoyAstIso,
    vencimientosFiltrados.urgentesNoVistos,
    estadoVencimientos.preferencias.toastAutomaticoActivo,
    estadoVencimientos.preferencias.notificacionBrowserActiva,
    estadoVencimientos.ultimaNotificacionBrowserFechaIso,
    persistirEstadoVencimientos,
  ]);

  const handleAbrirVencimiento = useCallback(
    (item: NotificacionVencimientoItem) => {
      persistirEstadoVencimientos((prev) =>
        marcarNotificacionVencimientoVista(prev, item.claveDedupe)
      );
      handleMarcarAlertaLeida(item.claveDedupe);
      setToastVencimientoVisible(false);
      setToastVencimientoItemsOverride(null);

      if (item.destino === 'catalogos_rentas') {
        setAdminTab('catalogos');
        return;
      }

      setComercialDeepLink({
        subVista:
          item.destino === 'comercial_licitaciones' ? 'licitaciones' : 'pipeline',
        soloVencimientos: item.destino === 'comercial_licitaciones',
        oportunidadId: item.oportunidadId ?? null,
        token: Date.now(),
      });
      setAdminTab('comercial');
    },
    [persistirEstadoVencimientos]
  );

  const handlePosponerVencimiento = useCallback(
    (claveDedupe: string, dias: number) => {
      persistirEstadoVencimientos((prev) =>
        posponerNotificacionVencimiento(prev, claveDedupe, dias, hoyAstIso)
      );
      setToastVencimientoVisible(false);
      setToastVencimientoItemsOverride(null);
      showToast(
        dias === 1
          ? 'Aviso pospuesto hasta mañana.'
          : `Aviso pospuesto por ${dias} días.`
      );
    },
    [persistirEstadoVencimientos, hoyAstIso]
  );

  const handleReactivarVencimiento = useCallback(
    (claveDedupe: string) => {
      persistirEstadoVencimientos((prev) =>
        reactivarNotificacionVencimiento(prev, claveDedupe)
      );
      showToast('Aviso reactivado en vencimientos próximos.');
    },
    [persistirEstadoVencimientos]
  );

  const handleMarcarVencimientoVisto = useCallback(
    (claveDedupe: string) => {
      persistirEstadoVencimientos((prev) =>
        marcarNotificacionVencimientoVista(prev, claveDedupe)
      );
      handleMarcarAlertaLeida(claveDedupe);
      setToastVencimientoVisible(false);
      setToastVencimientoItemsOverride(null);
    },
    [persistirEstadoVencimientos]
  );

  const handleCambiarPreferenciasVencimiento = useCallback(
    (nextPrefs: PreferenciasVencimientos) => {
      persistirEstadoVencimientos((prev) => ({
        ...prev,
        preferencias: nextPrefs,
      }));
    },
    [persistirEstadoVencimientos]
  );

  const handleSolicitarPermisoBrowserVencimiento = useCallback(async () => {
    const perm = await solicitarPermisoBrowserPush();
    setPermisoBrowserPush(perm);
    if (perm === 'granted') {
      persistirEstadoVencimientos((prev) => ({
        ...prev,
        preferencias: {
          ...prev.preferencias,
          notificacionBrowserActiva: true,
        },
      }));
      showToast('Notificaciones proactivas del navegador activadas.');
    } else if (perm === 'denied') {
      showToast('El navegador bloqueó los permisos de notificación.');
    }
  }, [persistirEstadoVencimientos]);

  const handleProbarAlertaVencimiento = useCallback(() => {
    if (vencimientosFiltrados.activos.length === 0) return;
    setToastVencimientoItemsOverride(vencimientosFiltrados.activos);
    setToastVencimientoVisible(true);
  }, [vencimientosFiltrados.activos]);

  const contextoAppAsistente: ContextoAppAsistente | null = useMemo(() => {
    if (!sesion || !proyeccion) return null;
    const snap = proyeccion.snapshot;
    const esTec = proyeccion.rol === 'tecnico';
    const viaticosSnap = snap.viaticos ?? [];
    const viaticosAprobadosTotalRD = viaticosSnap
      .filter((v) => v.estadoAprobacion === 'aprobado')
      .reduce((acc, v) => acc + (v.montoAprobadoEmpresaRD ?? v.montoRD), 0);
    const rentasSnap = esTec ? [] : (snap as typeof proyeccion.snapshot & { rentas?: Array<{ estado: string; fechaFin: string; fechaDevolucion?: string }> }).rentas ?? [];
    const oportunidadesSnap = esTec ? [] : (snap as typeof proyeccion.snapshot & { oportunidades?: Array<{ etapa: string }> }).oportunidades ?? [];
    const clientesSnap = esTec ? [] : (snap as typeof proyeccion.snapshot & { clientes?: Array<unknown> }).clientes ?? [];
    const misionesSnap = esTec ? [] : (snap as typeof proyeccion.snapshot & { misiones?: Array<{ estadoRuta: string; estadoAprobacion: string }> }).misiones ?? [];
    const proyectosSnap = esTec ? [] : (snap as typeof proyeccion.snapshot & { proyectos?: Array<unknown> }).proyectos ?? [];

    return {
      empresaNombre: snap.empresa.nombre,
      rol: proyeccion.rol,
      usuarioNombre: sesion.usuario.nombre,
      moneda: snap.empresa.moneda || 'RD$',
      hoyIso: hoyAstIso,
      moduloActual: esTec ? tecnicoTab : adminTab,
      resumenOperativo: {
        proyectosTotal: proyectosSnap.length,
        rutasTotal: snap.rutas.length,
        serviciosEnCampo: snap.servicios.filter((s) => s.estado === 'en_campo').length,
        viaticosPendientes: viaticosSnap.filter((v) => v.estadoAprobacion === 'pendiente').length,
        viaticosAprobadosTotalRD: Math.round(viaticosAprobadosTotalRD),
        misionesEnCurso: misionesSnap.filter((m) => m.estadoRuta === 'en_curso').length,
        misionesPorAprobar: misionesSnap.filter((m) => m.estadoAprobacion === 'pendiente_aprobacion').length,
        rentasActivas: rentasSnap.filter((r) => r.estado === 'activa' || r.estado === 'reservada').length,
        rentasVencidas: rentasSnap.filter(
          (r) => (r.estado === 'activa' || r.estado === 'reservada') && !r.fechaDevolucion && r.fechaFin < hoyAstIso
        ).length,
        alertasNoLeidas: alertasNoLeidasCount,
        oportunidadesAbiertas: oportunidadesSnap.filter(
          (o) => o.etapa !== 'ganada' && o.etapa !== 'perdida' && o.etapa !== 'desierta'
        ).length,
        clientesTotal: clientesSnap.length,
      },
      vencimientosProximos: esTec
        ? []
        : vencimientosFiltrados.activos.slice(0, 10).map((v) => ({
            claveDedupe: v.claveDedupe,
            categoria: v.categoria,
            urgencia: v.urgencia,
            titulo: v.titulo,
            referenciaCodigo: v.referenciaCodigo,
            etiquetaPlazo: v.etiquetaPlazo,
            fechaLimiteIso: v.fechaLimiteIso,
            oportunidadId: v.oportunidadId,
          })),
    };
  }, [
    sesion,
    proyeccion,
    hoyAstIso,
    tecnicoTab,
    adminTab,
    alertasNoLeidasCount,
    vencimientosFiltrados.activos,
  ]);

  const handleEjecutarAccionAsistente = useCallback(
    async (accion: AccionAsistentePropuesta): Promise<{ ok: boolean; mensaje: string }> => {
      if (!sesion || !proyeccion) {
        return { ok: false, mensaje: 'No hay sesión activa.' };
      }

      const permiso = esAccionPermitidaParaRol(
        accion.tipo,
        proyeccion.rol,
        accion.parametros
      );
      if (!permiso.permitida) {
        return {
          ok: false,
          mensaje: permiso.motivo || 'No tienes permiso para realizar esta acción.',
        };
      }

      const p = accion.parametros;
      const esTec = proyeccion.rol === 'tecnico';

      switch (accion.tipo) {
        case 'navegar_modulo': {
          const modulo = String(p.modulo ?? '');
          const etiqueta = String(p.etiqueta ?? modulo);
          if (esTec) {
            setTecnicoTab(modulo as TecnicoTab);
          } else {
            setAdminTab(modulo as AdminTab);
          }
          setIsAsistenteOpen(false);
          return { ok: true, mensaje: `Navegado a ${etiqueta}.` };
        }

        case 'abrir_licitaciones_por_vencer': {
          const opId = typeof p.oportunidadId === 'string' && p.oportunidadId ? p.oportunidadId : null;
          setComercialDeepLink({
            subVista: 'licitaciones',
            soloVencimientos: !opId,
            oportunidadId: opId,
            token: Date.now(),
          });
          setAdminTab('comercial');
          setIsAsistenteOpen(false);
          return { ok: true, mensaje: 'Abierto Comercial > Licitaciones.' };
        }

        case 'abrir_modal_viatico': {
          setIsAsistenteOpen(false);
          abrirModalViatico();
          return { ok: true, mensaje: 'Formulario de viático abierto.' };
        }

        case 'abrir_modal_proyecto': {
          setIsAsistenteOpen(false);
          setIsNuevoProyectoModalOpen(true);
          return { ok: true, mensaje: 'Formulario de nuevo proyecto abierto.' };
        }

        case 'abrir_modal_kmz': {
          setIsAsistenteOpen(false);
          setIsKmzModalOpen(true);
          return { ok: true, mensaje: 'Importador KMZ/KML abierto.' };
        }

        case 'abrir_asistente_onboarding': {
          setIsAsistenteOpen(false);
          setIsOnboardingOpen(true);
          return { ok: true, mensaje: 'Asistente de configuración inicial abierto.' };
        }

        case 'cambiar_tema': {
          const tema = String(p.tema ?? 'toggle');
          const destino =
            tema === 'dark' || tema === 'light'
              ? tema
              : readStoredTheme() === 'dark'
              ? 'light'
              : 'dark';
          setGlobalTheme(destino);
          return {
            ok: true,
            mensaje: destino === 'dark' ? 'Modo oscuro activado.' : 'Modo claro activado.',
          };
        }

        case 'marcar_alertas_leidas': {
          handleMarcarTodasAlertasLeidas();
          return { ok: true, mensaje: 'Todas las alertas fueron marcadas como leídas.' };
        }

        case 'posponer_vencimiento': {
          const claveDedupe = String(p.claveDedupe ?? '');
          const dias = Math.max(1, Math.min(14, Math.round(Number(p.dias) || 1)));
          handlePosponerVencimiento(claveDedupe, dias);
          return {
            ok: true,
            mensaje: `Aviso pospuesto por ${dias} día(s).`,
          };
        }

        case 'registrar_viatico_rapido': {
          const categoria = sanitizarCategoriaViatico(p.categoria);
          const montoRD = Number(p.montoRD);
          const comercio = String(p.comercio ?? `${categoria} (registro rápido)`).trim();
          const ncf = typeof p.ncf === 'string' && p.ncf.trim() ? p.ncf.trim() : undefined;
          const notas = typeof p.notas === 'string' ? p.notas.trim() : 'Registrado desde Asistente IA.';
          await actions.registrarViatico({
            creadoPorUsuarioId: sesion.usuario.id,
            creadoPorNombre: sesion.usuario.nombre,
            fechaIso: hoyAstIso,
            timestampAST: formatSantoDomingoAST(new Date()),
            categoria,
            comercio,
            montoRD,
            itbisRD: 0,
            ncf,
            metodo: 'Manual',
            repartos: [{ proyectoId: 'sin_asignar', montoRD }],
            notas,
            syncStatus: isOnline ? 'synced' : 'pending',
          });
          showToast(`Viático de ${formatRD(montoRD)} registrado como pendiente.`);
          return {
            ok: true,
            mensaje: `Viático de ${formatRD(montoRD)} (${categoria}) guardado.`,
          };
        }

        case 'crear_cliente_rapido': {
          const nombre = String(p.nombreCliente ?? '').trim();
          const nombreContacto = String(p.nombreContacto ?? '').trim();
          const rnc = typeof p.rnc === 'string' ? p.rnc.trim() : '';
          const telefono = typeof p.telefono === 'string' ? p.telefono.trim() : '';
          const correo = typeof p.correo === 'string' ? p.correo.trim() : '';
          const res = await actions.crearClienteConContactos({
            nombre,
            rnc,
            contactos: [
              {
                nombre: nombreContacto,
                telefono: telefono || undefined,
                correo: correo || undefined,
                preferenciaContacto: correo ? 'correo' : 'telefono',
                esPrincipal: true,
              },
            ],
          });
          showToast(`Cliente "${res.cliente.nombre}" creado.`);
          return {
            ok: true,
            mensaje: `Cliente "${res.cliente.nombre}" registrado con contacto ${res.contactoPrincipal.nombre}.`,
          };
        }

        case 'crear_oportunidad_rapida': {
          if (proyeccion.rol === 'tecnico') {
            return { ok: false, mensaje: 'No permitido para el rol técnico.' };
          }
          const snapFull = proyeccion.snapshot;
          const titulo = String(p.titulo ?? '').trim();
          const nombreClienteBuscado = String(p.nombreCliente ?? '').trim().toLowerCase();
          const tipo = sanitizarTipoOportunidad(p.tipo);
          const valorEstimadoRD = Number(p.valorEstimadoRD) || 0;
          const numeroProceso = typeof p.numeroProceso === 'string' ? p.numeroProceso.trim() : '';
          const fechaLimiteOfertas =
            typeof p.fechaLimiteOfertas === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.fechaLimiteOfertas)
              ? p.fechaLimiteOfertas
              : '';
          const proximaAccion =
            typeof p.proximaAccion === 'string' && p.proximaAccion.trim()
              ? p.proximaAccion.trim()
              : 'Dar seguimiento inicial y preparar oferta';

          let clienteDestino = snapFull.clientes.find((c) =>
            nombreClienteBuscado
              ? c.nombre.toLowerCase().includes(nombreClienteBuscado)
              : false
          );
          let contactoId = '';

          if (clienteDestino) {
            const cnt = (snapFull.contactos ?? []).find(
              (ct) => ct.clienteId === clienteDestino!.id
            );
            contactoId = cnt?.id ?? '';
          } else {
            const nombreNuevoCli = String(p.nombreCliente ?? '').trim() || 'Cliente por confirmar';
            const creado = await actions.crearClienteConContactos({
              nombre: nombreNuevoCli,
              rnc: '',
              contactos: [
                {
                  nombre: 'Contacto principal',
                  preferenciaContacto: 'telefono',
                  esPrincipal: true,
                  contactoPendiente: true,
                },
              ],
            });
            clienteDestino = creado.cliente;
            contactoId = creado.contactoPrincipal.id;
          }

          if (!contactoId) {
            const cntNuevo = await actions.agregarContactoCliente({
              clienteId: clienteDestino.id,
              contacto: {
                nombre: 'Contacto principal',
                preferenciaContacto: 'telefono',
                esPrincipal: true,
                contactoPendiente: true,
              },
            });
            contactoId = cntNuevo.id;
          }

          const etapa = tipo === 'publica' && fechaLimiteOfertas ? 'licitacion_en_curso' : 'prospecto';
          const op = await actions.crearOportunidad({
            clienteId: clienteDestino.id,
            contactoId,
            tipo,
            etapa,
            titulo,
            valorEstimadoRD,
            responsableUsuarioId: sesion.usuario.id,
            proximaAccion,
            fechaProximaAccion: hoyAstIso,
            ...(numeroProceso || fechaLimiteOfertas
              ? {
                  datosLicitacion: {
                    entidadConvocante: clienteDestino.nombre,
                    numeroProceso: numeroProceso || 'POR-ASIGNAR',
                    fechaLimiteOfertas: fechaLimiteOfertas || hoyAstIso,
                    documentosRequeridos: [],
                  },
                }
              : {}),
          });

          setComercialDeepLink({
            subVista: tipo === 'publica' ? 'licitaciones' : 'pipeline',
            oportunidadId: op.id,
            token: Date.now(),
          });
          showToast(`Oportunidad "${titulo}" creada en Comercial.`);
          return {
            ok: true,
            mensaje: `Oportunidad "${titulo}" creada para ${clienteDestino.nombre}.`,
          };
        }

        case 'simular_push_campo': {
          const tipoPush = p.tipo === 'cierre_campo' ? 'cierre_campo' : 'inicio_campo';
          simularPushRutaCampo(tipoPush);
          return {
            ok: true,
            mensaje: `Simulación de ${tipoPush === 'inicio_campo' ? 'inicio' : 'cierre'} enviada.`,
          };
        }

        default:
          return { ok: false, mensaje: 'Acción no implementada.' };
      }
    },
    [
      sesion,
      proyeccion,
      hoyAstIso,
      isOnline,
      actions,
      handlePosponerVencimiento,
    ]
  );

  // Vista pública para cliente sin inicio de sesión (/compartido/:token)
  if (publicShareToken) {
    return <PublicShareRoute token={publicShareToken} />;
  }

  // Mostrar AuthGate si no hay sesión o si debe elegir empresa
  if (!sesion || requiereElegirEmpresa) {
    return (
      <AuthGate
        isOnline={isOnline}
        isDemoActivo={isDemoActivo}
        cuentasDemo={cuentasDemo}
        sesionGuardada={sesion}
        empresasDisponibles={empresasDisponibles}
        onLogin={handleLogin}
        onEntrarConCacheOffline={handleEntrarConCacheOffline}
        onSeleccionarEmpresa={handleSeleccionarEmpresa}
        onCerrarSesion={handleCerrarSesion}
      />
    );
  }

  // Skeleton del shell operativo mientras carga el snapshot inicial
  if (!proyeccion) {
    return <AppShellSkeleton />;
  }

  const rol = proyeccion.rol;
  const empresaNombre = proyeccion.snapshot.empresa.nombre;
  const empresaId = proyeccion.snapshot.empresa.id;

  const selectedRutaGeneral =
    proyeccion.snapshot.rutas.find((r) => r.id === selectedRutaId) ??
    proyeccion.snapshot.rutas[0];

  const handleCaptureLiveGps = (fallbackCentroid?: GeoPoint) => {
    const activeCentroid = fallbackCentroid ?? standaloneKmz?.centroid ?? selectedRutaGeneral?.centroid;
    setIsCapturingGps(true);
    if (!navigator.geolocation) {
      if (activeCentroid) {
        setLiveGpsPoint(
          latLonToUtm19N(activeCentroid.lat + 0.0004, activeCentroid.lon - 0.0003, 16)
        );
        showToast('Posición referenciada sobre vértice del polígono.');
      }
      setIsCapturingGps(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = latLonToUtm19N(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.altitude ?? 15
        );
        setLiveGpsPoint(pt);
        setIsCapturingGps(false);
        showToast(`GPS fijado: ${pt.easting.toFixed(1)}E · ${pt.northing.toFixed(1)}N`);
      },
      () => {
        if (activeCentroid) {
          const pt = latLonToUtm19N(
            activeCentroid.lat + 0.00035,
            activeCentroid.lon - 0.00025,
            activeCentroid.elev
          );
          setLiveGpsPoint(pt);
          showToast('Permiso GPS bloqueado; mostrando referencia de parcela.');
        }
        setIsCapturingGps(false);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const abrirModalViatico = (opts?: {
    rutaId?: string;
    proyectoId?: string;
    misionId?: string;
    categoria?: CategoriaViatico;
    notaSugerida?: string;
    editar?: Viatico;
  }) => {
    if (opts?.editar) {
      setEditingViatico(opts.editar);
      setExpenseDefaultRutaId(opts.editar.rutaId);
      setExpenseDefaultProyectoId(opts.editar.repartos[0]?.proyectoId);
      setExpenseDefaultMisionId(opts.editar.misionId);
      setExpenseDefaultCategory(opts.editar.categoria);
      setExpenseDefaultNotes(opts.editar.notas);
    } else {
      setEditingViatico(null);
      const rutaObj = opts?.rutaId
        ? proyeccion.snapshot.rutas.find((r) => r.id === opts.rutaId)
        : opts?.misionId
          ? undefined
          : selectedRutaGeneral;
      setExpenseDefaultRutaId(opts?.rutaId ?? rutaObj?.id);
      setExpenseDefaultProyectoId(opts?.proyectoId ?? rutaObj?.proyectoId);
      setExpenseDefaultMisionId(opts?.misionId);
      setExpenseDefaultCategory(opts?.categoria);
      setExpenseDefaultNotes(opts?.notaSugerida);
    }
    setIsExpenseModalOpen(true);
  };

  // ============================================================================
  // RENDERIZADO ESTRICTO PARA ROL TÉCNICO (recibe únicamente SnapshotTecnico)
  // ============================================================================
  if (proyeccion.rol === 'tecnico') {
    const snapTecnico = proyeccion.snapshot;
    const servicioEnTransicion = transicionServicioId
      ? snapTecnico.servicios.find((s) => s.id === transicionServicioId) ?? null
      : null;
    const rutaServicioTransicion = servicioEnTransicion
      ? snapTecnico.rutas.find((r) => r.id === servicioEnTransicion.rutaId)
      : undefined;
    const asignacionesServicioTransicion = servicioEnTransicion
      ? snapTecnico.asignaciones.filter((a) => a.rutaId === servicioEnTransicion.rutaId)
      : [];
    const bitacorasServicioTransicion = servicioEnTransicion
      ? snapTecnico.bitacoras.filter((b) => b.servicioId === servicioEnTransicion.id).length
      : 0;

    const rutaActivaDetalle =
      tecnicoTab === 'ruta_detalle'
        ? snapTecnico.rutas.find((r) => r.id === tecnicoRutaDetalleId)
        : snapTecnico.rutas[0];

    const abrirDetalleRuta = (rId: string) => {
      setTecnicoRutaDetalleId(rId);
      setSelectedRutaId(rId);
      setTecnicoTab('ruta_detalle');
    };

    const tecnicoSidebarItems: Array<{
      id: Exclude<TecnicoTab, 'ruta_detalle'>;
      label: string;
      shortLabel: string;
      icon: React.FC<{ className?: string }>;
    }> = [
      { id: 'hoy', label: 'Hoy en Campo', shortLabel: 'Hoy', icon: Compass },
      { id: 'carta_ruta', label: 'Carta de Ruta', shortLabel: 'Carta Ruta', icon: Truck },
      { id: 'rutas_tecnico', label: 'Mis Rutas', shortLabel: 'Rutas', icon: Route },
      { id: 'agenda_tecnico', label: 'Mi Agenda Semanal', shortLabel: 'Agenda', icon: CalendarDays },
      { id: 'viaticos_tecnico', label: 'Mis Viáticos', shortLabel: 'Viáticos', icon: Receipt },
    ];

    return (
      <div className="min-h-dvh lg:h-dvh lg:overflow-hidden w-full max-w-full overflow-x-clip flex flex-col bg-[#F5F5F7] text-[#0D1C2F]">
        <OfflineSyncBanner
          isOnline={isOnline}
          pendingCount={pendingCounts.total}
          pendingCounts={pendingCounts}
          hasConflict={hasConflict}
          isSyncing={isSyncing}
          lastSyncedAt={snapTecnico.lastSyncedAt}
          avisosLww={avisosLww}
          onDescartarAvisosLww={descartarAvisosLww}
          onSyncNow={handleSyncNow}
        />

        <div className="flex flex-1 min-h-0 lg:overflow-hidden">
          {/* Desktop Sidebar Técnico unificado (barra blanca compacta ampliable a completa) */}
          <aside
            className={`hidden lg:flex lg:flex-col lg:h-full lg:overflow-y-auto justify-between gap-4 bg-white border-r border-[#0F2942]/[0.08] py-4 shrink-0 transition-[width] duration-200 ${
              isTecnicoSidebarExpanded ? 'lg:w-[248px] px-3' : 'lg:w-[76px] items-center px-2.5'
            }`}
          >
            <div
              className={`flex flex-col gap-3 w-full ${
                isTecnicoSidebarExpanded ? '' : 'items-center'
              }`}
            >
              {isTecnicoSidebarExpanded ? (
                <div className="flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => setTecnicoTab('hoy')}
                    className="flex items-center gap-2.5 min-w-0 text-left"
                  >
                    <SiriusEmblem size="lg" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold tracking-tight text-[#0F2942] truncate">
                        SIRIUS
                      </div>
                      <div className="text-[11px] font-medium text-[#475569] truncate">
                        Técnico
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={toggleTecnicoSidebarExpanded}
                    title="Contraer barra lateral"
                    aria-label="Contraer barra lateral"
                    aria-expanded={true}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-[#F8FAFC] text-[#475569] hover:bg-slate-100 hover:text-[#0F2942] transition-colors shrink-0"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setTecnicoTab('hoy')}
                    title="SIRIUS — Hoy en Campo"
                    aria-label="SIRIUS — Hoy en Campo"
                    className="rounded-2xl hover:opacity-95 transition-opacity"
                  >
                    <SiriusEmblem size="xl" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleTecnicoSidebarExpanded}
                    title="Ampliar barra lateral"
                    aria-label="Ampliar barra lateral"
                    aria-expanded={false}
                    className="flex h-9 w-10 items-center justify-center rounded-xl border border-slate-200/70 bg-[#F8FAFC] text-[#475569] hover:bg-slate-100 hover:text-[#0F2942] transition-colors"
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setIsReportarSelectorOpen(true)}
                title={isTecnicoSidebarExpanded ? undefined : 'Reportar en campo'}
                aria-label="Reportar en campo"
                className={`flex items-center rounded-full border border-[#0284C7]/25 bg-sky-50/80 text-[#0284C7] hover:bg-[#0284C7] hover:text-white transition-colors font-semibold text-xs whitespace-nowrap ${
                  isTecnicoSidebarExpanded
                    ? 'h-10 w-full justify-start gap-2.5 px-3.5'
                    : 'h-10 w-10 justify-center'
                }`}
              >
                <PlusCircle className="h-4 w-4 shrink-0" />
                {isTecnicoSidebarExpanded && <span>Reportar en campo</span>}
              </button>

              <nav
                aria-label="Navegación de campo"
                className={`w-full rounded-[18px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-1.5 flex flex-col gap-1 ${
                  isTecnicoSidebarExpanded ? '' : 'items-center'
                }`}
              >
                {tecnicoSidebarItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    tecnicoTab === item.id ||
                    (item.id === 'rutas_tecnico' && tecnicoTab === 'ruta_detalle');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTecnicoTab(item.id)}
                      title={isTecnicoSidebarExpanded ? undefined : item.label}
                      aria-label={item.label}
                      className={`flex items-center rounded-xl transition-colors whitespace-nowrap ${
                        isTecnicoSidebarExpanded
                          ? 'h-10 w-full justify-start gap-3 px-3 text-xs font-semibold'
                          : 'h-10 w-10 justify-center'
                      } ${
                        active
                          ? 'bg-[#0F2942] text-white shadow-sm'
                          : 'text-[#64748B] hover:bg-white hover:text-[#0F2942]'
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      {isTecnicoSidebarExpanded && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div
              className={`w-full rounded-2xl border border-slate-200/70 bg-[#F8FAFC] p-1.5 flex flex-col gap-1 ${
                isTecnicoSidebarExpanded ? '' : 'items-center'
              }`}
            >
              <button
                type="button"
                onClick={() => setIsTutorialOpen(true)}
                title={isTecnicoSidebarExpanded ? undefined : 'Ver guía visual'}
                aria-label="Ver guía visual"
                className={`flex items-center rounded-xl text-[#64748B] hover:bg-white hover:text-[#0284C7] transition-colors whitespace-nowrap ${
                  isTecnicoSidebarExpanded
                    ? 'h-10 w-full justify-start gap-3 px-3 text-xs font-semibold'
                    : 'h-10 w-10 justify-center'
                }`}
              >
                <HelpCircle className="h-[18px] w-[18px] shrink-0" />
                {isTecnicoSidebarExpanded && <span>Ver guía</span>}
              </button>
              <button
                type="button"
                onClick={handleCerrarSesion}
                disabled={isSigningOut}
                title={isTecnicoSidebarExpanded ? undefined : 'Cerrar sesión'}
                aria-label="Cerrar sesión"
                className={`flex items-center rounded-xl text-[#64748B] hover:bg-rose-50 hover:text-[#DC2626] transition-colors whitespace-nowrap disabled:opacity-50 ${
                  isTecnicoSidebarExpanded
                    ? 'h-10 w-full justify-start gap-3 px-3 text-xs font-semibold'
                    : 'h-10 w-10 justify-center'
                }`}
              >
                <LogOut className="h-[18px] w-[18px] shrink-0" />
                {isTecnicoSidebarExpanded && (
                  <span>{isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}</span>
                )}
              </button>
            </div>
          </aside>

          {/* Main Viewport Técnico */}
          <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:min-h-0 pb-20 lg:pb-0">
            <header className="sticky top-0 lg:static shrink-0 z-30 flex items-center justify-between gap-2 sm:gap-6 border-b sirius-frosted-bar px-3 sm:px-6 h-14 sm:h-16">
              {/* Zone 1: Brand & Active Company */}
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <SiriusEmblem size="md" className="lg:hidden" />
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-bold tracking-tight text-[#0F2942] whitespace-nowrap">
                    SIRIUS
                  </div>
                  {empresasDisponibles.length > 1 ? (
                    <>
                      <div className="sm:hidden text-xs font-medium text-[#475569] truncate max-w-[130px]">
                        {empresaNombre}
                      </div>
                      <div className="hidden sm:flex items-center gap-1 text-[11px] text-[#475569]">
                        <Building2 className="h-3 w-3 text-[#0284C7] shrink-0" />
                        <select
                          value={empresaId}
                          onChange={(e) => handleSeleccionarEmpresa(e.target.value)}
                          aria-label="Cambiar empresa activa"
                          className="bg-transparent font-medium text-[#475569] hover:text-[#0F2942] focus:outline-none max-w-[160px] truncate"
                        >
                          {empresasDisponibles.map((item) => (
                            <option key={item.empresa.id} value={item.empresa.id}>
                              {item.empresa.nombre}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs sm:text-[11px] font-medium text-[#475569] truncate max-w-[135px] sm:max-w-[170px]">
                      {empresaNombre}
                    </div>
                  )}
                </div>
              </div>

              {/* Zone 2: Clean Top Pill-Track Nav */}
              <nav
                aria-label="Navegación principal técnico"
                className="hidden lg:flex items-center gap-1 rounded-full border border-[#0F2942]/[0.08] bg-[#F5F5F7] p-1"
              >
                {tecnicoSidebarItems.map((item) => {
                  const active =
                    tecnicoTab === item.id ||
                    (item.id === 'rutas_tecnico' && tecnicoTab === 'ruta_detalle');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTecnicoTab(item.id)}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                        active
                          ? 'bg-[#0F2942] text-white'
                          : 'text-[#475569] hover:text-[#0F2942]'
                      }`}
                    >
                      {item.shortLabel}
                    </button>
                  );
                })}
              </nav>

              {/* Zone 3: Actions & Profile */}
              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                <div
                  className={`hidden xl:inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                    isOnline ? 'text-[#15803D]' : 'text-[#D97706]'
                  }`}
                >
                  {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                  <span>{isOnline ? 'Conectado' : 'Offline'}</span>
                </div>

                <PWAInstallButton />

                <ThemeToggleButton />

                <NotificationCenterButton
                  alertas={alertasOperativas}
                  leidasIds={alertasLeidasIds}
                  onMarcarLeida={handleMarcarAlertaLeida}
                  onMarcarTodasLeidas={handleMarcarTodasAlertasLeidas}
                  onEjecutarAccion={(alerta) => {
                    if (alerta.tabDestinoTecnico === 'ruta_detalle' && alerta.entidadId) {
                      if (snapTecnico.rutas.some((r) => r.id === alerta.entidadId)) {
                        abrirDetalleRuta(alerta.entidadId);
                      } else {
                        setTecnicoTab('rutas_tecnico');
                      }
                      return;
                    }
                    if (alerta.tabDestinoTecnico) {
                      setTecnicoTab(alerta.tabDestinoTecnico);
                    }
                  }}
                />

                <button
                  type="button"
                  onClick={() => setIsReportarSelectorOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors min-h-[40px] whitespace-nowrap shrink-0"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span className="hidden sm:inline">Reportar en campo</span>
                  <span className="sm:hidden">Reportar</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsTecnicoMenuOpen(true)}
                  aria-label="Menú de cuenta y opciones"
                  className="lg:hidden inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-[#0F2942] hover:bg-slate-50 min-h-[40px] min-w-[40px]"
                >
                  <Menu className="h-4 w-4" />
                </button>

                <div ref={accountMenuRef} className="relative hidden md:block pl-2 border-l border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                    aria-haspopup="menu"
                    aria-expanded={isAccountMenuOpen}
                    aria-label="Menú de cuenta y cierre de sesión"
                    className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-slate-100 transition-colors"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0F2942] text-xs font-bold text-white shrink-0">
                      {sesion.usuario.nombre
                        .split(' ')
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase()}
                    </div>
                    <div className="leading-tight text-left max-w-[130px]">
                      <div className="text-xs font-semibold text-[#0F2942] truncate">
                        {sesion.usuario.nombre}
                      </div>
                      <div className="text-[11px] text-[#475569] truncate">Técnico</div>
                    </div>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-[#475569] transition-transform ${
                        isAccountMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isAccountMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Opciones de cuenta"
                      className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg z-50"
                    >
                      <div className="px-3 py-2 border-b border-slate-100">
                        <div className="text-xs font-bold text-[#0F2942] truncate">
                          {sesion.usuario.nombre}
                        </div>
                        <div className="text-[11px] text-[#475569] truncate">
                          {sesion.usuario.email}
                        </div>
                        <div className="mt-1 text-[11px] font-medium text-[#0284C7] truncate">
                          {empresaNombre} · Técnico
                        </div>
                      </div>
                      <div className="pt-1.5 space-y-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            void pwaUpdate.forceRefreshView();
                          }}
                          className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#0F2942] hover:bg-slate-50 transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <RefreshCw className={`h-4 w-4 text-[#0284C7] ${pwaUpdate.isChecking ? 'animate-spin' : ''}`} />
                            Actualizar app / vista
                          </span>
                          <span className="font-mono text-[10px] text-[#475569]">{pwaUpdate.buildId}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsAccountMenuOpen(false);
                            setIsTutorialOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#0F2942] hover:bg-slate-50 transition-colors"
                        >
                          <HelpCircle className="h-4 w-4 text-[#0284C7]" />
                          Ver guía visual
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleCerrarSesion}
                          disabled={isSigningOut}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#DC2626] hover:bg-rose-50 transition-colors disabled:opacity-50"
                        >
                          <LogOut className="h-4 w-4" />
                          {isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </header>

            <div
              ref={tecnicoCenterScrollRef}
              className="flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto"
            >
              <main className="p-3.5 sm:p-6 space-y-5 sm:space-y-6 max-w-[1440px] w-full mx-auto pb-24 lg:pb-8 min-w-0">
              <FotoCampoStatusBar
                registros={fotosSync.registros}
                resumen={fotosSync.resumen}
                isOnline={isOnline}
                isUploading={fotosSync.isUploading}
                ultimoEvento={fotosSync.ultimoEvento}
                onReintentarTodo={fotosSync.reintentarTodo}
                onReintentarUna={fotosSync.reintentarUna}
                onLiberarSubidas={async () => {
                  const res = await fotosSync.liberarSubidas();
                  if (res.eliminadas > 0) {
                    showTecnicoSuccess(
                      `Se liberaron ${res.eliminadas} foto(s) ya respaldadas del almacenamiento local.`
                    );
                  }
                }}
              />

              <div key={tecnicoTab} className="space-y-5 sm:space-y-6 sirius-step-pose">
              {tecnicoTab === 'hoy' && (
                <TecnicoHoyView
                  snapshot={snapTecnico}
                  isLoading={isLoadingSnapshot}
                  error={errorSnapshot}
                  isOnline={isOnline}
                  successBanner={tecnicoSuccessBanner}
                  onRetry={() => refrescar()}
                  onAbrirDetalleRuta={abrirDetalleRuta}
                  onAbrirTransicion={(srvId) => setTransicionServicioId(srvId)}
                  onAbrirBitacora={(srvId) => {
                    setBitacoraDefaultServicioId(srvId);
                    setIsBitacoraModalOpen(true);
                  }}
                  onReportarViatico={(rId, pId) => abrirModalViatico({ rutaId: rId, proyectoId: pId })}
                  onAbrirAgenda={() => setTecnicoTab('agenda_tecnico')}
                  onVerMisRutas={() => setTecnicoTab('rutas_tecnico')}
                  onAbrirCartaRuta={() => setTecnicoTab('carta_ruta')}
                  avisoCampoSlot={
                    <AvisoVisualCampoBanner
                      eventos={eventosCampoPush}
                      usuarioId={sesion.usuario.id}
                      enCampoCount={
                        snapTecnico.servicios.filter((s) => s.estado === 'en_campo').length
                      }
                      procesandoRecienteCount={
                        snapTecnico.servicios.filter((s) => s.estado === 'procesando').length
                      }
                      preferencias={preferenciasPush}
                      permisoBrowser={permisoBrowserPush}
                      onCambiarPreferencias={handleCambiarPreferenciasPush}
                      onSolicitarPermisoBrowser={handleSolicitarPermisoBrowserPush}
                      onSimularPush={simularPushRutaCampo}
                      onMarcarLeido={handleMarcarPushLeido}
                      onMarcarTodosLeidos={handleMarcarTodosPushLeidos}
                      onAbrirRuta={(ev) => {
                        handleMarcarPushLeido(ev.id);
                        if (snapTecnico.rutas.some((r) => r.id === ev.rutaId)) {
                          abrirDetalleRuta(ev.rutaId);
                        } else {
                          setTecnicoTab('rutas_tecnico');
                        }
                      }}
                    />
                  }
                />
              )}

              {tecnicoTab === 'carta_ruta' && (
                <CartaRutaMisionView
                  rol="tecnico"
                  empresa={snapTecnico.empresa}
                  misiones={snapTecnico.misiones}
                  rutas={snapTecnico.rutas}
                  vehiculos={snapTecnico.vehiculos}
                  personal={snapTecnico.personal}
                  isOnline={isOnline}
                  usuarioActualId={sesion.usuario.id}
                  onGuardarSolicitud={async (datos) => {
                    const guardada = await actions.guardarSolicitudCartaRuta(datos);
                    showTecnicoSuccess(
                      `Solicitud ${guardada.codigoCarta ?? guardada.nombre} enviada a aprobación.`
                    );
                    return guardada;
                  }}
                  onIniciarRuta={async (params) => {
                    const iniciada = await actions.iniciarCartaRutaMision(params);
                    showTecnicoSuccess(
                      `Ruta ${iniciada.codigoCarta ?? iniciada.nombre} iniciada en vivo.`
                    );
                    return iniciada;
                  }}
                  onRegistrarParada={async (params) => {
                    const act = await actions.registrarParadaCartaRuta(params);
                    showTecnicoSuccess(
                      params.omitir
                        ? 'Parada marcada como omitida.'
                        : 'Parada confirmada en carta de ruta.'
                    );
                    return act;
                  }}
                  onFinalizarRuta={async (params) => {
                    const fin = await actions.finalizarCartaRutaMision(params);
                    showTecnicoSuccess(
                      `Ruta ${fin.codigoCarta ?? fin.nombre} finalizada correctamente.`
                    );
                    return fin;
                  }}
                  onAgregarComentario={async (params) => {
                    const act = await actions.agregarComentarioCartaRuta(params);
                    showTecnicoSuccess('Novedad registrada en la ruta.');
                    return act;
                  }}
                  viaticos={snapTecnico.viaticos}
                  onActualizarPosicionGps={async (params) =>
                    actions.actualizarPosicionCartaRuta(params)
                  }
                  onRegistrarViaticoDesdeRuta={(params) =>
                    abrirModalViatico({
                      rutaId: params.rutaId,
                      proyectoId: params.proyectoId,
                      misionId: params.misionId,
                      categoria: params.categoria,
                      notaSugerida: params.notaSugerida,
                    })
                  }
                />
              )}

              {tecnicoTab === 'rutas_tecnico' && (
                <TecnicoRutasView
                  snapshot={snapTecnico}
                  isLoading={isLoadingSnapshot}
                  error={errorSnapshot}
                  isOnline={isOnline}
                  areaUnit={areaUnit}
                  onRetry={() => refrescar()}
                  onAbrirDetalleRuta={abrirDetalleRuta}
                  onAbrirAgenda={() => setTecnicoTab('agenda_tecnico')}
                  onAbrirCartaRuta={() => setTecnicoTab('carta_ruta')}
                />
              )}

              {tecnicoTab === 'ruta_detalle' && (
                <TecnicoRutaDetalleView
                  snapshot={snapTecnico}
                  rutaId={tecnicoRutaDetalleId || snapTecnico.rutas[0]?.id || ''}
                  areaUnit={areaUnit}
                  onChangeAreaUnit={setAreaUnit}
                  liveGpsPoint={liveGpsPoint}
                  isCapturingGps={isCapturingGps}
                  onCaptureLiveGps={() => handleCaptureLiveGps(rutaActivaDetalle?.centroid)}
                  isOnline={isOnline}
                  sessionToken={sesion.token}
                  successBanner={tecnicoSuccessBanner}
                  onVolver={() => setTecnicoTab('rutas_tecnico')}
                  onAbrirTransicion={(srvId) => setTransicionServicioId(srvId)}
                  onAbrirBitacora={(srvId) => {
                    setBitacoraDefaultServicioId(srvId);
                    setIsBitacoraModalOpen(true);
                  }}
                  onReportarViatico={(rId, pId) => abrirModalViatico({ rutaId: rId, proyectoId: pId })}
                />
              )}

              {tecnicoTab === 'agenda_tecnico' && (
                <TecnicoAgendaView
                  snapshot={snapTecnico}
                  isLoading={isLoadingSnapshot}
                  error={errorSnapshot}
                  isOnline={isOnline}
                  onRetry={() => refrescar()}
                  onVolverHoy={() => setTecnicoTab('hoy')}
                  onAbrirDetalleRuta={abrirDetalleRuta}
                />
              )}

              {tecnicoTab === 'viaticos_tecnico' && (
                <TecnicoViaticosView
                  snapshot={snapTecnico}
                  usuarioId={sesion.usuario.id}
                  usuarioNombre={sesion.usuario.nombre}
                  isLoading={isLoadingSnapshot}
                  error={errorSnapshot}
                  isOnline={isOnline}
                  successBanner={tecnicoSuccessBanner}
                  onRetry={() => refrescar()}
                  onNuevoViatico={() =>
                    abrirModalViatico({
                      rutaId: rutaActivaDetalle?.id,
                      proyectoId: rutaActivaDetalle?.proyectoId,
                    })
                  }
                  onEditarViatico={(v) => abrirModalViatico({ editar: v })}
                  onEliminarViatico={async (vId) => {
                    await actions.eliminarViatico(vId);
                    showTecnicoSuccess('Viático pendiente eliminado.');
                  }}
                />
              )}
              </div>
              </main>
            </div>
          </div>
        </div>

        {/* Navegación móvil de 5 botones para Técnico y Chofer */}
        <nav
          aria-label="Navegación principal técnico"
          className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 border-t border-[#CBD5E1] bg-white lg:hidden shadow-[0_-2px_10px_rgba(15,41,66,0.08)] pb-[env(safe-area-inset-bottom)]"
        >
          <button
            type="button"
            onClick={() => setTecnicoTab('hoy')}
            className={`flex flex-col items-center justify-center gap-1 py-2 text-xs font-semibold min-h-[58px] ${
              tecnicoTab === 'hoy' || tecnicoTab === 'agenda_tecnico'
                ? 'text-[#0284C7] bg-[#F8FAFC]'
                : 'text-[#43474D]'
            }`}
          >
            <Compass className="h-4 w-4" />
            <span>Hoy</span>
          </button>

          <button
            type="button"
            onClick={() => setTecnicoTab('carta_ruta')}
            className={`flex flex-col items-center justify-center gap-1 py-2 text-xs font-semibold min-h-[58px] ${
              tecnicoTab === 'carta_ruta'
                ? 'text-[#0284C7] bg-[#F8FAFC]'
                : 'text-[#43474D]'
            }`}
          >
            <Truck className="h-4 w-4" />
            <span>Carta</span>
          </button>

          <button
            type="button"
            onClick={() => setTecnicoTab('rutas_tecnico')}
            className={`flex flex-col items-center justify-center gap-1 py-2 text-xs font-semibold min-h-[58px] ${
              tecnicoTab === 'rutas_tecnico' || tecnicoTab === 'ruta_detalle'
                ? 'text-[#0284C7] bg-[#F8FAFC]'
                : 'text-[#43474D]'
            }`}
          >
            <Route className="h-4 w-4" />
            <span>Rutas</span>
          </button>

          <button
            type="button"
            onClick={() => setIsReportarSelectorOpen(true)}
            className="flex flex-col items-center justify-center gap-1 py-2 text-xs font-bold text-[#0F2942] bg-[#EFF6FF] border-x border-[#E2E8F0] min-h-[58px]"
          >
            <PlusCircle className="h-5 w-5 text-[#0284C7]" />
            <span>Reportar</span>
          </button>

          <button
            type="button"
            onClick={() => setTecnicoTab('viaticos_tecnico')}
            className={`flex flex-col items-center justify-center gap-1 py-2 text-xs font-semibold min-h-[58px] ${
              tecnicoTab === 'viaticos_tecnico'
                ? 'text-[#0284C7] bg-[#F8FAFC]'
                : 'text-[#43474D]'
            }`}
          >
            <Receipt className="h-4 w-4" />
            <span>Viáticos</span>
          </button>
        </nav>

        {/* Drawer móvil de cuenta para Técnico */}
        {isTecnicoMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-slate-900/50 backdrop-blur-[1px] sirius-backdrop-in">
            <button
              type="button"
              aria-label="Cerrar menú"
              onClick={() => setIsTecnicoMenuOpen(false)}
              className="flex-1 w-full"
            />
            <div className="sirius-sheet-up rounded-t-3xl bg-white border-t border-slate-200 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 shadow-2xl max-h-[85dvh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <div className="text-base font-bold text-[#0F2942] truncate">
                    {sesion.usuario.nombre}
                  </div>
                  <div className="text-xs text-[#475569] truncate">
                    {sesion.usuario.email}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[#0284C7] truncate">
                    {empresaNombre} · Técnico de Campo
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsTecnicoMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="rounded-xl border border-slate-200 p-2 text-[#475569] min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {empresasDisponibles.length > 1 && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-[#475569]">Empresa activa</span>
                  <select
                    value={empresaId}
                    onChange={(e) => {
                      handleSeleccionarEmpresa(e.target.value);
                      setIsTecnicoMenuOpen(false);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F2942] min-h-[44px]"
                  >
                    {empresasDisponibles.map((item) => (
                      <option key={item.empresa.id} value={item.empresa.id}>
                        {item.empresa.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setTecnicoTab('carta_ruta');
                    setIsTecnicoMenuOpen(false);
                  }}
                  className="col-span-2 flex items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 text-sm font-semibold text-[#0F2942] min-h-[48px]"
                >
                  <Truck className="h-4 w-4 text-[#0284C7] shrink-0" />
                  <span>Carta de Ruta y Navegación</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTecnicoTab('agenda_tecnico');
                    setIsTecnicoMenuOpen(false);
                  }}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-3 text-sm font-semibold text-[#0F2942] min-h-[48px]"
                >
                  <CalendarDays className="h-4 w-4 text-[#0284C7] shrink-0" />
                  <span>Mi Agenda</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsTecnicoMenuOpen(false);
                    setIsTutorialOpen(true);
                  }}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-3 text-sm font-semibold text-[#0F2942] min-h-[48px]"
                >
                  <HelpCircle className="h-4 w-4 text-[#0284C7] shrink-0" />
                  <span>Guía visual</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsTecnicoMenuOpen(false);
                  void pwaUpdate.forceRefreshView();
                }}
                disabled={pwaUpdate.isChecking}
                className="w-full flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-semibold text-[#0F2942] min-h-[48px] disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <RefreshCw className={`h-4 w-4 text-[#0284C7] ${pwaUpdate.isChecking ? 'animate-spin' : ''}`} />
                  Actualizar vista de la app
                </span>
                <span className="font-mono text-[11px] text-[#475569]">{pwaUpdate.buildId}</span>
              </button>

              <button
                type="button"
                onClick={handleCerrarSesion}
                disabled={isSigningOut}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-[#DC2626] min-h-[48px] disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}
              </button>
            </div>
          </div>
        )}

        {/* Modales de campo para Técnico */}
        <TecnicoReportarSelectorModal
          isOpen={isReportarSelectorOpen}
          onClose={() => setIsReportarSelectorOpen(false)}
          onElegirViatico={() =>
            abrirModalViatico({
              rutaId: rutaActivaDetalle?.id,
              proyectoId: rutaActivaDetalle?.proyectoId,
            })
          }
          onElegirBitacora={() => {
            const srvPreferido = rutaActivaDetalle
              ? snapTecnico.servicios.find((s) => s.rutaId === rutaActivaDetalle.id)?.id
              : undefined;
            setBitacoraDefaultServicioId(srvPreferido);
            setIsBitacoraModalOpen(true);
          }}
        />

        <TecnicoBitacoraModal
          isOpen={isBitacoraModalOpen}
          onClose={() => setIsBitacoraModalOpen(false)}
          snapshot={snapTecnico}
          usuarioActual={sesion.usuario}
          defaultServicioId={bitacoraDefaultServicioId}
          isOnline={isOnline}
          liveGpsPoint={liveGpsPoint}
          resumenAlmacenamiento={fotosSync.resumen}
          onAgregarBitacora={async (datos) => {
            await actions.agregarBitacora(datos);
            showTecnicoSuccess(
              isOnline
                ? 'Entrada agregada a la bitácora.'
                : 'Bitácora guardada en cola offline.'
            );
          }}
        />

        <TecnicoTransicionModal
          isOpen={Boolean(servicioEnTransicion)}
          onClose={() => setTransicionServicioId(null)}
          servicio={servicioEnTransicion}
          ruta={rutaServicioTransicion}
          asignacionesRuta={asignacionesServicioTransicion}
          bitacoraCount={bitacorasServicioTransicion}
          isOnline={isOnline}
          liveGpsPoint={liveGpsPoint}
          onConfirmarTransicion={async (params) => {
            const servicioActualizado = await actions.transicionarServicio(params);
            if (params.nuevoEstado === 'en_campo' || params.nuevoEstado === 'procesando') {
              emitirEventoRutaCampo({
                tipo: params.nuevoEstado === 'en_campo' ? 'inicio_campo' : 'cierre_campo',
                servicioId: params.servicioId,
                servicioFallback: servicioEnTransicion,
                rutaFallback: rutaServicioTransicion,
                checkInOut:
                  params.nuevoEstado === 'en_campo'
                    ? servicioActualizado?.checkInCampo ?? params.payload.checkInCampo
                    : servicioActualizado?.checkOutCampo ?? params.payload.checkOutCampo,
              });
            }
            showTecnicoSuccess(
              params.nuevoEstado === 'en_campo'
                ? 'Servicio iniciado en campo.'
                : 'Servicio cerrado a Procesando.'
            );
          }}
          onAbrirBitacora={(srvId) => {
            setBitacoraDefaultServicioId(srvId);
            setIsBitacoraModalOpen(true);
          }}
        />

        <MobileExpenseCaptureModal
          isOpen={isExpenseModalOpen}
          onClose={() => {
            setIsExpenseModalOpen(false);
            setEditingViatico(null);
            setExpenseDefaultMisionId(undefined);
            setExpenseDefaultCategory(undefined);
            setExpenseDefaultNotes(undefined);
          }}
          proyectos={snapTecnico.proyectos}
          rutas={snapTecnico.rutas}
          misiones={snapTecnico.misiones}
          vehiculos={snapTecnico.vehiculos}
          viaticosExistentes={snapTecnico.viaticos}
          personalIdUsuario={snapTecnico.personalIdUsuario}
          cargoUsuario={
            snapTecnico.personal.find((p) => p.id === snapTecnico.personalIdUsuario)?.cargo ??
            'tecnico'
          }
          rolActivo="tecnico"
          defaultProyectoId={expenseDefaultProyectoId}
          defaultRutaId={expenseDefaultRutaId}
          defaultMisionId={expenseDefaultMisionId}
          defaultCategory={expenseDefaultCategory}
          defaultNotes={expenseDefaultNotes}
          editingViatico={editingViatico}
          isOnline={isOnline}
          sessionToken={sesion.token}
          creadoPorUsuario={sesion.usuario}
          baseLat={snapTecnico.empresa.baseLat}
          baseLon={snapTecnico.empresa.baseLon}
          moneda={snapTecnico.empresa.moneda}
          reglasCaptura={snapTecnico.reglasCapturaViaticos}
          onAddExpense={async (expense) => {
            await actions.registrarViatico(expense);
            showTecnicoSuccess(
              isOnline
                ? `Viático de ${formatRD(expense.montoRD)} registrado.`
                : `Viático guardado en cola offline (${formatRD(expense.montoRD)}).`
            );
          }}
          onEditExpense={async (viaticoId, expense) => {
            await actions.editarViatico(viaticoId, expense);
            showTecnicoSuccess('Viático pendiente actualizado.');
          }}
        />

        <TutorialVisualModal
          isOpen={isTutorialOpen}
          rol="tecnico"
          tarjetas={tutorialesPerfil}
          onClose={handleCerrarTutorial}
          onCompletar={handleCerrarTutorial}
        />

        <AlertaPushCampoOverlay
          eventosActivos={eventosPushActivosOverlay}
          usuarioId={sesion.usuario.id}
          onDismiss={handleDismissPushOverlay}
          onAbrirRuta={(ev) => {
            handleDismissPushOverlay(ev.id);
            if (snapTecnico.rutas.some((r) => r.id === ev.rutaId)) {
              abrirDetalleRuta(ev.rutaId);
            } else {
              setTecnicoTab('rutas_tecnico');
            }
          }}
        />

        {contextoAppAsistente && (
          <AsistenteChatWidget
            isOpen={isAsistenteOpen}
            onOpen={() => setIsAsistenteOpen(true)}
            onClose={() => setIsAsistenteOpen(false)}
            empresaId={snapTecnico.empresa.id}
            usuarioId={sesion.usuario.id}
            sessionToken={sesion.token}
            isOnline={isOnline}
            contextoApp={contextoAppAsistente}
            onEjecutarAccion={handleEjecutarAccionAsistente}
          />
        )}

        {toastMessage && (
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Cerrar notificación"
            className="sirius-toast-pop fixed bottom-36 lg:bottom-[84px] right-4 lg:right-5 z-50 flex items-center gap-2.5 rounded-xl border border-white/15 bg-[#091A2C]/95 backdrop-blur-md px-4 py-3 text-left text-xs font-medium text-white shadow-xl max-w-sm min-h-[44px] hover:bg-[#0F2942]"
          >
            <CheckCircle2 className="sirius-icon-follow h-4 w-4 text-[#86EFAC] shrink-0" />
            <span className="flex-1">{toastMessage}</span>
            <X className="h-3.5 w-3.5 text-white/60 shrink-0" />
          </button>
        )}
      </div>
    );
  }

  // ============================================================================
  // RENDERIZADO ADMIN / COORDINADOR (preserva todas las vistas existentes)
  // ============================================================================
  const snapshot = proyeccion.snapshot;
  const canEdit = puedeCrearOEditarOperacion(rol);
  const canManageComercial = puedeGestionarComercial(rol);
  const canAudit = puedeVerAuditoria(rol);
  const canViewConfig = puedeVerConfiguracion(rol);
  const selectedRuta =
    snapshot.rutas.find((r) => r.id === selectedRutaId) ?? snapshot.rutas[0];
  const proyectoSelectedRuta = selectedRuta
    ? snapshot.proyectos.find((p) => p.id === selectedRuta.proyectoId)
    : undefined;

  const membresiaActivaAdmin = sesion.membresias.find((m) => m.empresaId === snapshot.empresa.id);
  const personalCargoUsuarioAdmin = resolverPersonalYCargoUsuario({
    usuarioId: sesion.usuario.id,
    rol,
    personalIdMembresia: membresiaActivaAdmin?.personalId,
    personal: snapshot.personal,
  });

  const reglasCapturaAdmin: ReglasCapturaViaticosTecnico | undefined =
    configuracion && reglasViaticosVigentes
      ? {
          version: reglasViaticosVigentes.version,
          vigenciaDesde: reglasViaticosVigentes.vigenciaDesde,
          gpsRuta: reglasViaticosVigentes.gpsRuta,
          presetsRapidos: reglasViaticosVigentes.presetsRapidos,
          categoriasViatico: configuracion.categoriasViatico,
        }
      : undefined;

  const handleNavegarPasoOnboarding = async (pasoId: OnboardingPasoId) => {
    if (onboarding) {
      const actualizado = seleccionarPasoOnboarding(onboarding, pasoId);
      await actions.guardarOnboarding(actualizado);
    }
    setIsOnboardingOpen(false);
    if (pasoId === 'empresa') {
      setConfigSeccionInicial('empresa');
      setAdminTab('configuracion');
    } else if (pasoId === 'personal_cargos') {
      setAdminTab('catalogos');
    } else if (pasoId === 'flota') {
      setAdminTab('catalogos');
    } else if (pasoId === 'servicios') {
      setConfigSeccionInicial('servicios');
      setAdminTab('configuracion');
    } else if (pasoId === 'cliente_proyecto') {
      setAdminTab('proyectos');
    } else if (pasoId === 'kmz_demo') {
      setPreloadedKmzForModal(null);
      setDefaultProyectoModal(snapshot.proyectos[0]?.id);
      setIsKmzModalOpen(true);
    }
  };

  const handleOpenKmzInViewer = async (file: File) => {
    try {
      const parsed = await parseKmzOrKmlFile(file);
      setStandaloneKmz(parsed);
      setMapViewerMode('cartografia');
      setAdminTab('map');
      showToast(`Visualizando ${parsed.fileName} en OpenStreetMap.`);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo abrir el archivo KMZ/KML/GeoJSON.'
      );
    }
  };

  const navItems: Array<{
    id: AdminTab;
    label: string;
    shortLabel: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'hoy', label: 'Inicio', shortLabel: 'Inicio', icon: Home },
    ...(canManageComercial
      ? [
          {
            id: 'comercial' as const,
            label: 'Comercial',
            shortLabel: 'Comercial',
            icon: Briefcase,
          },
        ]
      : []),
    { id: 'proyectos', label: 'Proyectos', shortLabel: 'Proyectos', icon: FolderKanban },
    { id: 'presupuestos', label: 'Presupuestos', shortLabel: 'Presupuestos', icon: Calculator },
    { id: 'agenda', label: 'Agenda', shortLabel: 'Agenda', icon: CalendarDays },
    { id: 'carta_ruta', label: 'Cartas de Ruta', shortLabel: 'Cartas Ruta', icon: Truck },
    { id: 'rutas', label: 'Cotizador', shortLabel: 'Cotizador', icon: Route },
    { id: 'map', label: 'Visor KMZ / DWG', shortLabel: 'Visor', icon: Layers },
    { id: 'viaticos', label: 'Viáticos', shortLabel: 'Viáticos', icon: Receipt },
    { id: 'catalogos', label: 'Catálogos', shortLabel: 'Catálogos', icon: Users },
    ...(canAudit
      ? [{ id: 'auditoria' as const, label: 'Auditoría', shortLabel: 'Auditoría', icon: History }]
      : []),
    ...(canViewConfig
      ? [
          {
            id: 'configuracion' as const,
            label: 'Configuración',
            shortLabel: 'Config',
            icon: Settings,
          },
        ]
      : []),
  ];

  const cartasPendientesCount = snapshot.misiones.filter(
    (m) => (m.estadoAprobacion ?? 'aprobada') === 'pendiente_aprobacion'
  ).length;

  const viewerFeatures = standaloneKmz?.features ?? selectedRuta?.features ?? [];
  const viewerCentroid =
    standaloneKmz?.centroid ??
    selectedRuta?.centroid ??
    latLonToUtm19N(snapshot.empresa.baseLat, snapshot.empresa.baseLon, 14);
  const viewerParcelCode =
    standaloneKmz?.autoMeta.parcelCode ?? selectedRuta?.codigoParcela ?? 'KMZ-PREVIEW';
  const viewerFileName = standaloneKmz?.fileName ?? selectedRuta?.kmzFileName ?? '';
  const viewerAreaM2 = standaloneKmz?.totalAreaM2 ?? selectedRuta?.totalAreaM2 ?? 0;
  const viewerPerimeterM = standaloneKmz?.totalPerimeterM ?? selectedRuta?.totalPerimeterM ?? 0;

  const topBarItems = navItems.filter((item) =>
    [
      'hoy',
      'comercial',
      'proyectos',
      'presupuestos',
      'agenda',
      'carta_ruta',
      'viaticos',
      'catalogos',
    ].includes(item.id)
  );

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden w-full max-w-full overflow-x-clip flex flex-col bg-[#F5F5F7] text-[#0D1C2F]">
      <OfflineSyncBanner
        isOnline={isOnline}
        pendingCount={pendingCounts.total}
        pendingCounts={pendingCounts}
        hasConflict={hasConflict}
        isSyncing={isSyncing}
        lastSyncedAt={snapshot.lastSyncedAt}
        avisosLww={avisosLww}
        onDescartarAvisosLww={descartarAvisosLww}
        onSyncNow={handleSyncNow}
      />

      <div className="flex flex-1 min-h-0 lg:overflow-hidden">
        {/* Desktop Sidebar (Slim Icon Rail ampliable a barra completa) */}
        <aside
          className={`hidden lg:flex lg:flex-col lg:h-full lg:overflow-y-auto justify-between gap-4 bg-white border-r border-[#0F2942]/[0.08] py-4 shrink-0 transition-[width] duration-200 ${
            isSidebarExpanded ? 'lg:w-[248px] px-3' : 'lg:w-[76px] items-center px-2.5'
          }`}
        >
          <div className={`flex flex-col gap-3 w-full ${isSidebarExpanded ? '' : 'items-center'}`}>
            {isSidebarExpanded ? (
              <div className="flex items-center justify-between gap-2 px-1">
                <button
                  type="button"
                  onClick={() => setAdminTab('hoy')}
                  className="flex items-center gap-2.5 min-w-0 text-left"
                >
                  <SiriusEmblem size="lg" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold tracking-tight text-[#0F2942] truncate">
                      SIRIUS
                    </div>
                    <div className="text-[11px] font-medium text-[#475569] truncate">
                      {rol === 'admin' ? 'Administrador' : 'Coordinador'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={toggleSidebarExpanded}
                  title="Contraer barra lateral"
                  aria-label="Contraer barra lateral"
                  aria-expanded={true}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-[#F8FAFC] text-[#475569] hover:bg-slate-100 hover:text-[#0F2942] transition-colors shrink-0"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAdminTab('hoy')}
                  title="SIRIUS — Inicio"
                  aria-label="SIRIUS Inicio"
                  className="rounded-2xl hover:opacity-95 transition-opacity"
                >
                  <SiriusEmblem size="xl" />
                </button>
                <button
                  type="button"
                  onClick={toggleSidebarExpanded}
                  title="Ampliar barra lateral"
                  aria-label="Ampliar barra lateral"
                  aria-expanded={false}
                  className="flex h-9 w-10 items-center justify-center rounded-xl border border-slate-200/70 bg-[#F8FAFC] text-[#475569] hover:bg-slate-100 hover:text-[#0F2942] transition-colors"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => abrirModalViatico()}
              title={isSidebarExpanded ? undefined : 'Registrar viático rápido'}
              aria-label="Registrar viático"
              className={`flex items-center rounded-full border border-[#0284C7]/25 bg-sky-50/80 text-[#0284C7] hover:bg-[#0284C7] hover:text-white transition-colors font-semibold text-xs whitespace-nowrap ${
                isSidebarExpanded
                  ? 'h-10 w-full justify-start gap-2.5 px-3.5'
                  : 'h-10 w-10 justify-center'
              }`}
            >
              <Camera className="h-4 w-4 shrink-0" />
              {isSidebarExpanded && <span>Registrar viático</span>}
            </button>

            <nav
              aria-label="Módulos de operación"
              className={`w-full rounded-[18px] border border-[#0F2942]/[0.08] bg-[#FAFAFC] p-1.5 flex flex-col gap-1 ${
                isSidebarExpanded ? '' : 'items-center'
              }`}
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = adminTab === item.id;
                const badgeCount =
                  item.id === 'auditoria'
                    ? alertasNoLeidasCount
                    : item.id === 'comercial'
                    ? alertasComercialesCount
                    : item.id === 'carta_ruta'
                    ? cartasPendientesCount
                    : 0;
                const showAlertBadge = badgeCount > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'auditoria') {
                        setAuditoriaInitialMode('bitacora');
                      }
                      setAdminTab(item.id);
                    }}
                    title={isSidebarExpanded ? undefined : item.label}
                    aria-label={item.label}
                    className={`flex items-center rounded-xl transition-colors whitespace-nowrap ${
                      isSidebarExpanded
                        ? 'h-10 w-full justify-between px-3 text-xs font-semibold'
                        : 'h-10 w-10 justify-center'
                    } ${
                      active
                        ? 'bg-[#0F2942] text-white shadow-sm'
                        : 'text-[#64748B] hover:bg-white hover:text-[#0F2942]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      {isSidebarExpanded && <span className="truncate">{item.label}</span>}
                    </span>
                    {isSidebarExpanded && showAlertBadge && (
                      <span
                        className={`font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                          active
                            ? 'bg-white/20 text-white'
                            : item.id === 'comercial'
                            ? 'bg-amber-50 text-[#B45309]'
                            : 'bg-rose-50 text-[#DC2626]'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div
            className={`w-full rounded-2xl border border-slate-200/70 bg-[#F8FAFC] p-1.5 flex flex-col gap-1 ${
              isSidebarExpanded ? '' : 'items-center'
            }`}
          >
            <button
              type="button"
              onClick={() => setIsTutorialOpen(true)}
              title={isSidebarExpanded ? undefined : 'Ver guía visual'}
              aria-label="Ver guía visual"
              className={`flex items-center rounded-xl text-[#64748B] hover:bg-white hover:text-[#0284C7] transition-colors whitespace-nowrap ${
                isSidebarExpanded
                  ? 'h-10 w-full justify-start gap-3 px-3 text-xs font-semibold'
                  : 'h-10 w-10 justify-center'
              }`}
            >
              <HelpCircle className="h-[18px] w-[18px] shrink-0" />
              {isSidebarExpanded && <span>Ver guía</span>}
            </button>
            <button
              type="button"
              onClick={handleCerrarSesion}
              disabled={isSigningOut}
              title={isSidebarExpanded ? undefined : 'Cerrar sesión'}
              aria-label="Cerrar sesión"
              className={`flex items-center rounded-xl text-[#64748B] hover:bg-rose-50 hover:text-[#DC2626] transition-colors whitespace-nowrap disabled:opacity-50 ${
                isSidebarExpanded
                  ? 'h-10 w-full justify-start gap-3 px-3 text-xs font-semibold'
                  : 'h-10 w-10 justify-center'
              }`}
            >
              <LogOut className="h-[18px] w-[18px] shrink-0" />
              {isSidebarExpanded && (
                <span>{isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}</span>
              )}
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:min-h-0 pb-20 lg:pb-0">
          <header className="sticky top-0 lg:static shrink-0 z-30 flex items-center justify-between gap-3 sm:gap-4 border-b sirius-frosted-bar px-3 sm:px-6 h-14 sm:h-16">
            {/* Zone 1: Brand / Active Company */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 min-w-0">
              <SiriusEmblem size="md" className="lg:hidden" />
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold tracking-tight text-[#0F2942] whitespace-nowrap">
                  SIRIUS
                </div>
                {empresasDisponibles.length > 1 ? (
                  <>
                    <div className="sm:hidden text-xs font-medium text-[#475569] truncate max-w-[130px]">
                      {snapshot.empresa.nombre}
                    </div>
                    <div className="hidden sm:flex items-center gap-1 text-[11px] text-[#475569]">
                      <Building2 className="h-3 w-3 text-[#0284C7] shrink-0" />
                      <select
                        value={empresaId}
                        onChange={(e) => handleSeleccionarEmpresa(e.target.value)}
                        aria-label="Cambiar empresa activa"
                        className="bg-transparent font-medium text-[#475569] hover:text-[#0F2942] focus:outline-none max-w-[155px] truncate"
                      >
                        {empresasDisponibles.map((item) => (
                          <option key={item.empresa.id} value={item.empresa.id}>
                            {item.empresa.nombre}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <div className="text-xs sm:text-[11px] font-medium text-[#475569] truncate max-w-[135px] sm:max-w-[170px]">
                    {snapshot.empresa.nombre}
                  </div>
                )}
              </div>
            </div>

            {/* Zone 2: Clean Top Pill-Track Nav (hidden when expanded sidebar already shows navigation on <2xl) */}
            <nav
              aria-label="Navegación principal"
              className={`items-center gap-1 rounded-full border border-[#0F2942]/[0.08] bg-[#F5F5F7] p-1 min-w-0 ${
                isSidebarExpanded ? 'hidden 2xl:flex' : 'hidden xl:flex'
              }`}
            >
              {topBarItems.map((item) => {
                const active = adminTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAdminTab(item.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                      active
                        ? 'bg-[#0F2942] text-white'
                        : 'text-[#475569] hover:text-[#0F2942]'
                    }`}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Actions & Profile */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <div
                className={`items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                  isSidebarExpanded ? 'hidden 2xl:inline-flex' : 'hidden xl:inline-flex'
                } ${isOnline ? 'text-[#15803D]' : 'text-[#D97706]'}`}
              >
                {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                <span>{isOnline ? 'Conectado' : 'Offline'}</span>
              </div>

              <PWAInstallButton />

              <ThemeToggleButton />

              <NotificationCenterButton
                alertas={alertasOperativas}
                leidasIds={alertasLeidasIds}
                onMarcarLeida={handleMarcarAlertaLeida}
                onMarcarTodasLeidas={handleMarcarTodasAlertasLeidas}
                onEjecutarAccion={(alerta) => {
                  if (alerta.tabDestinoAdmin === 'auditoria') {
                    setAuditoriaInitialMode('alertas');
                  }
                  if (
                    alerta.tabDestinoAdmin === 'proyectos' &&
                    alerta.entidadTipo === 'ruta' &&
                    alerta.entidadId
                  ) {
                    const rutaDestino = snapshot.rutas.find((r) => r.id === alerta.entidadId);
                    if (rutaDestino) {
                      setInitialProyectoId(rutaDestino.proyectoId);
                      setSelectedRutaId(rutaDestino.id);
                    }
                  }
                  if (
                    alerta.tabDestinoAdmin === 'comercial' &&
                    alerta.entidadId
                  ) {
                    setComercialDeepLink({
                      subVista:
                        alerta.moduloEtiqueta === 'Licitaciones'
                          ? 'licitaciones'
                          : 'pipeline',
                      soloVencimientos: alerta.moduloEtiqueta === 'Licitaciones',
                      oportunidadId: alerta.entidadId,
                      token: Date.now(),
                    });
                  }
                  if (alerta.tabDestinoAdmin) {
                    setAdminTab(alerta.tabDestinoAdmin);
                  }
                }}
                onVerCentroAlertas={
                  canAudit
                    ? () => {
                        setAuditoriaInitialMode('alertas');
                        setAdminTab('auditoria');
                      }
                    : undefined
                }
              />

              {canEdit && (
                <button
                  type="button"
                  onClick={() => setIsNuevoProyectoModalOpen(true)}
                  className="group sirius-depth-primary inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3 sm:px-4 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  <FolderPlus className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110" />
                  <span className="hidden sm:inline">Nuevo proyecto</span>
                  <span className="sm:hidden">Proyecto</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(true)}
                aria-label="Abrir menú completo"
                className="lg:hidden relative inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 min-h-[40px] min-w-[40px]"
              >
                <Menu className="h-4 w-4" />
                {alertasNoLeidasCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#DC2626] ring-2 ring-white" />
                )}
              </button>

              <div ref={accountMenuRef} className="relative hidden md:block pl-2 border-l border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isAccountMenuOpen}
                  aria-label="Menú de cuenta y cierre de sesión"
                  className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-slate-100 transition-colors"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0F2942] text-xs font-bold text-white shrink-0">
                    {sesion.usuario.nombre
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div className="leading-tight text-left max-w-[140px]">
                    <div className="text-xs font-semibold text-[#0F2942] truncate">
                      {sesion.usuario.nombre}
                    </div>
                    <div className="text-[11px] text-[#475569] truncate">
                      {rol === 'admin' ? 'Administrador' : 'Coordinador'}
                    </div>
                  </div>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#475569] transition-transform ${
                      isAccountMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isAccountMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Opciones de cuenta"
                    className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg z-50"
                  >
                    <div className="px-3 py-2 border-b border-slate-100">
                      <div className="text-xs font-bold text-[#0F2942] truncate">
                        {sesion.usuario.nombre}
                      </div>
                      <div className="text-[11px] text-[#475569] truncate">
                        {sesion.usuario.email}
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-[#0284C7] truncate">
                        {snapshot.empresa.nombre} · {rol === 'admin' ? 'Administrador' : 'Coordinador'}
                      </div>
                    </div>
                    <div className="pt-1.5 space-y-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          void pwaUpdate.forceRefreshView();
                        }}
                        className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#0F2942] hover:bg-slate-50 transition-colors"
                      >
                        <span className="flex items-center gap-2.5">
                          <RefreshCw className={`h-4 w-4 text-[#0284C7] ${pwaUpdate.isChecking ? 'animate-spin' : ''}`} />
                          Actualizar app / vista
                        </span>
                        <span className="font-mono text-[10px] text-[#475569]">{pwaUpdate.buildId}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          setIsTutorialOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#0F2942] hover:bg-slate-50 transition-colors"
                      >
                        <HelpCircle className="h-4 w-4 text-[#0284C7]" />
                        Ver guía visual
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleCerrarSesion}
                        disabled={isSigningOut}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#DC2626] hover:bg-rose-50 transition-colors disabled:opacity-50"
                      >
                        <LogOut className="h-4 w-4" />
                        {isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          <div
            ref={adminCenterScrollRef}
            className="flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto"
          >
            <main className="p-3.5 sm:p-6 space-y-5 sm:space-y-6 max-w-[1440px] w-full mx-auto pb-24 lg:pb-8 min-w-0">
              <div key={adminTab} className="space-y-5 sm:space-y-6 sirius-step-pose">

            {adminTab === 'hoy' && (
              <AdminHoyView
                rol={rol}
                empresa={snapshot.empresa}
                isLoading={isLoadingSnapshot}
                personal={snapshot.personal}
                proyectos={snapshot.proyectos}
                serviciosConfig={configuracion?.servicios ?? []}
                rutas={snapshot.rutas}
                servicios={snapshot.servicios}
                asignaciones={snapshot.asignaciones}
                cuadrillas={snapshot.cuadrillas}
                vehiculos={snapshot.vehiculos}
                viaticos={snapshot.viaticos}
                misiones={snapshot.misiones}
                rentas={snapshot.rentas}
                clientes={snapshot.clientes}
                contactos={snapshot.contactos ?? []}
                oportunidades={snapshot.oportunidades ?? []}
                actividadesComerciales={snapshot.actividadesComerciales ?? []}
                configuracion={configuracion}
                onboarding={rol === 'admin' ? onboarding : null}
                isDemo={isDemoActivo}
                usuarioNombre={sesion.usuario.nombre}
                onIrAPasoOnboarding={(pasoId) => {
                  handleNavegarPasoOnboarding(pasoId).catch(() => {});
                }}
                onAbrirOnboarding={() => setIsOnboardingOpen(true)}
                onCerrarTarjetaOnboarding={async () => {
                  if (!onboarding) return;
                  const oculta = ocultarTarjetaOnboarding(onboarding);
                  await actions.guardarOnboarding(oculta);
                  showToast(
                    'Tarjeta ocultada. Puedes reabrir el asistente en Configuración → Ayuda y tutorial.'
                  );
                }}
                onAbrirModalViatico={() => abrirModalViatico()}
                avisoCampoSlot={
                  <AvisoVisualCampoBanner
                    eventos={eventosCampoPush}
                    usuarioId={sesion.usuario.id}
                    enCampoCount={
                      snapshot.servicios.filter((s) => s.estado === 'en_campo').length
                    }
                    procesandoRecienteCount={
                      snapshot.servicios.filter((s) => s.estado === 'procesando').length
                    }
                    preferencias={preferenciasPush}
                    permisoBrowser={permisoBrowserPush}
                    onCambiarPreferencias={handleCambiarPreferenciasPush}
                    onSolicitarPermisoBrowser={handleSolicitarPermisoBrowserPush}
                    onSimularPush={simularPushRutaCampo}
                    onMarcarLeido={handleMarcarPushLeido}
                    onMarcarTodosLeidos={handleMarcarTodosPushLeidos}
                    onAbrirRuta={(ev) => {
                      handleMarcarPushLeido(ev.id);
                      if (ev.proyectoId && snapshot.proyectos.some((p) => p.id === ev.proyectoId)) {
                        setInitialProyectoId(ev.proyectoId);
                      }
                      if (snapshot.rutas.some((r) => r.id === ev.rutaId)) {
                        setSelectedRutaId(ev.rutaId);
                      }
                      setAdminTab('proyectos');
                    }}
                  />
                }
                vencimientosProactivosSlot={
                  canManageComercial ? (
                    <VencimientosProactivosPanel
                      itemsActivos={vencimientosFiltrados.activos}
                      itemsPospuestos={vencimientosFiltrados.pospuestos}
                      vistasClaves={vistasVencimientoSet}
                      pospuestasHasta={estadoVencimientos.pospuestasHasta}
                      ventanaDiasUsada={vencimientosCalculados.ventanaDiasUsada}
                      ventanaConfigDefault={ventanaConfigDefaultVencimientos}
                      preferencias={estadoVencimientos.preferencias}
                      permisoBrowser={permisoBrowserPush}
                      moneda={snapshot.empresa.moneda}
                      onAbrirItem={handleAbrirVencimiento}
                      onPosponer={handlePosponerVencimiento}
                      onReactivar={handleReactivarVencimiento}
                      onMarcarVista={handleMarcarVencimientoVisto}
                      onCambiarPreferencias={handleCambiarPreferenciasVencimiento}
                      onSolicitarPermisoBrowser={() => {
                        handleSolicitarPermisoBrowserVencimiento().catch(() => {});
                      }}
                      onProbarAlerta={handleProbarAlertaVencimiento}
                    />
                  ) : undefined
                }
                onIrATab={(tab) => setAdminTab(tab)}
              />
            )}

            {adminTab === 'comercial' && canManageComercial && configuracion && (
              <ComercialPipelineView
                empresaId={snapshot.empresa.id}
                rol={rol}
                usuarioActualId={sesion.usuario.id}
                moneda={snapshot.empresa.moneda}
                clientes={snapshot.clientes}
                contactos={snapshot.contactos ?? []}
                oportunidades={snapshot.oportunidades ?? []}
                actividades={snapshot.actividadesComerciales ?? []}
                proyectos={snapshot.proyectos}
                serviciosCatalogo={serviciosVigentes}
                usuarios={snapshot.usuarios}
                membresias={snapshot.membresias}
                configuracion={configuracion}
                initialSubVista={comercialDeepLink.subVista}
                initialSoloVencimientos={comercialDeepLink.soloVencimientos}
                initialOportunidadId={comercialDeepLink.oportunidadId}
                initialNavToken={comercialDeepLink.token}
                onCrearClienteConContactos={async (datos) => {
                  const res = await actions.crearClienteConContactos(datos);
                  showToast(
                    `Cliente "${res.cliente.nombre}" y contacto "${res.contactoPrincipal.nombre}" registrados.`
                  );
                  return res;
                }}
                onAgregarContactoCliente={async (params) => {
                  const nuevo = await actions.agregarContactoCliente(params);
                  showToast(`Contacto "${nuevo.nombre}" agregado.`);
                  return nuevo;
                }}
                onActualizarContactoCliente={async (contacto) => {
                  const act = await actions.actualizarContactoCliente(contacto);
                  showToast(`Contacto "${act.nombre}" actualizado.`);
                  return act;
                }}
                onCrearOportunidad={async (datos) => {
                  const op = await actions.crearOportunidad(datos);
                  showToast(`Oportunidad "${op.titulo || op.id}" registrada.`);
                  return op;
                }}
                onActualizarOportunidad={async (oportunidad) => {
                  const act = await actions.actualizarOportunidad(oportunidad);
                  showToast('Oportunidad actualizada.');
                  return act;
                }}
                onTransicionarOportunidad={async (params) => {
                  const res = await actions.transicionarOportunidad(params);
                  if (res.proyectoCreado) {
                    showToast(
                      `Oportunidad ganada · Proyecto ${res.proyectoCreado.codigoContrato} generado.`
                    );
                  } else {
                    showToast(`Etapa actualizada a ${res.oportunidad.etapa}.`);
                  }
                  return res;
                }}
                onSaltarVisitaTecnica={async (params) => {
                  const act = await actions.saltarVisitaTecnicaOportunidad(params);
                  showToast('Visita técnica omitida y etapa actualizada.');
                  return act;
                }}
                onToggleDocumentoLicitacion={async (params) =>
                  actions.toggleDocumentoLicitacion(params)
                }
                onRegistrarActividad={async (params) => {
                  const act = await actions.registrarActividadComercial(params);
                  showToast('Actividad comercial registrada.');
                  return act;
                }}
                onImportarCsvContactos={async (items) => {
                  const res = await actions.importarCsvContactosConfirmado(items);
                  showToast(
                    `CSV importado: ${res.clientesCreados} cliente(s) y ${res.contactosCreados} contacto(s).`
                  );
                  return res;
                }}
                onIrAProyecto={(proyId) => {
                  setInitialProyectoId(proyId);
                  setAdminTab('proyectos');
                }}
                empresa={snapshot.empresa}
                onIrACotizador={() => setAdminTab('rutas')}
                onCargarDemoComercial={async () => {
                  const res = await actions.cargarDemoComercial();
                  showToast(
                    res.oportunidadesAgregadas > 0
                      ? `Demo comercial cargado: ${res.oportunidadesAgregadas} oportunidad(es) agregadas.`
                      : 'Los datos demo comerciales ya están presentes en el tablero.'
                  );
                  return res;
                }}
              />
            )}

            {adminTab === 'proyectos' && (
              <ProyectosView
                rol={rol}
                isLoading={isLoadingSnapshot}
                usuarioActual={sesion.usuario}
                clientes={snapshot.clientes}
                contactos={snapshot.contactos ?? []}
                proyectos={snapshot.proyectos}
                presupuestos={snapshot.presupuestos ?? []}
                rutas={snapshot.rutas}
                servicios={snapshot.servicios}
                bitacoras={snapshot.bitacoras}
                viaticos={snapshot.viaticos}
                asignaciones={snapshot.asignaciones}
                cuadrillas={snapshot.cuadrillas}
                personal={snapshot.personal}
                vehiculos={snapshot.vehiculos}
                rentas={snapshot.rentas}
                enlacesCompartidos={snapshot.enlacesCompartidos ?? []}
                configuracion={configuracion}
                rutasAsignadasIds={rutasAsignadasAdminIds}
                areaUnit={areaUnit}
                pendingSyncCount={pendingCounts.total}
                serviciosCatalogo={serviciosVigentes}
                factoresTerreno={factoresTerrenoVigentes}
                moneda={snapshot.empresa.moneda}
                empresaNombre={snapshot.empresa.nombre}
                empresaRnc={snapshot.empresa.rnc}
                empresaTelefono={snapshot.empresa.telefono}
                onChangeAreaUnit={setAreaUnit}
                onCrearClienteConContactos={async (datos) => {
                  const res = await actions.crearClienteConContactos(datos);
                  showToast(`Cliente "${res.cliente.nombre}" registrado.`);
                  return res;
                }}
                onImportarProyectosExcelConfirmado={async (params) => {
                  const res = await actions.importarProyectosExcelConfirmado(params);
                  showToast(
                    `Importación Excel: ${res.proyectosCreados.length} proyecto(s) creados.`
                  );
                  return res;
                }}
                onCrearProyecto={async (datos) => {
                  const creado = await actions.crearProyecto(datos);
                  showToast(`Proyecto "${datos.nombre}" creado.`);
                  return creado;
                }}
                onActualizarProyecto={async (proyecto) => {
                  await actions.actualizarProyecto(proyecto);
                  showToast(`Proyecto "${proyecto.nombre}" actualizado.`);
                }}
                onCancelarProyecto={async (params) => {
                  await actions.cancelarProyecto(params);
                  showToast('Proyecto cancelado correctamente.');
                }}
                onCancelarRuta={async (params) => {
                  await actions.cancelarRuta(params);
                  showToast('Ruta cancelada correctamente.');
                }}
                onCancelarServicio={async (params) => {
                  await actions.cancelarServicio(params);
                  showToast('Servicio cancelado correctamente.');
                }}
                onCrearEnlaceCompartido={async (params) => {
                  const enlace = await actions.crearEnlaceCompartido(params);
                  showToast('Enlace compartido generado.');
                  return enlace;
                }}
                onRevocarEnlaceCompartido={async (enlaceId) => {
                  await actions.revocarEnlaceCompartido(enlaceId);
                  showToast('Enlace revocado.');
                }}
                onCrearVersionPresupuesto={async (params) => {
                  const creado = await actions.crearVersionPresupuestoProyecto(params);
                  showToast(
                    `Presupuesto v${creado.version} (${creado.estado}) guardado.`
                  );
                }}
                onEditarBorradorPresupuesto={async (params) => {
                  const act = await actions.editarBorradorPresupuestoProyecto(params);
                  showToast(`Borrador de presupuesto v${act.version} actualizado.`);
                }}
                onTransicionarPresupuesto={async (params) => {
                  const act = await actions.transicionarPresupuestoProyecto(params);
                  showToast(`Presupuesto v${act.version} marcado como ${act.estado}.`);
                }}
                onAbrirNuevaRutaKmz={(proyId) => {
                  setPreloadedKmzForModal(null);
                  setDefaultProyectoModal(proyId);
                  setIsKmzModalOpen(true);
                }}
                onAgregarServicioARuta={async (datos) => {
                  await actions.crearServicio(datos);
                  showToast(`Servicio "${datos.nombre}" agregado.`);
                }}
                onTransicionarServicio={async (params) => {
                  const servicioActualizado = await actions.transicionarServicio(params);
                  if (params.nuevoEstado === 'en_campo' || params.nuevoEstado === 'procesando') {
                    emitirEventoRutaCampo({
                      tipo: params.nuevoEstado === 'en_campo' ? 'inicio_campo' : 'cierre_campo',
                      servicioId: params.servicioId,
                      checkInOut:
                        params.nuevoEstado === 'en_campo'
                          ? servicioActualizado?.checkInCampo ?? params.payload?.checkInCampo
                          : servicioActualizado?.checkOutCampo ?? params.payload?.checkOutCampo,
                    });
                  }
                  showToast(`Estado actualizado a "${params.nuevoEstado}".`);
                }}
                onAgregarBitacora={async (datos) => {
                  await actions.agregarBitacora(datos);
                  showToast('Entrada agregada a la bitácora.');
                }}
                onVerRutaEnMapa={(rId) => {
                  setStandaloneKmz(null);
                  setSelectedRutaId(rId);
                  setMapViewerMode('cartografia');
                  setAdminTab('map');
                }}
                onCalcularRuta={(rId) => {
                  setSelectedRutaId(rId);
                  setAdminTab('rutas');
                }}
                onReportarViaticoEnRuta={(rId, pId) =>
                  abrirModalViatico({ rutaId: rId, proyectoId: pId })
                }
                onAbrirPanelPresupuestos={() => setAdminTab('presupuestos')}
                initialSelectedProyectoId={initialProyectoId}
                onConsumeInitialProyectoId={() => setInitialProyectoId(null)}
                onAbrirNuevoProyecto={() => setIsNuevoProyectoModalOpen(true)}
                isOnline={isOnline}
                sessionToken={sesion.token}
                credencialesSateliteDisponibles={credencialesSateliteDisponibles}
                consultasSateliteHoy={consultasSateliteHoy}
                onConsultasSateliteActualizadas={setConsultasSateliteHoy}
                onGuardarAnalisisSatelital={async (proyectoId, analisis) => {
                  await actions.guardarAnalisisSatelitalProyecto({ proyectoId, analisis });
                  showToast(
                    `Análisis NDVI guardado (${analisis.ndviPromedio.toFixed(2)} · ${analisis.etiquetaClasificacion}).`
                  );
                }}
              />
            )}

            {adminTab === 'presupuestos' && (
              <PresupuestosView
                rol={rol}
                snapshot={snapshot}
                configuracion={configuracion}
                isLoading={isLoadingSnapshot}
                onCrearVersionPresupuesto={async (params) => {
                  const creado = await actions.crearVersionPresupuestoProyecto(params);
                  showToast(`Presupuesto v${creado.version} (${creado.estado}) guardado.`);
                }}
                onEditarBorradorPresupuesto={async (params) => {
                  const act = await actions.editarBorradorPresupuestoProyecto(params);
                  showToast(`Borrador de presupuesto v${act.version} actualizado.`);
                }}
                onTransicionarPresupuesto={async (params) => {
                  const act = await actions.transicionarPresupuestoProyecto(params);
                  showToast(`Presupuesto v${act.version} marcado como ${act.estado}.`);
                }}
              />
            )}

            {adminTab === 'agenda' && (
              <AgendaView
                rol={rol}
                isLoading={isLoadingSnapshot}
                usuarioActual={sesion.usuario}
                rutas={snapshot.rutas}
                cuadrillas={snapshot.cuadrillas}
                personal={snapshot.personal}
                vehiculos={snapshot.vehiculos}
                equipos={snapshot.equipos}
                asignaciones={snapshot.asignaciones}
                rentas={snapshot.rentas}
                misiones={snapshot.misiones}
                feriados={configuracion?.feriados}
                umbralCercaniaRentaKm={rendimientoFlotaVigente?.umbralCercaniaRentaKm}
                onGuardarAsignacion={async (datos) => {
                  await actions.guardarAsignacion(datos);
                  showToast(
                    datos.overrideConflicto
                      ? 'Asignación guardada con excepción auditada.'
                      : 'Asignación de cuadrilla programada.'
                  );
                }}
                onReducirAsignacion={async (params) => {
                  await actions.reducirAsignacion(params);
                  showToast('Recursos de asignación actualizados.');
                }}
                onEliminarAsignacion={async (asigId) => {
                  await actions.eliminarAsignacion(asigId);
                  showToast('Asignación eliminada.');
                }}
              />
            )}

            {adminTab === 'carta_ruta' && (
              <CartaRutaMisionView
                rol={rol}
                empresa={snapshot.empresa}
                misiones={snapshot.misiones}
                rutas={snapshot.rutas}
                vehiculos={snapshot.vehiculos}
                personal={snapshot.personal}
                isOnline={isOnline}
                usuarioActualId={sesion.usuario.id}
                onGuardarSolicitud={async (datos) => {
                  const guardada = await actions.guardarSolicitudCartaRuta(datos);
                  showToast(
                    guardada.estadoAprobacion === 'aprobada'
                      ? `Carta de ruta ${guardada.codigoCarta ?? guardada.nombre} aprobada y asignada.`
                      : `Solicitud ${guardada.codigoCarta ?? guardada.nombre} guardada.`
                  );
                  return guardada;
                }}
                onAprobarCartaRuta={async (params) => {
                  const aprobada = await actions.aprobarCartaRutaMision(params);
                  showToast(
                    `Carta ${aprobada.codigoCarta ?? aprobada.nombre} aprobada con +${aprobada.margenCombustiblePct ?? params.margenCombustiblePct}% margen.`
                  );
                  return aprobada;
                }}
                onNegarCartaRuta={async (params) => {
                  const negada = await actions.negarCartaRutaMision(params);
                  showToast(`Solicitud ${negada.codigoCarta ?? negada.nombre} negada.`);
                  return negada;
                }}
                onIniciarRuta={async (params) => {
                  const iniciada = await actions.iniciarCartaRutaMision(params);
                  showToast(`Ruta ${iniciada.codigoCarta ?? iniciada.nombre} iniciada.`);
                  return iniciada;
                }}
                onRegistrarParada={async (params) => {
                  const act = await actions.registrarParadaCartaRuta(params);
                  showToast(
                    params.omitir ? 'Parada marcada como omitida.' : 'Llegada a parada registrada.'
                  );
                  return act;
                }}
                onFinalizarRuta={async (params) => {
                  const fin = await actions.finalizarCartaRutaMision(params);
                  showToast(`Carta de ruta ${fin.codigoCarta ?? fin.nombre} finalizada.`);
                  return fin;
                }}
                onAgregarComentario={async (params) => {
                  const act = await actions.agregarComentarioCartaRuta(params);
                  showToast('Actividad registrada en la carta de ruta.');
                  return act;
                }}
                viaticos={snapshot.viaticos}
                onActualizarPosicionGps={async (params) =>
                  actions.actualizarPosicionCartaRuta(params)
                }
                onRegistrarViaticoDesdeRuta={(params) =>
                  abrirModalViatico({
                    rutaId: params.rutaId,
                    proyectoId: params.proyectoId,
                    misionId: params.misionId,
                    categoria: params.categoria,
                    notaSugerida: params.notaSugerida,
                  })
                }
              />
            )}

            {adminTab === 'rutas' && (
              <RouteServicesCalculator
                rutas={snapshot.rutas}
                proyectos={snapshot.proyectos}
                vehiculos={snapshot.vehiculos}
                selectedRuta={selectedRuta}
                isLoading={isLoadingSnapshot}
                canEdit={canEdit}
                creadoPorUsuario={sesion.usuario}
                baseLat={snapshot.empresa.baseLat}
                baseLon={snapshot.empresa.baseLon}
                baseDireccion={snapshot.empresa.direccionBase}
                serviciosVigentes={serviciosVigentes}
                factoresTerreno={factoresTerrenoVigentes}
                reglasViaticos={reglasViaticosVigentes}
                moneda={snapshot.empresa.moneda}
                sessionToken={sesion.token}
                isOnline={isOnline}
                onSelectRuta={setSelectedRutaId}
                onApplyToRuta={async ({
                  rutaId,
                  proyectoId,
                  fechaPrevista,
                  budgetViaticosRD,
                  contractValueRD,
                  serviciosPropuestos,
                  routeSummary,
                }) => {
                  const rutaObj = snapshot.rutas.find((r) => r.id === rutaId);
                  const proyObj = snapshot.proyectos.find((p) => p.id === proyectoId);
                  if (rutaObj) {
                    await actions.actualizarRuta({
                      ...rutaObj,
                      ...(fechaPrevista ? { fechaPrevista } : {}),
                      routeSummary,
                    });
                  }
                  if (proyObj) {
                    await actions.actualizarProyecto({
                      ...proyObj,
                      presupuestoViaticosRD: budgetViaticosRD,
                      valorContratoRD: contractValueRD,
                    });
                  }
                  for (const sp of serviciosPropuestos) {
                    const existente = snapshot.servicios.find(
                      (s) => s.rutaId === rutaId && s.tipoServicioId === sp.tipoServicioId
                    );
                    if (!existente) {
                      await actions.crearServicio({
                        rutaId,
                        tipoServicioId: sp.tipoServicioId,
                        nombre: sp.nombre,
                        cotizacionRD: sp.cotizacionRD,
                        configVersion: sp.configVersion,
                        tarifaBaseUsadaRD: sp.tarifaBaseUsadaRD,
                        recargosUsadosRD: sp.recargosUsadosRD,
                        estado: 'cotizado',
                      });
                    } else if (
                      existente.estado === 'cotizado' &&
                      existente.cotizacionRD !== sp.cotizacionRD
                    ) {
                      await actions.actualizarServicio({
                        ...existente,
                        nombre: sp.nombre,
                        cotizacionRD: sp.cotizacionRD,
                        configVersion: sp.configVersion,
                        tarifaBaseUsadaRD: sp.tarifaBaseUsadaRD,
                        recargosUsadosRD: sp.recargosUsadosRD,
                      });
                    }
                  }
                  showToast(
                    `Presupuesto (${formatRD(budgetViaticosRD, snapshot.empresa.moneda)}) y servicios aplicados al proyecto.`
                  );
                }}
                onRegisterKmzFromCalculator={(parsed) => {
                  setPreloadedKmzForModal(parsed);
                  setIsKmzModalOpen(true);
                }}
                onLogRouteExpenses={async (items) => {
                  for (const item of items) {
                    await actions.registrarViatico(item);
                  }
                  setAdminTab('viaticos');
                  showToast(`${items.length} viático(s) de ruta registrados en el libro.`);
                }}
                onOpenExpenseModal={() =>
                  abrirModalViatico({
                    rutaId: selectedRuta?.id,
                    proyectoId: selectedRuta?.proyectoId,
                  })
                }
              />
            )}

            {adminTab === 'map' && (
              <section className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F2942]">
                      Visor Cartográfico y Planos CAD
                    </h2>
                    <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
                      {mapViewerMode === 'planos'
                        ? 'Lectura vectorial CAD local para arquitectura e ingeniería'
                        : 'Parcelas, polilíneas y coordenadas UTM Zona 19N sobre OSM'}
                    </p>
                  </div>

                  <div className="inline-flex rounded-2xl border border-slate-200/80 bg-white p-1 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setMapViewerMode('cartografia')}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        mapViewerMode === 'cartografia'
                          ? 'bg-[#0F2942] text-white shadow-sm'
                          : 'text-[#475569] hover:text-[#0F2942]'
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Mapa cartográfico
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapViewerMode('planos')}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        mapViewerMode === 'planos'
                          ? 'bg-[#0F2942] text-white shadow-sm'
                          : 'text-[#475569] hover:text-[#0F2942]'
                      }`}
                    >
                      <Compass className="h-3.5 w-3.5" />
                      Planos DWG / DXF
                    </button>
                  </div>
                </div>

                {mapViewerMode === 'cartografia' ? (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4">
                      <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                        <select
                          value={standaloneKmz ? '__standalone__' : selectedRuta?.id ?? ''}
                          onChange={(e) => {
                            if (e.target.value !== '__standalone__') {
                              setStandaloneKmz(null);
                              setSelectedRutaId(e.target.value);
                            }
                          }}
                          className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-[#0D1C2F] min-h-[40px] max-w-full"
                        >
                          {standaloneKmz && (
                            <option value="__standalone__">
                              Vista previa: {standaloneKmz.fileName}
                            </option>
                          )}
                          {snapshot.rutas.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.codigoParcela} — {r.nombre} ({r.provincia})
                            </option>
                          ))}
                        </select>

                        <input
                          ref={viewerFileInputRef}
                          type="file"
                          accept=".kmz,.kml,.geojson,.json"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleOpenKmzInViewer(f);
                            e.target.value = '';
                          }}
                        />

                        <button
                          type="button"
                          onClick={() => viewerFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[40px] whitespace-nowrap shrink-0"
                        >
                          <FileUp className="h-4 w-4 text-[#0284C7]" />
                          Previsualizar KMZ
                        </button>

                        {standaloneKmz && canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreloadedKmzForModal(standaloneKmz);
                              setIsKmzModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[40px] whitespace-nowrap shrink-0"
                          >
                            <Plus className="h-4 w-4" />
                            Guardar en proyecto
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCaptureLiveGps()}
                        disabled={isCapturingGps}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0369A1] disabled:opacity-60 min-h-[40px] whitespace-nowrap shrink-0"
                      >
                        <Compass className="h-4 w-4" />
                        {isCapturingGps ? 'Fijando GPS...' : 'Capturar GPS'}
                      </button>
                    </div>

                    <KmzOsmViewer
                      parcelCode={viewerParcelCode}
                      fileName={viewerFileName}
                      features={viewerFeatures}
                      centroid={viewerCentroid}
                      totalAreaM2={viewerAreaM2}
                      totalPerimeterM={viewerPerimeterM}
                      areaUnit={areaUnit}
                      onChangeAreaUnit={setAreaUnit}
                      liveGpsPoint={liveGpsPoint}
                      onDropFile={handleOpenKmzInViewer}
                      serviciosPrevistos={
                        !standaloneKmz && selectedRuta
                          ? snapshot.servicios
                              .filter((s) => s.rutaId === selectedRuta.id)
                              .map((s) => ({ codigo: s.tipoServicioId, nombre: s.nombre }))
                          : []
                      }
                      catalogoServicios={serviciosVigentes
                        .filter((s) => s.activo)
                        .map((s) => ({
                          codigo: s.codigo,
                          nombre: s.nombre,
                          subtitulo: s.subtitulo,
                        }))}
                      ubicacionLabel={
                        !standaloneKmz && selectedRuta
                          ? `${selectedRuta.ubicacion} · ${selectedRuta.provincia}`
                          : standaloneKmz?.autoMeta.province
                      }
                      sessionToken={sesion.token}
                      isOnline={isOnline}
                      satelitePanelProps={
                        !standaloneKmz && selectedRuta && proyectoSelectedRuta
                          ? {
                              parcelaId: selectedRuta.id,
                              ruta: selectedRuta,
                              analisisGuardado:
                                proyectoSelectedRuta.analisisSatelital?.parcelaId === selectedRuta.id
                                  ? proyectoSelectedRuta.analisisSatelital
                                  : undefined,
                              historialSatelital: proyectoSelectedRuta.historialSatelital,
                              proyectoNombre: proyectoSelectedRuta.nombre,
                              codigoContrato: proyectoSelectedRuta.codigoContrato,
                              clienteNombre: snapshot.clientes.find(
                                (c) => c.id === proyectoSelectedRuta.clienteId
                              )?.nombre,
                              clienteRnc: snapshot.clientes.find(
                                (c) => c.id === proyectoSelectedRuta.clienteId
                              )?.rnc,
                              empresaNombre: snapshot.empresa.nombre,
                              empresaRnc: snapshot.empresa.rnc,
                              empresaTelefono: snapshot.empresa.telefono,
                              sateliteConfig: sateliteConfigVigente,
                              isOnline,
                              credencialesDisponibles: credencialesSateliteDisponibles,
                              consultasHoy: consultasSateliteHoy,
                              canCalculate:
                                canEdit &&
                                selectedRuta.estado !== 'cancelada' &&
                                proyectoSelectedRuta.estado !== 'cancelado',
                              sessionToken: sesion.token,
                              onConsultasActualizadas: setConsultasSateliteHoy,
                              onGuardarAnalisis: async (analisis) => {
                                await actions.guardarAnalisisSatelitalProyecto({
                                  proyectoId: proyectoSelectedRuta.id,
                                  analisis,
                                });
                                showToast(
                                  `Análisis NDVI guardado en ${proyectoSelectedRuta.nombre} (${analisis.ndviPromedio.toFixed(2)}).`
                                );
                              },
                            }
                          : undefined
                      }
                    />
                  </>
                ) : (
                  <DwgPlanViewer
                    plan={loadedDwgPlan}
                    referenceParcel={
                      viewerFeatures.length > 0
                        ? {
                            codigoParcela: viewerParcelCode,
                            nombre: viewerFileName,
                            features: viewerFeatures,
                            centroid: viewerCentroid,
                          }
                        : null
                    }
                    onPlanLoaded={(next) => {
                      setLoadedDwgPlan(next);
                      if (next) {
                        showToast(`Plano ${next.fileName} cargado (${next.layers.length} capas).`);
                      }
                    }}
                  />
                )}
              </section>
            )}

            {adminTab === 'viaticos' && (
              <ViaticosView
                rol={rol}
                usuarioActualId={sesion.usuario.id}
                usuarioActualNombre={sesion.usuario.nombre}
                membresias={snapshot.membresias}
                isLoading={isLoadingSnapshot}
                viaticos={snapshot.viaticos}
                proyectos={snapshot.proyectos}
                misiones={snapshot.misiones}
                rentas={snapshot.rentas}
                cargos={cargos}
                configuracion={configuracion ?? undefined}
                empresaNombre={snapshot.empresa.nombre}
                empresaRnc={snapshot.empresa.rnc}
                moneda={snapshot.empresa.moneda}
                onAbrirModalNuevo={() => abrirModalViatico()}
                onDecidirViatico={async (params) => {
                  await actions.decidirViatico(params);
                  showToast(`Viático marcado como ${params.nuevoEstado}.`);
                }}
                onActualizarReparto={async (viaticoId, repartos) => {
                  await actions.actualizarRepartoViatico(viaticoId, repartos);
                  showToast('Reparto exacto por proyecto actualizado.');
                }}
                onEliminarViatico={async (viaticoId) => {
                  await actions.eliminarViatico(viaticoId);
                  showToast('Viático eliminado.');
                }}
              />
            )}

            {adminTab === 'catalogos' && (
              <CatalogosView
                rol={rol}
                isLoading={isLoadingSnapshot}
                clientes={snapshot.clientes}
                contactos={snapshot.contactos ?? []}
                personal={snapshot.personal}
                cargos={cargos}
                vehiculos={snapshot.vehiculos}
                combustiblesVigentes={combustiblesVigentes}
                equipos={snapshot.equipos}
                cuadrillas={snapshot.cuadrillas}
                misiones={snapshot.misiones}
                rutas={snapshot.rutas}
                proyectos={snapshot.proyectos}
                asignaciones={snapshot.asignaciones}
                viaticos={snapshot.viaticos}
                bitacoras={snapshot.bitacoras}
                rentas={snapshot.rentas}
                rendimientoConfig={rendimientoFlotaVigente}
                reglasViaticos={reglasViaticosVigentes}
                usuarioActual={sesion.usuario}
                moneda={snapshot.empresa.moneda}
                onCrearClienteConContactos={async (datos) => {
                  const res = await actions.crearClienteConContactos(datos);
                  showToast(`Cliente "${res.cliente.nombre}" registrado.`);
                  return res;
                }}
                onGuardarPersonal={async (item) => {
                  await actions.guardarPersonal(item);
                }}
                onGuardarVehiculo={async (item) => {
                  await actions.guardarVehiculo(item);
                }}
                onGuardarEquipo={async (item) => {
                  await actions.guardarEquipo(item);
                }}
                onGuardarCuadrilla={async (item) => {
                  await actions.guardarCuadrilla(item);
                }}
                onGuardarRenta={async (datos) => {
                  await actions.guardarRenta(datos);
                  showToast('Renta registrada en flota/equipos.');
                }}
                onDevolverRenta={async (params) => {
                  await actions.devolverRenta(params);
                  showToast('Devolución de renta registrada.');
                }}
                onCrearMision={async (datos) => {
                  await actions.crearMision(datos);
                  showToast(`Misión "${datos.nombre}" creada.`);
                }}
              />
            )}

            {adminTab === 'auditoria' && canAudit && (
              <AuditoriaView
                historial={snapshot.historial}
                isLoading={isLoadingSnapshot}
                alertas={alertasOperativas}
                alertasLeidasIds={alertasLeidasIds}
                onMarcarAlertaLeida={handleMarcarAlertaLeida}
                onMarcarTodasAlertasLeidas={handleMarcarTodasAlertasLeidas}
                onIrAModulo={(tab) => setAdminTab(tab)}
                initialViewMode={auditoriaInitialMode}
              />
            )}

            {adminTab === 'configuracion' && canViewConfig && configuracion && (
              <ConfiguracionView
                rol={rol}
                isLoading={isLoadingSnapshot}
                usuarioActualId={sesion.usuario.id}
                empresa={snapshot.empresa}
                configuracion={configuracion}
                membresias={snapshot.membresias}
                usuarios={snapshot.usuarios}
                personal={snapshot.personal}
                vehiculos={snapshot.vehiculos}
                isDemo={isDemoActivo}
                seccionInicial={configSeccionInicial}
                onActualizarEmpresa={async (emp) => {
                  await actions.actualizarEmpresa(emp);
                  showToast('Datos de la empresa actualizados.');
                }}
                onGuardarMembresiaUsuario={async (params) => {
                  await actions.guardarMembresiaUsuario(params);
                  showToast(`Acceso guardado para ${params.email}.`);
                }}
                onActualizarAccesoMembresia={async (params) => {
                  await actions.actualizarAccesoMembresia(params);
                  showToast('Permiso de usuario actualizado.');
                }}
                onEstablecerDelegadoViaticos={async (delegadoUsuarioId) => {
                  await actions.establecerDelegadoViaticos(delegadoUsuarioId);
                  showToast(
                    delegadoUsuarioId
                      ? 'Delegación de aprobación actualizada.'
                      : 'Delegación removida.'
                  );
                }}
                onGuardarCargoConfig={async (cargo) => {
                  await actions.guardarCargoConfig(cargo);
                  showToast(`Cargo "${cargo.etiqueta}" guardado.`);
                }}
                onEliminarCargoConfig={async (codigo) => {
                  await actions.eliminarCargoConfig(codigo);
                  showToast('Cargo eliminado del catálogo.');
                }}
                onCrearTipoCombustible={async (params) => {
                  await actions.crearTipoCombustible(params);
                  showToast(`Combustible "${params.nombre}" agregado.`);
                }}
                onAgregarVigenciaCombustible={async (params) => {
                  await actions.agregarVigenciaCombustible(params);
                  showToast(`Nueva vigencia de combustible (${params.vigenciaDesde}) guardada.`);
                }}
                onCrearServicioCatalogo={async (params) => {
                  await actions.crearServicioCatalogo(params);
                  showToast(`Servicio "${params.nombre}" agregado al catálogo.`);
                }}
                onAgregarVigenciaServicio={async (params) => {
                  await actions.agregarVigenciaServicio(params);
                  showToast(`Nueva vigencia (${params.tarifa.vigenciaDesde}) aplicada.`);
                }}
                onAgregarVigenciaFactoresTerreno={async (factores) => {
                  await actions.agregarVigenciaFactoresTerreno(factores);
                  showToast(`Factores de terreno vigentes desde ${factores.vigenciaDesde} guardados.`);
                }}
                onAgregarVigenciaReglasViaticos={async (reglas) => {
                  await actions.agregarVigenciaReglasViaticos(reglas);
                  showToast(`Reglas vigentes desde ${reglas.vigenciaDesde} guardadas.`);
                }}
                onAgregarVigenciaTopeViatico={async (params) => {
                  await actions.agregarVigenciaTopeViatico(params);
                  showToast(
                    `Tope de viático (${params.categoria}) vigente desde ${params.vigenciaDesde} guardado.`
                  );
                }}
                onAgregarVigenciaRendimientoFlota={async (regla) => {
                  await actions.agregarVigenciaRendimientoFlota(regla);
                  showToast(
                    `Parámetros de rendimiento y cercanía vigentes desde ${regla.vigenciaDesde} guardados.`
                  );
                }}
                onAgregarVigenciaSatelite={async (params) => {
                  await actions.agregarVigenciaSatelite(params);
                  showToast(
                    `Configuración satelital guardada (${params.satelite.habilitado ? 'habilitada' : 'apagada'}).`
                  );
                }}
                onAgregarVigenciaComercial={async (params) => {
                  await actions.agregarVigenciaComercial(params);
                  showToast(
                    `Reglas comerciales vigentes desde ${params.comercial.vigenciaDesde} guardadas.`
                  );
                }}
                onGuardarFeriadosOperativos={async (feriados, detalle) => {
                  await actions.guardarFeriadosOperativos(feriados, detalle);
                  showToast('Calendario operativo de feriados RD actualizado.');
                }}
                onAbrirTutorial={() => setIsTutorialOpen(true)}
                onReiniciarOnboarding={async () => {
                  const nuevo = reiniciarOnboarding(snapshot.empresa.id);
                  await actions.guardarOnboarding(nuevo);
                  setIsOnboardingOpen(true);
                  showToast('Asistente de puesta en marcha reiniciado.');
                }}
              />
            )}
              </div>
            </main>
          </div>
        </div>
      </div>

      {/* Mobile Sticky 5-Button Navigation Bar para Admin / Coordinador */}
      <nav
        aria-label="Navegación móvil principal"
        className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 border-t border-[#CBD5E1] bg-white lg:hidden shadow-[0_-2px_10px_rgba(15,41,66,0.08)] pb-[env(safe-area-inset-bottom)]"
      >
        {[
          { id: 'hoy' as const, label: 'Inicio', icon: Home },
          { id: 'proyectos' as const, label: 'Proyectos', icon: FolderKanban },
          { id: 'agenda' as const, label: 'Agenda', icon: CalendarDays },
          { id: 'viaticos' as const, label: 'Viáticos', icon: Receipt },
        ].map((item) => {
          const Icon = item.icon;
          const active = adminTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setIsMobileDrawerOpen(false);
                setAdminTab(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-1 py-2 text-xs font-semibold min-h-[58px] ${
                active ? 'text-[#0284C7] bg-[#F8FAFC]' : 'text-[#43474D]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setIsMobileDrawerOpen((prev) => !prev)}
          className={`relative flex flex-col items-center justify-center gap-1 py-2 text-xs font-semibold min-h-[58px] ${
            isMobileDrawerOpen ||
            [
              'comercial',
              'presupuestos',
              'carta_ruta',
              'rutas',
              'map',
              'catalogos',
              'auditoria',
              'configuracion',
            ].includes(adminTab)
              ? 'text-[#0284C7] bg-[#F8FAFC]'
              : 'text-[#43474D]'
          }`}
        >
          <Menu className="h-4 w-4" />
          <span>Más</span>
          {alertasNoLeidasCount > 0 && (
            <span className="absolute top-2 right-4 h-2 w-2 rounded-full bg-[#DC2626]" />
          )}
        </button>
      </nav>

      {/* Mobile "Más" Drawer con módulos agrupados por frecuencia de uso (Hick + Miller) */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end bg-slate-900/50 backdrop-blur-[1px] sirius-backdrop-in">
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setIsMobileDrawerOpen(false)}
            className="flex-1 w-full"
          />
          <div className="sirius-sheet-up rounded-t-3xl bg-white border-t border-slate-200 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 shadow-2xl max-h-[88dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <div className="text-base font-bold text-[#0F2942] truncate">
                  {sesion.usuario.nombre}
                </div>
                <div className="text-xs text-[#475569] truncate">{sesion.usuario.email}</div>
                <div className="mt-1 text-xs font-semibold text-[#0284C7] truncate">
                  {snapshot.empresa.nombre} · {rol === 'admin' ? 'Administrador' : 'Coordinador'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="rounded-xl border border-slate-200 p-2 text-[#475569] min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {empresasDisponibles.length > 1 && (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#475569]">Empresa activa</span>
                <select
                  value={empresaId}
                  onChange={(e) => {
                    handleSeleccionarEmpresa(e.target.value);
                    setIsMobileDrawerOpen(false);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F2942] min-h-[44px]"
                >
                  {empresasDisponibles.map((item) => (
                    <option key={item.empresa.id} value={item.empresa.id}>
                      {item.empresa.nombre}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  abrirModalViatico();
                }}
                className="group sirius-depth-primary flex items-center justify-center gap-2 rounded-xl bg-[#0284C7] px-3 py-3 text-sm font-semibold text-white min-h-[48px] whitespace-nowrap"
              >
                <Camera className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110" />
                <span>Registrar viático</span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    setIsNuevoProyectoModalOpen(true);
                  }}
                  className="group sirius-depth-primary flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-3 py-3 text-sm font-semibold text-white min-h-[48px] whitespace-nowrap"
                >
                  <FolderPlus className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-110" />
                  <span>Nuevo proyecto</span>
                </button>
              )}
            </div>

            {[
              {
                titulo: 'Operación frecuente',
                ids: [
                  'hoy',
                  'comercial',
                  'proyectos',
                  'agenda',
                  'carta_ruta',
                  'viaticos',
                  'map',
                  'presupuestos',
                ],
              },
              {
                titulo: 'Catálogos y control',
                ids: ['rutas', 'catalogos', 'auditoria', 'configuracion'],
              },
            ].map((grupo) => {
              const itemsGrupo = navItems.filter((item) => grupo.ids.includes(item.id));
              if (itemsGrupo.length === 0) return null;
              return (
                <div key={grupo.titulo} className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#475569] px-1">
                    {grupo.titulo}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {itemsGrupo.map((item) => {
                      const Icon = item.icon;
                      const active = adminTab === item.id;
                      const showAlertBadge =
                        item.id === 'auditoria' && alertasNoLeidasCount > 0;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (item.id === 'auditoria') {
                              setAuditoriaInitialMode('bitacora');
                            }
                            setAdminTab(item.id);
                            setIsMobileDrawerOpen(false);
                          }}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-3 text-sm font-semibold min-h-[48px] text-left transition-colors ${
                            active
                              ? 'border-[#0F2942] bg-[#0F2942] text-white'
                              : 'border-slate-200 bg-[#F8FAFC] text-[#0F2942] hover:bg-slate-100'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.shortLabel}</span>
                          </span>
                          {showAlertBadge && (
                            <span
                              className={`font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                                active
                                  ? 'bg-white/20 text-white'
                                  : 'bg-rose-100 text-[#DC2626]'
                              }`}
                            >
                              {alertasNoLeidasCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setIsMobileDrawerOpen(false);
                void pwaUpdate.forceRefreshView();
              }}
              disabled={pwaUpdate.isChecking}
              className="w-full flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 text-sm font-semibold text-[#0F2942] min-h-[46px] disabled:opacity-50"
            >
              <span className="flex items-center gap-2">
                <RefreshCw className={`h-4 w-4 text-[#0284C7] ${pwaUpdate.isChecking ? 'animate-spin' : ''}`} />
                <span>Actualizar vista de la app</span>
              </span>
              <span className="font-mono text-[11px] text-[#475569]">{pwaUpdate.buildId}</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  setIsTutorialOpen(true);
                }}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-[#0F2942] min-h-[46px]"
              >
                <HelpCircle className="h-4 w-4 text-[#0284C7]" />
                <span>Guía visual</span>
              </button>
              <button
                type="button"
                onClick={handleCerrarSesion}
                disabled={isSigningOut}
                className="flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-3 text-sm font-semibold text-[#DC2626] min-h-[46px] disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                <span>{isSigningOut ? 'Saliendo...' : 'Cerrar sesión'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modales Admin / Coordinador */}
      <NuevoProyectoModal
        isOpen={isNuevoProyectoModalOpen}
        onClose={() => setIsNuevoProyectoModalOpen(false)}
        clientes={snapshot.clientes}
        contactos={snapshot.contactos ?? []}
        proyectosExistentes={snapshot.proyectos}
        moneda={snapshot.empresa.moneda}
        onCrearClienteConContactos={async (datos) => {
          const res = await actions.crearClienteConContactos(datos);
          showToast(`Cliente "${res.cliente.nombre}" registrado.`);
          return res;
        }}
        onCrearProyecto={async (datos) => {
          const creado = await actions.crearProyecto(datos);
          showToast(`Proyecto "${datos.nombre}" creado.`);
          return creado;
        }}
        onProyectoCreado={(creado, accion) => {
          if (accion === 'importar_kmz') {
            setPreloadedKmzForModal(null);
            setDefaultProyectoModal(creado.id);
            setIsKmzModalOpen(true);
          } else {
            setInitialProyectoId(creado.id);
            setAdminTab('proyectos');
          }
        }}
      />

      <KmzImportModal
        isOpen={isKmzModalOpen}
        onClose={() => {
          setIsKmzModalOpen(false);
          setPreloadedKmzForModal(null);
        }}
        clientes={snapshot.clientes}
        proyectos={snapshot.proyectos}
        vehiculos={snapshot.vehiculos}
        cuadrillas={snapshot.cuadrillas}
        equipos={snapshot.equipos}
        defaultProyectoId={defaultProyectoModal}
        preloadedKmz={preloadedKmzForModal}
        creadoPorUsuario={sesion.usuario}
        baseLat={snapshot.empresa.baseLat}
        baseLon={snapshot.empresa.baseLon}
        baseDireccion={snapshot.empresa.direccionBase}
        serviciosVigentes={serviciosVigentes}
        factoresTerreno={factoresTerrenoVigentes}
        reglasViaticos={reglasViaticosVigentes}
        moneda={snapshot.empresa.moneda}
        onCrearClienteYProyectoRapido={async (datos) => {
          let cliId = datos.clienteIdExistente;
          if (!cliId) {
            const resCli = await actions.crearClienteConContactos({
              nombre: datos.clienteNombre,
              rnc: datos.clienteRnc,
              contactos: [
                {
                  nombre: datos.clienteContacto,
                  cargo: datos.clienteCargo || 'Contacto principal',
                  telefono: datos.clienteTelefono,
                  correo: datos.clienteCorreo,
                  whatsapp: datos.clienteWhatsapp,
                  esPrincipal: true,
                },
              ],
            });
            cliId = resCli.cliente.id;
          }
          return actions.crearProyecto({
            clienteId: cliId,
            nombre: datos.proyectoNombre,
            codigoContrato: datos.codigoContrato,
            presupuestoViaticosRD: datos.presupuestoViaticosRD,
            valorContratoRD: datos.valorContratoRD,
          });
        }}
        onCreateRutaCompleta={async ({
          proyectoId,
          ruta,
          servicios,
          asignacionOpcional,
          viaticosIniciales,
          openMobileExpenseAfter,
        }) => {
          const nuevaRuta = await actions.crearRuta(ruta);
          for (const srv of servicios) {
            await actions.crearServicio({
              ...srv,
              rutaId: nuevaRuta.id,
            });
          }
          if (viaticosIniciales && viaticosIniciales.length > 0) {
            for (const via of viaticosIniciales) {
              await actions.registrarViatico({
                ...via,
                rutaId: nuevaRuta.id,
              });
            }
          }

          if (asignacionOpcional) {
            const snapActual = await actions.cargarSnapshotParaValidacion();
            const conflictos = detectarConflictosAsignacion({
              candidata: {
                id: `asig-kmz-${Date.now()}`,
                rutaId: nuevaRuta.id,
                ...asignacionOpcional,
              },
              asignacionesExistentes: snapActual.asignaciones,
              rutas: snapActual.rutas,
              cuadrillas: snapActual.cuadrillas,
              personal: snapActual.personal,
              vehiculos: snapActual.vehiculos,
              equipos: snapActual.equipos,
              rentasExistentes: snapActual.rentas,
              misiones: snapActual.misiones,
              umbralCercaniaRentaKm: rendimientoFlotaVigente?.umbralCercaniaRentaKm,
            });

            if (conflictos.length > 0) {
              setPendingKmzAsig({
                rutaId: nuevaRuta.id,
                ...asignacionOpcional,
              });
              setKmzAsigConflictos(conflictos);
            } else {
              await actions.guardarAsignacion({
                rutaId: nuevaRuta.id,
                ...asignacionOpcional,
              });
            }
          }

          setSelectedRutaId(nuevaRuta.id);
          setStandaloneKmz(null);
          setPreloadedKmzForModal(null);

          if (openMobileExpenseAfter) {
            abrirModalViatico({ rutaId: nuevaRuta.id, proyectoId });
            showToast(`Ruta ${nuevaRuta.codigoParcela} creada. Adjunta tu comprobante móvil.`);
          } else {
            setAdminTab('proyectos');
            showToast(`Ruta ${nuevaRuta.codigoParcela} y servicios registrados.`);
          }
        }}
      />

      <MobileExpenseCaptureModal
        isOpen={isExpenseModalOpen}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setEditingViatico(null);
          setExpenseDefaultMisionId(undefined);
          setExpenseDefaultCategory(undefined);
          setExpenseDefaultNotes(undefined);
        }}
        proyectos={snapshot.proyectos}
        rutas={snapshot.rutas}
        misiones={snapshot.misiones}
        vehiculos={snapshot.vehiculos}
        viaticosExistentes={snapshot.viaticos}
        configuracion={configuracion ?? undefined}
        cargoUsuario={personalCargoUsuarioAdmin.cargoCodigo}
        personalIdUsuario={personalCargoUsuarioAdmin.personalId}
        rolActivo={rol}
        defaultProyectoId={expenseDefaultProyectoId}
        defaultRutaId={expenseDefaultRutaId}
        defaultMisionId={expenseDefaultMisionId}
        defaultCategory={expenseDefaultCategory}
        defaultNotes={expenseDefaultNotes}
        editingViatico={editingViatico}
        isOnline={isOnline}
        sessionToken={sesion.token}
        creadoPorUsuario={sesion.usuario}
        baseLat={snapshot.empresa.baseLat}
        baseLon={snapshot.empresa.baseLon}
        moneda={snapshot.empresa.moneda}
        reglasCaptura={reglasCapturaAdmin}
        onAddExpense={async (expense) => {
          await actions.registrarViatico(expense);
          showToast(
            isOnline
              ? `Viático de ${formatRD(expense.montoRD)} registrado.`
              : `Viático guardado en cola offline (${formatRD(expense.montoRD)}).`
          );
        }}
        onEditExpense={async (viaticoId, expense) => {
          await actions.editarViatico(viaticoId, expense);
          showToast('Viático actualizado.');
        }}
      />

      {rol === 'admin' && onboarding && (
        <OnboardingWizardModal
          isOpen={isOnboardingOpen}
          empresaNombre={snapshot.empresa.nombre}
          estado={onboarding}
          isDemo={isDemoActivo}
          datosOnboarding={{
            empresa: snapshot.empresa,
            personal: snapshot.personal,
            vehiculos: snapshot.vehiculos,
            serviciosConfig: configuracion?.servicios ?? [],
            proyectos: snapshot.proyectos,
            esDemo: isDemoActivo,
          }}
          onClose={() => setIsOnboardingOpen(false)}
          onGuardarEstado={async (nuevo) => {
            await actions.guardarOnboarding(nuevo);
          }}
          onNavegarAPaso={(paso) => {
            handleNavegarPasoOnboarding(paso.id).catch(() => {});
          }}
        />
      )}

      <TutorialVisualModal
        isOpen={isTutorialOpen}
        rol={rol}
        tarjetas={tutorialesPerfil}
        onClose={handleCerrarTutorial}
        onCompletar={handleCerrarTutorial}
      />

      <ResourceConflictModal
        conflicts={kmzAsigConflictos}
        onCancel={() => {
          setPendingKmzAsig(null);
          setKmzAsigConflictos([]);
        }}
        onConfirmWithOverride={async (motivo) => {
          if (!pendingKmzAsig) return;
          const overrideConflicto: OverrideConflicto | undefined = motivo
            ? {
                motivo,
                usuarioId: sesion.usuario.id,
                usuarioNombre: sesion.usuario.nombre,
                fecha: obtenerFechaDispositivoIso(),
              }
            : undefined;
          await actions.guardarAsignacion({
            ...pendingKmzAsig,
            overrideConflicto,
          });
          setPendingKmzAsig(null);
          setKmzAsigConflictos([]);
          showToast('Asignación de ruta guardada con excepción auditada.');
        }}
      />

      <AlertaPushCampoOverlay
        eventosActivos={eventosPushActivosOverlay}
        usuarioId={sesion.usuario.id}
        onDismiss={handleDismissPushOverlay}
        onAbrirRuta={(ev) => {
          handleDismissPushOverlay(ev.id);
          if (ev.proyectoId && snapshot.proyectos.some((p) => p.id === ev.proyectoId)) {
            setInitialProyectoId(ev.proyectoId);
          }
          if (snapshot.rutas.some((r) => r.id === ev.rutaId)) {
            setSelectedRutaId(ev.rutaId);
          }
          setAdminTab('proyectos');
        }}
      />

      {contextoAppAsistente && (
        <AsistenteChatWidget
          isOpen={isAsistenteOpen}
          onOpen={() => setIsAsistenteOpen(true)}
          onClose={() => setIsAsistenteOpen(false)}
          empresaId={snapshot.empresa.id}
          usuarioId={sesion.usuario.id}
          sessionToken={sesion.token}
          isOnline={isOnline}
          contextoApp={contextoAppAsistente}
          onEjecutarAccion={handleEjecutarAccionAsistente}
        />
      )}

      {toastVencimientoVisible && !toastMessage && !isAsistenteOpen && (
        <NotificacionesVencimientoToast
          items={toastVencimientoItemsOverride ?? vencimientosFiltrados.urgentesNoVistos}
          onAbrirItem={handleAbrirVencimiento}
          onPosponer1Dia={(clave) => handlePosponerVencimiento(clave, 1)}
          onEntendido={handleMarcarVencimientoVisto}
          onCerrar={() => {
            setToastVencimientoVisible(false);
            setToastVencimientoItemsOverride(null);
          }}
        />
      )}

      {toastMessage && (
        <button
          type="button"
          onClick={() => setToastMessage(null)}
          aria-label="Cerrar notificación"
          className="sirius-toast-pop fixed bottom-36 lg:bottom-[84px] right-4 lg:right-5 z-50 flex items-center gap-2.5 rounded-xl border border-white/15 bg-[#091A2C]/95 backdrop-blur-md px-4 py-3 text-left text-xs font-medium text-white shadow-xl max-w-sm min-h-[44px] hover:bg-[#0F2942]"
        >
          <CheckCircle2 className="sirius-icon-follow h-4 w-4 text-[#86EFAC] shrink-0" />
          <span className="flex-1">{toastMessage}</span>
          <X className="h-3.5 w-3.5 text-white/60 shrink-0" />
        </button>
      )}
    </div>
  );
}

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => {
      setGmpQuotaExceeded(true);
    };
    window.addEventListener(GMP_QUOTA_EVENT, handleQuotaExceeded);
    return () => window.removeEventListener(GMP_QUOTA_EVENT, handleQuotaExceeded);
  }, []);

  const banner = gmpQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <>
        {banner}
        <AppContent />
      </>
    );
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      language="es"
      region="DO"
      libraries={['marker', 'routes', 'places']}
    >
      <GoogleMapsProviderFlagContext.Provider value={true}>
        {banner}
        <AppContent />
      </GoogleMapsProviderFlagContext.Provider>
    </APIProvider>
  );
}


