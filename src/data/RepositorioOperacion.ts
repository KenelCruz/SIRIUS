import type {
  ActividadComercial,
  AlcanceEnlaceCompartido,
  AnalisisSatelitalParcela,
  Asignacion,
  AvisoSobrescrituraLWW,
  BitacoraEntrada,
  CargoConfig,
  CategoriaViatico,
  Cliente,
  ComercialConfigVersion,
  ConfiguracionEmpresa,
  ConfiguracionSateliteVersion,
  Contacto,
  Cuadrilla,
  DecisionExcedenteViatico,
  Empresa,
  EnlaceCompartido,
  EquipoGNSS,
  EstadoAprobacionViatico,
  EstadoEmpresaSnapshot,
  EstadoOnboardingEmpresa,
  EstadoPresupuestoProyecto,
  EstadoServicio,
  EtapaOportunidad,
  FeriadoOperativo,
  FirmaDigitalViatico,
  LineaPresupuestoProyecto,
  Mision,
  Oportunidad,
  Personal,
  PresupuestoProyecto,
  ProyeccionSnapshotPorRol,
  Proyecto,
  ReglaRendimientoFlotaVersion,
  ReglasViaticosVersion,
  Renta,
  RepartoProyecto,
  RolEmpresa,
  Ruta,
  Servicio,
  SesionActiva,
  TarifaServicioVersion,
  TerrenoFactorVersion,
  TipoActividadComercial,
  Usuario,
  Vehiculo,
  Viatico,
} from '../types/domain';
import type {
  ContactoInput,
  CrearClienteConContactosInput,
  CsvContactoPreviewItem,
  ExcelImportPreview,
} from '../domain/crm';
import type { PayloadTransicionServicio } from '../domain/estados';

export interface CuentaDemoInfo {
  email: string;
  passwordDemo: string;
  nombre: string;
  descripcion: string;
}

export interface RepositorioOperacion {
  // F1: Autenticación, multiempresa y caché offline
  esModoDemoActivo(): boolean;
  listarCuentasDemo(): CuentaDemoInfo[];
  iniciarSesion(email: string, password: string): Promise<SesionActiva>;
  obtenerSesionGuardada(): SesionActiva | null;
  cerrarSesion(): Promise<void>;
  listarEmpresasDeUsuario(usuarioId: string): Promise<Array<{ empresa: Empresa; rol: RolEmpresa }>>;
  cambiarEmpresaActiva(empresaId: string): Promise<SesionActiva>;

  // Snapshot operativo proyectado por rol (admin/coordinador vs SnapshotTecnico)
  cargarSnapshotEmpresa(empresaId: string): Promise<EstadoEmpresaSnapshot>;
  cargarSnapshotParaRol(params: {
    empresaId: string;
    rol: RolEmpresa;
    usuarioId: string;
    personalIdMembresia?: string;
  }): Promise<ProyeccionSnapshotPorRol>;

