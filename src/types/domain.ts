import type { AreaUnit, GeoPoint, KmzFeature } from './geodesy';
export type { AreaUnit, GeoPoint, KmzFeature };

export type EstadoServicio =
  | 'cotizado'
  | 'aprobado'
  | 'programado'
  | 'en_campo'
  | 'procesando'
  | 'entregado'
  | 'cobrado'
  | 'cancelado';

export type RolEmpresa = 'admin' | 'coordinador' | 'tecnico';

export type CargoBasePersonal =
  | 'tecnico'
  | 'ingeniero'
  | 'jefe_brigada'
  | 'chofer'
  | 'administrativo';

export type CargoPersonal = CargoBasePersonal | (string & {});

export type ConceptoDistanciaGps = 'ida_vuelta' | 'solo_ida';

export type SeccionConfiguracion =
  | 'empresa'
  | 'usuarios'
  | 'cargos'
  | 'flota'
  | 'servicios'
  | 'calendario'
  | 'viaticos_reglas'
  | 'viaticos_categorias'
  | 'satelite'
  | 'comercial'
  | 'ensayos'
  | 'ayuda';

export interface CargoConfig {
  codigo: string;
  etiqueta: string;
  esBase: boolean;
  activo: boolean;
}

export interface TarifaCombustibleVersion {
  version: number;
  vigenciaDesde: string;
  precioGalonRD: number;
}

export interface TipoCombustibleConfig {
  id: string;
  nombre: string;
  activo: boolean;
  versiones: TarifaCombustibleVersion[];
}

export interface TarifaServicioVersion {
  version: number;
  vigenciaDesde: string;
  precioBaseRD: number;
  recargoCorredorPorKmRD: number;
  recargoAreaPorHaExtraRD: number;
  umbralAreaBaseM2: number;
}

export interface ServicioCatalogoConfig {
  codigo: string;
  nombre: string;
  subtitulo: string;
  activo: boolean;
  versiones: TarifaServicioVersion[];
}

export interface TerrenoFactorVersion {
  version: number;
  vigenciaDesde: string;
  Llano: number;
  Ondulado: number;
  Montañoso: number;
}

export interface ReglaGpsRutaConfig {
  tarifaPorKmRD: number;
  minimoKm: number;
  conceptoDistancia: ConceptoDistanciaGps;
}

export interface PeajesCorredorConfig {
  urbanoExpresoRD: number;
  nacionalBaseRD: number;
  norteExpresoRD: number;
  suroesteExpresoRD: number;
  otroExpresoRD: number;
  esteEstacionesCerca: number;
  esteEstacionesLejos: number;
  estePorEstacionRD: number;
}

export interface PresetViaticoConfig {
  id: string;
  etiqueta: string;
  categoria: CategoriaViatico;
  comercio: string;
  montoRD: number;
  notas: string;
}

export interface ReglasViaticosVersion {
  version: number;
  vigenciaDesde: string;
  gpsRuta: ReglaGpsRutaConfig;
  dietaUrbanaRD: number;
  dietaCampoRD: number;
  umbralDistanciaUrbanaKm: number;
  hospedajePorNocheRD: number;
  umbralHospedajeKm: number;
  kmzPeajeUmbralKm: number;
  kmzPeajePorTramo50KmRD: number;
  kmzPersonasDietaDefault: number;
  peajesCorredor: PeajesCorredorConfig;
  presetsRapidos: PresetViaticoConfig[];
}

export interface TopeViaticoCargoVersion {
  version: number;
  vigenciaDesde: string;
  montoMaximoPorMisionRD: number;
  esEjemploPendienteConfirmar?: boolean;
}

export interface TopeViaticoCargoConfig {
  cargoCodigo: CargoPersonal;
  categoria: CategoriaViatico;
  versiones: TopeViaticoCargoVersion[];
}

export type FuenteKmRendimiento = 'ruta_asignada' | 'bitacora' | 'manual';

export interface ReglaRendimientoFlotaVersion {
  version: number;
  vigenciaDesde: string;
  fuenteKm: FuenteKmRendimiento;
  umbralAlertaPct: number;
  umbralCercaniaRentaKm: number;
  esEjemploPendienteConfirmar?: boolean;
}

export type TipoCuentaSatelite = 'prueba' | 'comercial';

export interface ConfiguracionSateliteVersion {
  version: number;
  vigenciaDesde: string;
  habilitado: boolean;
  tipoCuenta: TipoCuentaSatelite;
  limiteDiarioConsultas: number;
}

export type ClasificacionNdvi = 'suelo_desnudo' | 'vegetacion_escasa' | 'vegetacion_densa';

export interface InterpretacionNdvi {
  clasificacion: ClasificacionNdvi;
  etiqueta: string;
  descripcion: string;
}

export interface AnalisisSatelitalParcela {
  parcelaId: string;
  parcelaCodigo?: string;
  parcelaNombre?: string;
  fechaCalculoIso: string;
  fechaInicio: string;
  fechaFin: string;
  ndviPromedio: number;
  ndviMinimo: number;
  ndviMaximo: number;
  fechaImagen: string;
  porcentajeNubes: number;
  clasificacion: ClasificacionNdvi;
  etiquetaClasificacion: string;
  configVersion: number;
  miniaturaDataUrl?: string;
}

export type TipoFeriadoOperativo = 'inamovible' | 'trasladado' | 'variable';

export interface FeriadoOperativo {
  fechaIso: string;
  nombre: string;
  tipo: TipoFeriadoOperativo;
  activo: boolean;
}

export type TipoOportunidad = 'publica' | 'privada';

export interface DocumentosPorTipoLicitacionConfig {
  publica: string[];
  privada: string[];
}

export interface ComercialConfigVersion {
  version: number;
  vigenciaDesde: string;
  plazoFormalizarCotizacionPorTipo: Record<TipoOportunidad, number>;
  documentosPorTipoLicitacion: DocumentosPorTipoLicitacionConfig;
  diasEstancamiento: number;
  diasAntelacionRecordatorio: number;
  umbralCriticoDiasLicitacion: number;
  recordatoriosCorreoHabilitados: boolean;
  prefijoContrato: string;
  porcentajeViaticosContrato: number;
  minimoViaticosContratoRD: number;
  esEjemploPendienteConfirmar?: boolean;
}

export interface ConfiguracionEmpresa {
  empresaId: string;
  cargos: CargoConfig[];
  combustibles: TipoCombustibleConfig[];
  servicios: ServicioCatalogoConfig[];
  factoresTerreno: TerrenoFactorVersion[];
  reglasViaticos: ReglasViaticosVersion[];
  topesViatico: TopeViaticoCargoConfig[];
  rendimientoFlota: ReglaRendimientoFlotaVersion[];
  satelite?: ConfiguracionSateliteVersion[];
  comercial?: ComercialConfigVersion[];
  feriados?: FeriadoOperativo[];
  categoriasViatico: CategoriaViatico[];
  versionGlobal: number;
}

export type OnboardingPasoId =
  | 'empresa'
  | 'personal_cargos'
  | 'flota'
  | 'servicios'
  | 'cliente_proyecto'
  | 'kmz_demo';

export type OnboardingEstadoPaso = 'pendiente' | 'completo' | 'saltado';

export type EstadoEfectivoPasoOnboarding =
  | 'pendiente'
  | 'completo'
  | 'completo_manual'
  | 'saltado';

export interface EstadoOnboardingEmpresa {
  empresaId: string;
  pasoActual: OnboardingPasoId;
  pasos: Record<OnboardingPasoId, OnboardingEstadoPaso>;
  completadoEn?: string;
  tarjetaOcultada: boolean;
  updatedAt: string;
}

export interface TutorialTarjeta {
  id: string;
  titulo: string;
  fraseCorta: string;
  pantallaClave:
    | 'admin_hoy'
    | 'admin_config'
    | 'admin_kmz'
    | 'admin_viaticos'
    | 'coord_proyectos'
    | 'coord_agenda'
    | 'coord_rutas'
    | 'coord_viaticos'
    | 'tec_hoy'
    | 'tec_detalle'
    | 'tec_bitacora'
    | 'tec_viaticos';
  destacados: string[];
}

export type EstadoRecurso = 'disponible' | 'en_mantenimiento' | 'fuera_servicio';

export type CategoriaViatico =
  | 'Combustible'
  | 'Dieta'
  | 'Hospedaje'
  | 'Peaje'
  | 'Materiales'
  | 'Otro';

export type MetodoViatico = 'OCR Móvil' | 'GPS Ruta' | 'Dieta Automática' | 'Manual';