  // F2: Clientes, Contactos, CRM y Proyectos
  crearCliente(
    empresaId: string,
    datos: Omit<Cliente, 'id' | 'empresaId'>
  ): Promise<Cliente>;
  crearClienteConContactos(
    empresaId: string,
    datos: Omit<CrearClienteConContactosInput, 'empresaId'>
  ): Promise<{ cliente: Cliente; contactos: Contacto[]; contactoPrincipal: Contacto }>;
  agregarContactoCliente(params: {
    empresaId: string;
    clienteId: string;
    contacto: ContactoInput;
  }): Promise<Contacto>;
  actualizarContactoCliente(params: {
    empresaId: string;
    contacto: Contacto;
  }): Promise<Contacto>;
  crearOportunidad(params: {
    empresaId: string;
    datos: Omit<Oportunidad, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'>;
  }): Promise<Oportunidad>;
  actualizarOportunidad(params: {
    empresaId: string;
    oportunidad: Oportunidad;
  }): Promise<Oportunidad>;
  transicionarOportunidad(params: {
    empresaId: string;
    oportunidadId: string;
    nuevaEtapa: EtapaOportunidad;
    motivoPerdida?: string;
    motivoExcepcionAdmin?: string;
  }): Promise<{
    oportunidad: Oportunidad;
    proyectoCreado?: Proyecto;
    alertaFormalizacionVencida?: boolean;
  }>;
  saltarVisitaTecnicaOportunidad(params: {
    empresaId: string;
    oportunidadId: string;
    etapaDestino?: 'licitacion_en_curso' | 'cotizacion_enviada';
  }): Promise<Oportunidad>;
  toggleDocumentoLicitacion(params: {
    empresaId: string;
    oportunidadId: string;
    indiceDocumento: number;
  }): Promise<Oportunidad>;
  registrarActividadComercial(params: {
    empresaId: string;
    oportunidadId: string;
    tipo: TipoActividadComercial;
    fecha?: string;
    resultado: string;
  }): Promise<ActividadComercial>;
  cargarDemoComercial(empresaId: string): Promise<{
    clientesAgregados: number;
    contactosAgregados: number;
    oportunidadesAgregadas: number;
    actividadesAgregadas: number;
  }>;
  importarProyectosExcelConfirmado(params: {
    empresaId: string;
    preview: ExcelImportPreview;
    filasOmitidasManualIds?: number[];
  }): Promise<{
    proyectosCreados: Proyecto[];
    clientesCreados: Cliente[];
    erroresOmitidosCount: number;
    omitidasManualCount: number;
  }>;
  importarCsvContactosConfirmado(params: {
    empresaId: string;
    items: CsvContactoPreviewItem[];
  }): Promise<{
    clientesCreados: number;
    contactosCreados: number;
  }>;
  actualizarCliente(empresaId: string, cliente: Cliente): Promise<Cliente>;
  crearProyecto(
    empresaId: string,
    datos: Omit<
      Proyecto,
      'id' | 'empresaId' | 'estado' | 'fechaCreacion' | 'version' | 'updatedAt' | 'syncStatus'
    > & { estado?: EstadoServicio; progresoPct?: number }
  ): Promise<Proyecto>;
  actualizarProyecto(empresaId: string, proyecto: Proyecto): Promise<Proyecto>;
  guardarAnalisisSatelitalProyecto(params: {
    empresaId: string;
    proyectoId: string;
    analisis: AnalisisSatelitalParcela;
  }): Promise<Proyecto>;
  cancelarProyecto(params: {
    empresaId: string;
    proyectoId: string;
    motivo: string;
  }): Promise<Proyecto>;
  crearVersionPresupuestoProyecto(params: {
    empresaId: string;
    proyectoId: string;
    vigenciaDesde: string;
    lineas: LineaPresupuestoProyecto[];
    notas?: string;
    motivoCambio?: string;
    aprobarInmediatamente?: boolean;
  }): Promise<PresupuestoProyecto>;
  editarBorradorPresupuestoProyecto(params: {
    empresaId: string;
    presupuestoId: string;
    vigenciaDesde?: string;
    lineas: LineaPresupuestoProyecto[];
    notas?: string;
    motivoCambio?: string;
  }): Promise<PresupuestoProyecto>;
  transicionarPresupuestoProyecto(params: {
    empresaId: string;
    presupuestoId: string;
    nuevoEstado: EstadoPresupuestoProyecto;
    motivo?: string;
  }): Promise<PresupuestoProyecto>;

  // F3: Rutas desde KMZ/KML/GeoJSON
  crearRuta(
    empresaId: string,
    datos: Omit<Ruta, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'>
  ): Promise<Ruta>;
  actualizarRuta(empresaId: string, ruta: Ruta): Promise<Ruta>;
  cancelarRuta(params: {
    empresaId: string;
    rutaId: string;
    motivo: string;
  }): Promise<Ruta>;

  // F4, F7, F8: Servicios y Bitácora
  crearServicio(
    empresaId: string,
    datos: Omit<Servicio, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'>
  ): Promise<Servicio>;
  actualizarServicio(empresaId: string, servicio: Servicio): Promise<Servicio>;
  transicionarServicio(params: {
    empresaId: string;
    servicioId: string;
    nuevoEstado: EstadoServicio;
    payload?: PayloadTransicionServicio;
  }): Promise<Servicio>;
  cancelarServicio(params: {
    empresaId: string;
    servicioId: string;
    motivo: string;
  }): Promise<Servicio>;
  agregarBitacora(
    empresaId: string,
    datos: Omit<BitacoraEntrada, 'id' | 'empresaId' | 'fechaAST' | 'syncStatus'>
  ): Promise<BitacoraEntrada>;