export type EstadoAprobacionViatico = 'pendiente' | 'aprobado' | 'rechazado';

export type EstadoSync = 'synced' | 'pending' | 'needs_ocr' | 'conflict';

export interface Empresa {
  id: string;
  nombre: string;
  rnc: string;
  telefono?: string;
  direccionBase: string;
  baseLat: number;
  baseLon: number;
  zonaHoraria: string;
  moneda: string;
  planMensualRD: number;
  estadoSuscripcion: 'activa' | 'prueba' | 'suspendida';
  fechaAlta: string;
}

export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  activo: boolean;
}

export interface MembresiaEmpresa {
  id: string;
  usuarioId: string;
  empresaId: string;
  rol: RolEmpresa;
  personalId?: string;
  aprobadorDelegadoId?: string;
  activo: boolean;
}

export interface SesionActiva {
  usuario: Usuario;
  membresias: MembresiaEmpresa[];
  empresaActivaId: string;
  rolActivo: RolEmpresa;
  token: string;
  guardadaEn: string;
}

export interface Personal {
  id: string;
  empresaId: string;
  usuarioId?: string;
  nombre: string;
  cargo: CargoPersonal;
  telefono?: string;
  activo: boolean;
}

export interface Vehiculo {
  id: string;
  empresaId: string;
  etiqueta: string;
  placa: string;
  tipoCombustibleId?: string;
  tipoCombustible: string;
  precioGalonRD: number;
  kmPorGal: number;
  mantenimientoPorKmRD: number;
  estado: EstadoRecurso;
}

export interface EquipoGNSS {
  id: string;
  empresaId: string;
  nombre: string;
  serial: string;
  estado: EstadoRecurso;
}

export interface Cuadrilla {
  id: string;
  empresaId: string;
  nombre: string;
  jefeId: string;
  miembroIds: string[];
  activa: boolean;
  tipo?: 'fija' | 'temporal';
  rutaId?: string;
  fechaInicio?: string;
  fechaFin?: string;
}

export type PreferenciaContacto = 'telefono' | 'correo' | 'whatsapp';

export interface Contacto {
  id: string;
  clienteId: string;
  nombre: string;
  cargo: string;
  telefono?: string;
  correo?: string;
  whatsapp?: string;
  preferenciaContacto: PreferenciaContacto;
  esPrincipal: boolean;
  contactoPendiente?: boolean;
  version: number;
  updatedAt: string;
}

export type EtapaOportunidad =
  | 'prospecto'
  | 'contacto_inicial'
  | 'visita_tecnica'
  | 'licitacion_en_curso'
  | 'adjudicada'
  | 'cotizacion_enviada'
  | 'negociacion'
  | 'ganada'
  | 'perdida'
  | 'desierta';

export interface DocumentoRequeridoLicitacion {
  nombre: string;
  entregado: boolean;
}

export interface DatosLicitacion {
  entidadConvocante: string;
  numeroProceso: string;
  fechaLimiteOfertas: string;
  fechaAdjudicacion?: string;
  documentosRequeridos: DocumentoRequeridoLicitacion[];
}

export interface ContratoFirmadoOportunidad {
  fechaFirma: string;
  documentoAdjunto: string;
  plazoFormalizarCotizacionDias: number;
}

export interface Oportunidad {
  id: string;
  empresaId: string;
  clienteId: string;
  contactoId: string;
  tipo: TipoOportunidad;
  etapa: EtapaOportunidad;
  titulo?: string;
  servicioCodigo?: string;
  valorEstimadoRD: number;
  responsableUsuarioId: string;
  proximaAccion: string;
  fechaProximaAccion: string;
  motivoPerdida?: string;
  proyectoId?: string;
  esProcesoFormalPrivada?: boolean;
  datosLicitacion?: DatosLicitacion;
  contratoFirmado?: ContratoFirmadoOportunidad;
  cotizacionAprobada?: boolean;
  cotizacionFormalizadaEn?: string;
  excepcionSinCotizacionMotivo?: string;
  visitaTecnicaSaltada?: boolean;
  notas?: string;
  version: number;
  updatedAt: string;
  syncStatus?: EstadoSync;
}

export type TipoActividadComercial = 'llamada' | 'visita' | 'correo' | 'mensaje' | 'reunion';

export interface ActividadComercial {
  id: string;
  empresaId: string;
  oportunidadId: string;
  tipo: TipoActividadComercial;
  fecha: string;
  resultado: string;
  autorUsuarioId: string;
  autorNombre?: string;
}

export interface Cliente {
  id: string;
  empresaId: string;
  nombre: string;
  rnc: string;
  /** Respaldo de solo lectura para migración histórica (ningún componente nuevo lo escribe). */
  contacto: string;
  telefono?: string;
  email?: string;
}

export interface Proyecto {
  id: string;
  empresaId: string;
  clienteId: string;
  nombre: string;
  codigoContrato: string;
  presupuestoViaticosRD: number;
  valorContratoRD: number;
  estado: EstadoServicio;
  progresoPct?: number;
  fechaCreacion: string;
  condicionesPago?: string;
  notas?: string;
  analisisSatelital?: AnalisisSatelitalParcela;
  historialSatelital?: AnalisisSatelitalParcela[];
  aprobacionClienteCotizacion?: RespuestaClientePortal;
  conformidadClienteEntrega?: RespuestaClientePortal;
  motivoCancelacion?: string;
  canceladoPorUsuarioId?: string;
  canceladoPorNombre?: string;
  canceladoEn?: string;
  version: number;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export type CategoriaPresupuesto =
  | 'viaticos'
  | 'rentas'
  | 'personal'
  | 'vehiculos'
  | 'equipos_gnss'
  | 'otros';

export type EstadoPresupuestoProyecto = 'borrador' | 'aprobado' | 'cerrado';

export interface LineaPresupuestoProyecto {
  categoria: CategoriaPresupuesto;
  montoPlanificadoRD: number;
  notas?: string;
}

export interface PresupuestoProyecto {
  id: string;
  empresaId: string;
  proyectoId: string;
  version: number;
  vigenciaDesde: string;
  estado: EstadoPresupuestoProyecto;
  lineas: LineaPresupuestoProyecto[];
  totalPlanificadoRD: number;
  notas?: string;
  creadoPorUsuarioId: string;
  creadoPorNombre: string;
  aprobadoPorUsuarioId?: string;
  aprobadoEn?: string;
  cerradoPorUsuarioId?: string;
  cerradoEn?: string;
  motivoCambio?: string;
  esMigracionInicial?: boolean;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export interface RouteSummary {
  routeName: string;
  distanceOneWayKm: number;
  durationMin: number;
  tollsRD: number;
  fuelRD: number;
  vehicleLabel: string;
  configVersion?: number;
  precioGalonUsadoRD?: number;
  mantenimientoPorKmUsadoRD?: number;
}

export interface Ruta {
  id: string;
  empresaId: string;
  proyectoId: string;
  nombre: string;
  codigoParcela: string;
  ubicacion: string;
  provincia: string;
  fechaPrevista: string;
  kmzFileName: string;
  features: KmzFeature[];
  centroid: GeoPoint;
  totalAreaM2: number;
  totalPerimeterM: number;
  routeSummary?: RouteSummary;
  estado?: 'activa' | 'cancelada';
  motivoCancelacion?: string;
  canceladoPorUsuarioId?: string;
  canceladoPorNombre?: string;
  canceladoEn?: string;
  version: number;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export interface Servicio {
  id: string;
  empresaId: string;
  rutaId: string;
  tipoServicioId: string;
  nombre: string;
  cotizacionRD: number;
  configVersion?: number;
  tarifaBaseUsadaRD?: number;
  recargosUsadosRD?: number;
  estado: EstadoServicio;
  fechaRealInicio?: string;
  fechaRealFin?: string;
  checkInCampo?: RegistroCheckInCampo;
  checkOutCampo?: RegistroCheckInCampo;
  montoCobradoRD?: number;
  fechaPago?: string;
  notas?: string;
  motivoCancelacion?: string;
  canceladoPorUsuarioId?: string;
  canceladoPorNombre?: string;
  canceladoEn?: string;
  version: number;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export type EstadoSubidaFoto = 'pendiente' | 'subiendo' | 'subida' | 'error';

export type FuenteGpsFoto =
  | 'gps_dispositivo'
  | 'gps_vivo'
  | 'centroide_predio'
  | 'sin_gps';

export interface GpsFotoMeta {
  lat: number;
  lon: number;
  easting?: number;
  northing?: number;
  zone?: string;
  precisionM?: number;
  fuente: FuenteGpsFoto;
}

export interface FotoCampoMetadata {
  id: string;
  empresaId: string;
  bitacoraId?: string;
  servicioId: string;
  rutaId: string;
  proyectoId: string;
  proyectoNombre: string;
  codigoContrato: string;
  predioNombre: string;
  codigoParcela: string;
  usuarioId: string;
  usuarioNombre: string;
  capturadaEnIso: string;
  fechaAST: string;
  gps: GpsFotoMeta;
  anchoPx: number;
  altoPx: number;
  tamanoOriginalBytes: number;
  tamanoComprimidoBytes: number;
  mimeType: string;
}

export interface FotoCampoColaRegistro {
  id: string;
  empresaId: string;
  meta: FotoCampoMetadata;
  dataUrl: string;
  previewDataUrl: string;
  bytesAlmacenados: number;
  estadoSubida: EstadoSubidaFoto;
  intentos: number;
  proximoReintentoEnIso?: string;
  ultimoError?: string;
  urlRemota?: string;
  subidaEnIso?: string;
  creadoEnIso: string;
  actualizadoEnIso: string;
}

export interface ResumenAlmacenamientoFotos {
  totalFotos: number;
  pendientes: number;
  subiendo: number;
  subidas: number;
  conError: number;
  bytesUsados: number;
  limiteBytes: number;
  porcentajeUso: number;
  enAdvertencia: boolean;
  superaLimite: boolean;
}

export type EstadoGeocerca = 'en_parcela' | 'cerca_parcela' | 'fuera_rango';

export interface RegistroCheckInCampo {
  lat: number;
  lon: number;
  easting: number;
  northing: number;
  zone: string;
  precisionM?: number;
  distanciaBordeM: number;
  dentroPoligono: boolean;
  estadoGeocerca: EstadoGeocerca;
  capturadoEnIso: string;
  capturadoEnAST: string;
}

export interface BitacoraEntrada {
  id: string;
  empresaId: string;
  servicioId: string;
  rutaId: string;
  autorUsuarioId: string;
  autorNombre: string;
  fechaAST: string;
  nota: string;
  kmRecorridos?: number;
  gpsUbicacion?: RegistroCheckInCampo;
  fotos: string[];
  fotosMeta?: FotoCampoMetadata[];
  syncStatus: EstadoSync;
}

export interface OverrideConflicto {
  motivo: string;
  usuarioId: string;
  usuarioNombre: string;
  fecha: string;
}

export interface Asignacion {
  id: string;
  empresaId: string;
  rutaId: string;
  fechaInicio: string;
  fechaFin: string;
  cuadrillaId: string;
  vehiculoIds: string[];
  equipoIds: string[];
  estado?: 'activa' | 'cancelada';
  motivoCancelacion?: string;
  canceladoPorUsuarioId?: string;
  canceladoPorNombre?: string;
  canceladoEn?: string;
  overrideConflicto?: OverrideConflicto;
  version: number;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export interface RepartoProyecto {
  proyectoId: string | 'sin_asignar';
  montoRD: number;
}

export type EstadoAprobacionMision = 'pendiente_aprobacion' | 'aprobada' | 'negada';

export type EstadoEjecucionCartaRuta = 'por_iniciar' | 'en_curso' | 'finalizada';

export type TipoParadaCartaRuta =
  | 'origen'
  | 'combustible'
  | 'recogida_equipo'
  | 'peaje'
  | 'parcela'
  | 'entrega'
  | 'descanso'
  | 'otro';

export type EstadoParadaCartaRuta = 'pendiente' | 'en_progreso' | 'completada' | 'omitida';

export interface OrigenCartaRuta {
  nombre: string;
  direccion: string;
  lat: number;
  lon: number;
}

export interface ParadaCartaRuta {
  id: string;
  orden: number;
  tipo: TipoParadaCartaRuta;
  nombre: string;
  direccion: string;
  lat: number;
  lon: number;
  motivo: string;
  rutaId?: string;
  combustibleEstimadoGal?: number;
  estado: EstadoParadaCartaRuta;
  llegadaIso?: string;
  llegadaAST?: string;
  gpsLlegada?: {
    lat: number;
    lon: number;
    easting: number;
    northing: number;
  };
  notaChofer?: string;
}

export interface ActividadCartaRuta {
  id: string;
  fechaIso: string;
  fechaAST: string;
  autorUsuarioId?: string;
  autorNombre: string;
  mensaje: string;
  tipo: 'sistema' | 'parada' | 'combustible' | 'comentario';
  paradaId?: string;
}

export interface Mision {
  id: string;
  empresaId: string;
  codigoCarta?: string;
  nombre: string;
  zona: string;
  provincia: string;
  fechaInicio: string;
  fechaFin: string;
  rutaIds: string[];
  notas?: string;
  // Flujo Carta de Ruta: solicitud -> aprobación/negación -> ejecución móvil chofer
  estadoAprobacion?: EstadoAprobacionMision;
  solicitadoPorUsuarioId?: string;
  solicitadoPorNombre?: string;
  motivoNegacion?: string;
  aprobadaPorUsuarioId?: string;
  aprobadaPorNombre?: string;
  aprobadaEnIso?: string;
  estadoRuta?: EstadoEjecucionCartaRuta;
  iniciadaEnIso?: string;
  iniciadaEnAST?: string;
  finalizadaEnIso?: string;
  finalizadaEnAST?: string;
  choferPersonalId?: string;
  choferUsuarioId?: string;
  choferNombre?: string;
  choferTelefono?: string;
  vehiculoId?: string;
  vehiculoEtiqueta?: string;
  vehiculoPlaca?: string;
  origen?: OrigenCartaRuta;
  paradas?: ParadaCartaRuta[];
  distanciaTotalKm?: number;
  duracionEstimadaMin?: number;
  combustibleBaseGal?: number;
  combustibleBaseRD?: number;
  margenCombustiblePct?: number;
  combustibleMargenGal?: number;
  combustibleMargenRD?: number;
  combustibleTotalAutorizadoGal?: number;
  combustibleTotalAutorizadoRD?: number;
  geometriaRuta?: [number, number][];
  posicionActual?: {
    lat: number;
    lon: number;
    actualizadaEnIso: string;
  };
  actividadesRuta?: ActividadCartaRuta[];
  version: number;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export type MisionTecnico = Pick<
  Mision,
  | 'id'
  | 'empresaId'
  | 'codigoCarta'
  | 'nombre'
  | 'zona'
  | 'provincia'
  | 'fechaInicio'
  | 'fechaFin'
  | 'rutaIds'
  | 'notas'
  | 'estadoAprobacion'
  | 'motivoNegacion'
  | 'aprobadaPorNombre'
  | 'aprobadaEnIso'
  | 'estadoRuta'
  | 'iniciadaEnIso'
  | 'iniciadaEnAST'
  | 'finalizadaEnIso'
  | 'finalizadaEnAST'
  | 'choferPersonalId'
  | 'choferUsuarioId'
  | 'choferNombre'
  | 'choferTelefono'
  | 'vehiculoId'
  | 'vehiculoEtiqueta'
  | 'vehiculoPlaca'
  | 'origen'
  | 'paradas'
  | 'distanciaTotalKm'
  | 'duracionEstimadaMin'
  | 'combustibleBaseGal'
  | 'margenCombustiblePct'
  | 'combustibleMargenGal'
  | 'combustibleTotalAutorizadoGal'
  | 'geometriaRuta'
  | 'posicionActual'
  | 'actividadesRuta'
>;

export type RentaRecursoTipo = 'vehiculo' | 'equipo';
export type ModalidadTarifaRenta = 'por_dia' | 'por_km';
export type EstadoRenta = 'reservada' | 'activa' | 'finalizada' | 'cancelada';

export interface Renta {
  id: string;
  empresaId: string;
  recursoTipo: RentaRecursoTipo;
  recursoId: string;
  recursoEtiqueta?: string;
  proveedor: string;
  misionId?: string;
  rutaId?: string;
  fechaInicio: string;
  fechaFin: string;
  modalidadTarifa: ModalidadTarifaRenta;
  tarifaRD: number;
  cantidadEstimada: number;
  incluyeItbis: boolean;
  itbisRD: number;
  costoTotalRD: number;
  comprobanteBase64?: string;
  estado: EstadoRenta;
  fechaDevolucion?: string;
  notas?: string;
  repartos: RepartoProyecto[];
  overrideConflicto?: OverrideConflicto;
  configVersion?: number;
  umbralDistanciaKmUsado?: number;
  version: number;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export type DecisionExcedenteViatico = 'aprobado_empresa' | 'cargo_colaborador';

export type RolFirmanteViatico = 'supervisor' | 'tecnico';

export interface FirmaDigitalViatico {
  imagenDataUrl: string;
  firmanteNombre: string;
  firmanteUsuarioId?: string;
  rolFirmante: RolFirmanteViatico;
  cargoEtiqueta?: string;
  firmadoEnAST: string;
  firmadoEnIso: string;
}

export interface Viatico {
  id: string;
  empresaId: string;
  creadoPorUsuarioId: string;
  creadoPorNombre: string;
  personalId?: string;
  cargoUsado?: CargoPersonal;
  misionId?: string;
  rutaId?: string;
  vehiculoId?: string;
  galonesCargados?: number;
  fechaIso: string;
  timestampAST: string;
  categoria: CategoriaViatico;
  comercio: string;
  montoRD: number;
  itbisRD: number;
  ncf?: string;
  metodo: MetodoViatico;
  gpsCoords?: {
    lat: number;
    lon: number;
    easting: number;
    northing: number;
  };
  distanceKm?: number;
  receiptThumbnail?: string;
  pendingReceiptBase64?: string;
  pendingReceiptMime?: string;
  estadoAprobacion: EstadoAprobacionViatico;
  motivoRechazo?: string;
  motivoDecision?: string;
  aprobadoPorUsuarioId?: string;
  aprobadoEn?: string;
  firmaAprobacion?: FirmaDigitalViatico;
  topeAplicadoRD?: number;
  excedenteRD?: number;
  motivoExcedente?: string;
  decisionExcedente?: DecisionExcedenteViatico;
  montoAprobadoEmpresaRD?: number;
  montoCargoColaboradorRD?: number;
  repartos: RepartoProyecto[];
  configVersion?: number;
  tarifaUsadaRD?: number;
  conceptoDistanciaUsado?: ConceptoDistanciaGps;
  revisarPorCancelacion?: boolean;
  notas?: string;
  version: number;
  updatedAt: string;
  syncStatus: EstadoSync;
}

export type TipoConflicto =
  | 'personal'
  | 'cuadrilla'
  | 'cuadrilla_inactiva'
  | 'vehiculo'
  | 'vehiculo_mantenimiento'
  | 'equipo'
  | 'equipo_mantenimiento'
  | 'renta_solapada'
  | 'renta_cercana'
  | 'renta_lejana'
  | 'spatial';

export type SeveridadConflicto = 'advertencia' | 'bloqueante';

export interface ConflictDetail {
  type: TipoConflicto;
  severidad: SeveridadConflicto;
  permiteOverride: boolean;
  message: string;
  conflictingEntityId?: string;
  conflictingRutaCode: string;
  conflictingRutaTitle: string;
  overlapDates?: string[];
  overlapPct?: number;
  distanceKm?: number;
}

export type AlcanceEnlaceCompartido = 'cotizacion' | 'avance';

export type TipoRespuestaClientePortal =
  | 'aprobacion_cotizacion'
  | 'acta_entrega'
  | 'observacion';

export type DecisionClientePortal = 'aprobado' | 'observaciones';

export interface RespuestaClientePortal {
  tipo: TipoRespuestaClientePortal;
  decision: DecisionClientePortal;
  nombreFirmante: string;
  cargoORelacion?: string;
  comentario?: string;
  firmaDataUrl?: string;
  fechaIso: string;
  fechaAST: string;
}

export interface EnlaceCompartido {
  id: string;
  empresaId: string;
  token: string;
  proyectoId: string;
  alcance: AlcanceEnlaceCompartido;
  creadoPorUsuarioId: string;
  creadoPorNombre?: string;
  creadoEn: string;
  expiraEn?: string;
  revocado: boolean;
  revocadoEn?: string;
  revocadoPorUsuarioId?: string;
  vistas: number;
  respuestaCliente?: RespuestaClientePortal;
}

export interface HistorialEvento {
  id: string;
  empresaId: string;
  entidadTipo:
    | 'proyecto'
    | 'presupuesto'
    | 'ruta'
    | 'servicio'
    | 'asignacion'
    | 'viatico'
    | 'mision'
    | 'renta'
    | 'empresa'
    | 'catalogo'
    | 'enlace'
    | 'foto_campo'
    | 'oportunidad'
    | 'contacto'
    | 'cliente';
  entidadId: string;
  accion: string;
  detalle: string;
  valorAnterior?: string;
  valorNuevo?: string;
  usuarioId: string;
  usuarioNombre: string;
  fechaAST: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface EstadoEmpresaSnapshot {
  empresa: Empresa;
  membresias: MembresiaEmpresa[];
  usuarios: Usuario[];
  personal: Personal[];
  vehiculos: Vehiculo[];
  equipos: EquipoGNSS[];
  cuadrillas: Cuadrilla[];
  clientes: Cliente[];
  contactos?: Contacto[];
  oportunidades?: Oportunidad[];
  actividadesComerciales?: ActividadComercial[];
  proyectos: Proyecto[];
  presupuestos?: PresupuestoProyecto[];
  rutas: Ruta[];
  servicios: Servicio[];
  bitacoras: BitacoraEntrada[];
  asignaciones: Asignacion[];
  viaticos: Viatico[];
  misiones: Mision[];
  rentas: Renta[];
  enlacesCompartidos?: EnlaceCompartido[];
  historial: HistorialEvento[];
  configuracion?: ConfiguracionEmpresa;
  onboarding?: EstadoOnboardingEmpresa;
  lastSyncedAt?: string;
}

// Tipos proyectados estrictamente para el rol Técnico (el compilador impide exponer presupuestos, contratos, tarifas o personal ajeno)
export type EmpresaTecnico = Pick<
  Empresa,
  'id' | 'nombre' | 'rnc' | 'telefono' | 'direccionBase' | 'baseLat' | 'baseLon' | 'zonaHoraria' | 'moneda'
>;

export type ProyectoTecnico = Omit<Proyecto, 'presupuestoViaticosRD' | 'valorContratoRD'>;

export type ServicioTecnico = Omit<
  Servicio,
  'cotizacionRD' | 'montoCobradoRD' | 'fechaPago' | 'tarifaBaseUsadaRD' | 'recargosUsadosRD'
>;

export type VehiculoTecnico = Pick<
  Vehiculo,
  'id' | 'empresaId' | 'etiqueta' | 'placa' | 'estado'
>;

export type RouteSummaryTecnico = Omit<
  RouteSummary,
  'tollsRD' | 'fuelRD' | 'precioGalonUsadoRD' | 'mantenimientoPorKmUsadoRD'
>;

export type RutaTecnico = Omit<Ruta, 'routeSummary'> & {
  routeSummary?: RouteSummaryTecnico;
};

export interface TopeViaticoUsuarioResumen {
  montoMaximoPorMisionRD: number;
  vigenciaDesde: string;
  cargoCodigo: string;
}

export interface ReglasCapturaViaticosTecnico {
  version: number;
  vigenciaDesde: string;
  gpsRuta: ReglaGpsRutaConfig;
  presetsRapidos: PresetViaticoConfig[];
  categoriasViatico: CategoriaViatico[];
  topesUsuario?: Partial<Record<CategoriaViatico, TopeViaticoUsuarioResumen>>;
}

export interface SnapshotTecnico {
  empresa: EmpresaTecnico;
  personal: Personal[];
  cargos: CargoConfig[];
  vehiculos: VehiculoTecnico[];
  equipos: EquipoGNSS[];
  cuadrillas: Cuadrilla[];
  clientes: Cliente[];
  proyectos: ProyectoTecnico[];
  rutas: RutaTecnico[];
  servicios: ServicioTecnico[];
  bitacoras: BitacoraEntrada[];
  asignaciones: Asignacion[];
  viaticos: Viatico[];
  misiones: MisionTecnico[];
  personalIdUsuario?: string;
  reglasCapturaViaticos: ReglasCapturaViaticosTecnico;
  feriados?: FeriadoOperativo[];
  lastSyncedAt?: string;
}

export type ProyeccionSnapshotPorRol =
  | {
      rol: 'admin' | 'coordinador';
      snapshot: EstadoEmpresaSnapshot;
    }
  | {
      rol: 'tecnico';
      snapshot: SnapshotTecnico;
    };

export interface ConteoPendientesPorTipo {
  servicios: number;
  bitacoras: number;
  viaticos: number;
  proyectos: number;
  rutas: number;
  asignaciones: number;
  total: number;
}

export interface AvisoSobrescrituraLWW {
  entidadTipo: 'proyecto' | 'ruta' | 'servicio' | 'asignacion' | 'viatico' | 'mision' | 'renta';
  entidadId: string;
  descripcion: string;
  fecha: string;
}