  // F5, F6: Asignaciones por rango de fechas y conflictos
  guardarAsignacion(
    empresaId: string,
    datos: Omit<Asignacion, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'> & {
      id?: string;
    }
  ): Promise<Asignacion>;
  reducirAsignacion(params: {
    empresaId: string;
    asignacionId: string;
    removerVehiculoIds?: string[];
    removerEquipoIds?: string[];
    removerCuadrilla?: boolean;
    nuevaFechaFin?: string;
    motivo: string;
  }): Promise<Asignacion>;
  eliminarAsignacion(empresaId: string, asignacionId: string): Promise<void>;

  // F9, F10, F11: Viáticos y reparto exacto
  registrarViatico(
    empresaId: string,
    datos: Omit<
      Viatico,
      'id' | 'empresaId' | 'estadoAprobacion' | 'version' | 'updatedAt'
    >
  ): Promise<Viatico>;
  editarViatico(
    empresaId: string,
    viaticoId: string,
    datos: Omit<
      Viatico,
      | 'id'
      | 'empresaId'
      | 'creadoPorUsuarioId'
      | 'creadoPorNombre'
      | 'estadoAprobacion'
      | 'motivoRechazo'
      | 'aprobadoPorUsuarioId'
      | 'aprobadoEn'
      | 'version'
      | 'updatedAt'
    >
  ): Promise<Viatico>;
  actualizarRepartoViatico(
    empresaId: string,
    viaticoId: string,
    repartos: RepartoProyecto[]
  ): Promise<Viatico>;
  decidirViatico(params: {
    empresaId: string;
    viaticoId: string;
    nuevoEstado: EstadoAprobacionViatico;
    motivoRechazo?: string;
    motivoDecision?: string;
    decisionExcedente?: DecisionExcedenteViatico;
    firmaAprobacion?: FirmaDigitalViatico;
  }): Promise<Viatico>;
  eliminarViatico(empresaId: string, viaticoId: string): Promise<void>;

  // B3: Misiones, Carta de Ruta y rentas de vehículos/equipos
  crearMision(
    empresaId: string,
    datos: Omit<Mision, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'>
  ): Promise<Mision>;
  guardarSolicitudCartaRuta(
    empresaId: string,
    datos: {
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
      paradas: NonNullable<Mision['paradas']>;
      margenCombustiblePct: number;
      distanciaTotalKm?: number;
      duracionEstimadaMin?: number;
      geometriaRuta?: [number, number][];
      aprobarInmediatamente?: boolean;
    }
  ): Promise<Mision>;
  aprobarCartaRutaMision(params: {
    empresaId: string;
    misionId: string;
    margenCombustiblePct: number;
    paradas?: NonNullable<Mision['paradas']>;
    distanciaTotalKm?: number;
    duracionEstimadaMin?: number;
    geometriaRuta?: [number, number][];
  }): Promise<Mision>;
  negarCartaRutaMision(params: {
    empresaId: string;
    misionId: string;
    motivoNegacion: string;
  }): Promise<Mision>;
  iniciarCartaRutaMision(params: {
    empresaId: string;
    misionId: string;
    gpsActual?: { lat: number; lon: number };
  }): Promise<Mision>;
  registrarParadaCartaRuta(params: {
    empresaId: string;
    misionId: string;
    paradaId: string;
    notaChofer?: string;
    omitir?: boolean;
    gpsActual?: { lat: number; lon: number };
  }): Promise<Mision>;
  finalizarCartaRutaMision(params: {
    empresaId: string;
    misionId: string;
    notaCierre?: string;
  }): Promise<Mision>;
  agregarComentarioCartaRuta(params: {
    empresaId: string;
    misionId: string;
    mensaje: string;
  }): Promise<Mision>;
  actualizarPosicionCartaRuta(params: {
    empresaId: string;
    misionId: string;
    gpsActual: { lat: number; lon: number };
  }): Promise<Mision>;
  guardarRenta(
    empresaId: string,
    datos: Omit<Renta, 'id' | 'empresaId' | 'version' | 'updatedAt' | 'syncStatus'> & {
      id?: string;
    }
  ): Promise<Renta>;
  devolverRenta(params: {
    empresaId: string;
    rentaId: string;
    fechaDevolucion?: string;
    notas?: string;
  }): Promise<Renta>;

  // Catálogos y Administración de Empresa / Usuarios
  guardarPersonal(empresaId: string, item: Omit<Personal, 'id' | 'empresaId'> & { id?: string }): Promise<Personal>;
  guardarVehiculo(empresaId: string, item: Omit<Vehiculo, 'id' | 'empresaId'> & { id?: string }): Promise<Vehiculo>;
  guardarEquipo(empresaId: string, item: Omit<EquipoGNSS, 'id' | 'empresaId'> & { id?: string }): Promise<EquipoGNSS>;
  guardarCuadrilla(empresaId: string, item: Omit<Cuadrilla, 'id' | 'empresaId'> & { id?: string }): Promise<Cuadrilla>;
  actualizarEmpresa(empresa: Empresa): Promise<Empresa>;
  guardarMembresiaUsuario(params: {
    empresaId: string;
    email: string;
    nombre: string;
    rol: RolEmpresa;
    personalId?: string;
    activo: boolean;
  }): Promise<{ usuario: Usuario; rol: RolEmpresa }>;
  actualizarAccesoMembresia(params: {
    empresaId: string;
    usuarioId: string;
    rol: RolEmpresa;
    activo: boolean;
  }): Promise<void>;
  establecerDelegadoViaticos(params: {
    empresaId: string;
    delegadoUsuarioId?: string | null;
  }): Promise<void>;

  // Enlaces públicos para vista de cliente (sin login)
  crearEnlaceCompartido(params: {
    empresaId: string;
    proyectoId: string;
    alcance: AlcanceEnlaceCompartido;
    expiraEn?: string;
  }): Promise<EnlaceCompartido>;
  revocarEnlaceCompartido(params: {
    empresaId: string;
    enlaceId: string;
  }): Promise<EnlaceCompartido>;

  // A1: Configuración versionada con vigencias
  guardarCargoConfig(
    empresaId: string,
    cargo: Pick<CargoConfig, 'codigo' | 'etiqueta' | 'activo'>
  ): Promise<ConfiguracionEmpresa>;
  eliminarCargoConfig(empresaId: string, codigo: string): Promise<ConfiguracionEmpresa>;
  crearTipoCombustible(params: {
    empresaId: string;
    nombre: string;
    precioGalonRD: number;
    vigenciaDesde: string;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaCombustible(params: {
    empresaId: string;
    combustibleId: string;
    precioGalonRD: number;
    vigenciaDesde: string;
    activo?: boolean;
  }): Promise<ConfiguracionEmpresa>;
  crearServicioCatalogo(params: {
    empresaId: string;
    codigo: string;
    nombre: string;
    subtitulo: string;
    tarifaInicial: Omit<TarifaServicioVersion, 'version'>;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaServicio(params: {
    empresaId: string;
    servicioCodigo: string;
    nombre?: string;
    subtitulo?: string;
    activo?: boolean;
    tarifa: Omit<TarifaServicioVersion, 'version'>;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaFactoresTerreno(params: {
    empresaId: string;
    factores: Omit<TerrenoFactorVersion, 'version'>;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaReglasViaticos(params: {
    empresaId: string;
    reglas: Omit<ReglasViaticosVersion, 'version'>;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaTopeViatico(params: {
    empresaId: string;
    cargoCodigo: string;
    categoria: CategoriaViatico;
    vigenciaDesde: string;
    montoMaximoPorMisionRD: number;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaRendimientoFlota(params: {
    empresaId: string;
    regla: Omit<ReglaRendimientoFlotaVersion, 'version'>;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaSatelite(params: {
    empresaId: string;
    satelite: Omit<ConfiguracionSateliteVersion, 'version'>;
    permitirMismaFecha?: boolean;
  }): Promise<ConfiguracionEmpresa>;
  agregarVigenciaComercial(params: {
    empresaId: string;
    comercial: Omit<ComercialConfigVersion, 'version'>;
    permitirMismaFecha?: boolean;
  }): Promise<ConfiguracionEmpresa>;
  guardarFeriadosOperativos(params: {
    empresaId: string;
    feriados: FeriadoOperativo[];
    detalle?: string;
  }): Promise<ConfiguracionEmpresa>;

  // A2: Onboarding opcional por empresa
  guardarOnboarding(
    empresaId: string,
    onboarding: EstadoOnboardingEmpresa
  ): Promise<EstadoOnboardingEmpresa>;

  // A3: Estado de tutorial visual por usuario/perfil
  obtenerTutorialesVistos(usuarioId: string): Partial<Record<RolEmpresa, boolean>>;
  marcarTutorialVisto(usuarioId: string, rol: RolEmpresa): Partial<Record<RolEmpresa, boolean>>;

  // F15: Sincronización LWW y OCR pendiente
  sincronizarConServidor(empresaId: string): Promise<{
    snapshot: EstadoEmpresaSnapshot;
    ocrProcesados: number;
    sobrescritosLocales: AvisoSobrescrituraLWW[];
  }>;
}

