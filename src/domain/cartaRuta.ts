import type {
  ActividadCartaRuta,
  Empresa,
  EstadoAprobacionMision,
  EstadoEjecucionCartaRuta,
  Mision,
  OrigenCartaRuta,
  ParadaCartaRuta,
  RolEmpresa,
  Ruta,
  TipoParadaCartaRuta,
  Vehiculo,
} from '../types/domain';
import { formatSantoDomingoAST, haversineMeters, latLonToUtm19N } from '../utils/geodesy';
import { buildOfflineMultiWaypointRoute } from '../utils/routingEngine';
import { validarRangoFechas } from './conflictos';

export const MARGEN_COMBUSTIBLE_DEFAULT_PCT = 15;
export const MARGEN_COMBUSTIBLE_MIN_PCT = 0;
export const MARGEN_COMBUSTIBLE_MAX_PCT = 60;

export const ETIQUETA_TIPO_PARADA: Record<TipoParadaCartaRuta, string> = {
  origen: 'Base / Origen',
  combustible: 'Estación de combustible',
  recogida_equipo: 'Recogida de equipo / brigada',
  peaje: 'Peaje RD Vial',
  parcela: 'Parcela / Predio KMZ',
  entrega: 'Entrega / Punto de control',
  descanso: 'Descanso / Alimentación',
  otro: 'Parada operativa',
};

export const ETIQUETA_ESTADO_APROBACION: Record<EstadoAprobacionMision, string> = {
  pendiente_aprobacion: 'Pendiente de aprobación',
  aprobada: 'Aprobada',
  negada: 'Negada',
};

export const ETIQUETA_ESTADO_RUTA: Record<EstadoEjecucionCartaRuta, string> = {
  por_iniciar: 'Por iniciar',
  en_curso: 'En curso',
  finalizada: 'Finalizada',
};

export interface CalculoCombustibleCartaRuta {
  distanciaTotalKm: number;
  margenCombustiblePct: number;
  combustibleBaseGal: number;
  combustibleMargenGal: number;
  combustibleTotalAutorizadoGal: number;
  combustibleBaseRD: number;
  combustibleMargenRD: number;
  combustibleTotalAutorizadoRD: number;
}

export function clampMargenCombustiblePct(pct: number): number {
  if (!Number.isFinite(pct)) return MARGEN_COMBUSTIBLE_DEFAULT_PCT;
  return Math.max(
    MARGEN_COMBUSTIBLE_MIN_PCT,
    Math.min(MARGEN_COMBUSTIBLE_MAX_PCT, Math.round(pct))
  );
}

export function calcularCombustibleCartaRuta(params: {
  distanciaTotalKm: number;
  kmPorGal: number;
  precioGalonRD: number;
  margenCombustiblePct: number;
}): CalculoCombustibleCartaRuta {
  const distancia = Math.max(0, Number.isFinite(params.distanciaTotalKm) ? params.distanciaTotalKm : 0);
  const kmPorGal = Math.max(5, Number.isFinite(params.kmPorGal) ? params.kmPorGal : 32);
  const precioGal = Math.max(0, Number.isFinite(params.precioGalonRD) ? params.precioGalonRD : 239.1);
  const margenPct = clampMargenCombustiblePct(params.margenCombustiblePct);

  const combustibleBaseGal = Number((distancia / kmPorGal).toFixed(2));
  const combustibleMargenGal = Number(((combustibleBaseGal * margenPct) / 100).toFixed(2));
  const combustibleTotalAutorizadoGal = Number((combustibleBaseGal + combustibleMargenGal).toFixed(2));

  const combustibleBaseRD = Math.round(combustibleBaseGal * precioGal);
  const combustibleMargenRD = Math.round(combustibleMargenGal * precioGal);
  const combustibleTotalAutorizadoRD = combustibleBaseRD + combustibleMargenRD;

  return {
    distanciaTotalKm: Number(distancia.toFixed(1)),
    margenCombustiblePct: margenPct,
    combustibleBaseGal,
    combustibleMargenGal,
    combustibleTotalAutorizadoGal,
    combustibleBaseRD,
    combustibleMargenRD,
    combustibleTotalAutorizadoRD,
  };
}

export function normalizarOrdenParadas(paradas: ParadaCartaRuta[]): ParadaCartaRuta[] {
  return paradas.map((p, idx) => ({
    ...p,
    orden: idx + 1,
  }));
}

export function reordenarParadasCartaRuta(
  paradas: ParadaCartaRuta[],
  indiceOrigen: number,
  indiceDestino: number
): ParadaCartaRuta[] {
  if (
    indiceOrigen < 0 ||
    indiceDestino < 0 ||
    indiceOrigen >= paradas.length ||
    indiceDestino >= paradas.length ||
    indiceOrigen === indiceDestino
  ) {
    return normalizarOrdenParadas(paradas);
  }
  const copia = [...paradas];
  const [movida] = copia.splice(indiceOrigen, 1);
  copia.splice(indiceDestino, 0, movida);
  return normalizarOrdenParadas(copia);
}

export function construirOrigenDesdeEmpresa(empresa: Pick<Empresa, 'nombre' | 'direccionBase' | 'baseLat' | 'baseLon'>): OrigenCartaRuta {
  return {
    nombre: `Base ${empresa.nombre}`,
    direccion: empresa.direccionBase,
    lat: empresa.baseLat,
    lon: empresa.baseLon,
  };
}

export function construirParadasInicialesDesdeRutas(params: {
  rutas: Ruta[];
  rutaIds: string[];
  origen?: OrigenCartaRuta;
}): ParadaCartaRuta[] {
  const { rutas, rutaIds } = params;
  const seleccionadas = rutaIds
    .map((id) => rutas.find((r) => r.id === id))
    .filter((r): r is Ruta => Boolean(r));

  const paradas: ParadaCartaRuta[] = [];
  if (params.origen) {
    paradas.push({
      id: `par-orig-${Date.now()}`,
      orden: 1,
      tipo: 'origen',
      nombre: params.origen.nombre,
      direccion: params.origen.direccion,
      lat: params.origen.lat,
      lon: params.origen.lon,
      motivo: 'Salida desde base operativa e inspección de vehículo',
      estado: 'pendiente',
    });
  }

  for (const r of seleccionadas) {
    paradas.push({
      id: `par-ruta-${r.id}`,
      orden: paradas.length + 1,
      tipo: 'parcela',
      nombre: r.nombre,
      direccion: `${r.ubicacion} · ${r.provincia}`,
      lat: r.centroid.lat,
      lon: r.centroid.lon,
      motivo: `Levantamiento en parcela ${r.codigoParcela}`,
      rutaId: r.id,
      estado: 'pendiente',
    });
  }

  return normalizarOrdenParadas(paradas);
}

export function calcularDistanciaTotalDesdeParadasKm(
  origen: OrigenCartaRuta,
  paradas: ParadaCartaRuta[]
): { distanciaTotalKm: number; duracionEstimadaMin: number; geometriaRuta: [number, number][] } {
  const puntos: Array<{ lat: number; lon: number }> = [];
  const primeraEsOrigen = paradas[0]?.tipo === 'origen';
  if (!primeraEsOrigen) {
    puntos.push({ lat: origen.lat, lon: origen.lon });
  }
  for (const p of paradas) {
    if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
      puntos.push({ lat: p.lat, lon: p.lon });
    }
  }
  if (puntos.length < 2) {
    return {
      distanciaTotalKm: 0,
      duracionEstimadaMin: 0,
      geometriaRuta: [[origen.lat, origen.lon]],
    };
  }
  const route = buildOfflineMultiWaypointRoute(puntos);
  return {
    distanciaTotalKm: route.distanceTotalKm,
    duracionEstimadaMin: route.durationMin,
    geometriaRuta: route.coordinates,
  };
}

export function calcularProgresoCartaRuta(mision: Pick<Mision, 'estadoRuta' | 'paradas'>): number {
  if (mision.estadoRuta === 'finalizada') return 100;
  const paradas = mision.paradas ?? [];
  if (paradas.length === 0) {
    return mision.estadoRuta === 'en_curso' ? 35 : 0;
  }
  const completadas = paradas.filter(
    (p) => p.estado === 'completada' || p.estado === 'omitida'
  ).length;
  const enProgreso = paradas.some((p) => p.estado === 'en_progreso') ? 0.5 : 0;
  const ratio = (completadas + enProgreso) / paradas.length;
  const pct = Math.round(ratio * 100);
  if (mision.estadoRuta === 'en_curso') {
    return Math.max(12, Math.min(95, pct));
  }
  return Math.max(0, Math.min(100, pct));
}

export function hidratarCartaRutaMision(
  mision: Mision,
  contexto?: {
    empresa?: Pick<Empresa, 'nombre' | 'direccionBase' | 'baseLat' | 'baseLon'>;
    rutas?: Ruta[];
    vehiculos?: Vehiculo[];
  }
): Mision {
  const origen =
    mision.origen ??
    (contexto?.empresa
      ? construirOrigenDesdeEmpresa(contexto.empresa)
      : {
          nombre: 'Base Operativa',
          direccion: 'Santo Domingo, RD',
          lat: 18.4861,
          lon: -69.9312,
        });

  const paradasExistentes = mision.paradas && mision.paradas.length > 0
    ? normalizarOrdenParadas(mision.paradas)
    : construirParadasInicialesDesdeRutas({
        rutas: contexto?.rutas ?? [],
        rutaIds: mision.rutaIds ?? [],
        origen,
      });

  const vehiculo = mision.vehiculoId
    ? contexto?.vehiculos?.find((v) => v.id === mision.vehiculoId)
    : contexto?.vehiculos?.find((v) => v.estado === 'disponible') ?? contexto?.vehiculos?.[0];

  const distanciaCalculada =
    typeof mision.distanciaTotalKm === 'number' && mision.distanciaTotalKm > 0
      ? {
          distanciaTotalKm: mision.distanciaTotalKm,
          duracionEstimadaMin: mision.duracionEstimadaMin ?? Math.max(12, Math.round(mision.distanciaTotalKm * 1.2)),
          geometriaRuta:
            mision.geometriaRuta && mision.geometriaRuta.length >= 2
              ? mision.geometriaRuta
              : calcularDistanciaTotalDesdeParadasKm(origen, paradasExistentes).geometriaRuta,
        }
      : calcularDistanciaTotalDesdeParadasKm(origen, paradasExistentes);

  const margenPct = clampMargenCombustiblePct(
    mision.margenCombustiblePct ?? MARGEN_COMBUSTIBLE_DEFAULT_PCT
  );

  const comb = calcularCombustibleCartaRuta({
    distanciaTotalKm: distanciaCalculada.distanciaTotalKm,
    kmPorGal: vehiculo?.kmPorGal ?? 32,
    precioGalonRD: vehiculo?.precioGalonRD ?? 239.1,
    margenCombustiblePct: margenPct,
  });

  const estadoAprobacion: EstadoAprobacionMision = mision.estadoAprobacion ?? 'aprobada';
  const estadoRuta: EstadoEjecucionCartaRuta = mision.estadoRuta ?? 'por_iniciar';

  return {
    ...mision,
    codigoCarta: mision.codigoCarta || `CR-${mision.id.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase()}`,
    estadoAprobacion,
    estadoRuta,
    origen,
    paradas: paradasExistentes,
    vehiculoId: mision.vehiculoId ?? vehiculo?.id,
    vehiculoEtiqueta: mision.vehiculoEtiqueta ?? vehiculo?.etiqueta,
    vehiculoPlaca: mision.vehiculoPlaca ?? vehiculo?.placa,
    distanciaTotalKm: distanciaCalculada.distanciaTotalKm,
    duracionEstimadaMin: distanciaCalculada.duracionEstimadaMin,
    geometriaRuta: distanciaCalculada.geometriaRuta,
    margenCombustiblePct: margenPct,
    combustibleBaseGal: mision.combustibleBaseGal ?? comb.combustibleBaseGal,
    combustibleMargenGal: mision.combustibleMargenGal ?? comb.combustibleMargenGal,
    combustibleTotalAutorizadoGal:
      mision.combustibleTotalAutorizadoGal ?? comb.combustibleTotalAutorizadoGal,
    combustibleBaseRD: mision.combustibleBaseRD ?? comb.combustibleBaseRD,
    combustibleMargenRD: mision.combustibleMargenRD ?? comb.combustibleMargenRD,
    combustibleTotalAutorizadoRD:
      mision.combustibleTotalAutorizadoRD ?? comb.combustibleTotalAutorizadoRD,
    posicionActual:
      mision.posicionActual ?? {
        lat: origen.lat,
        lon: origen.lon,
        actualizadaEnIso: mision.updatedAt || new Date().toISOString(),
      },
    actividadesRuta: mision.actividadesRuta ?? [],
  };
}

export function validarSolicitudCartaRuta(params: {
  nombre: string;
  zona: string;
  provincia: string;
  fechaInicio: string;
  fechaFin: string;
  paradas: ParadaCartaRuta[];
  margenCombustiblePct: number;
}): { valido: boolean; error?: string } {
  if (!params.nombre.trim()) {
    return { valido: false, error: 'El nombre de la misión es obligatorio.' };
  }
  if (!params.zona.trim() || !params.provincia.trim()) {
    return { valido: false, error: 'Zona y provincia son obligatorias.' };
  }
  if (!validarRangoFechas(params.fechaInicio, params.fechaFin)) {
    return { valido: false, error: 'El rango de fechas de la misión es inválido.' };
  }
  if (!params.paradas || params.paradas.length < 2) {
    return {
      valido: false,
      error: 'La carta de ruta requiere al menos origen y una parada o destino.',
    };
  }
  for (const p of params.paradas) {
    if (!p.nombre.trim()) {
      return { valido: false, error: 'Todas las paradas deben tener un nombre descriptivo.' };
    }
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) {
      return {
        valido: false,
        error: `La parada "${p.nombre}" no tiene coordenadas válidas.`,
      };
    }
  }
  if (
    !Number.isFinite(params.margenCombustiblePct) ||
    params.margenCombustiblePct < MARGEN_COMBUSTIBLE_MIN_PCT ||
    params.margenCombustiblePct > MARGEN_COMBUSTIBLE_MAX_PCT
  ) {
    return {
      valido: false,
      error: `El margen de combustible debe estar entre ${MARGEN_COMBUSTIBLE_MIN_PCT}% y ${MARGEN_COMBUSTIBLE_MAX_PCT}%.`,
    };
  }
  return { valido: true };
}

export function aprobarMisionCartaRuta(params: {
  mision: Mision;
  rol: RolEmpresa;
  usuarioId: string;
  usuarioNombre: string;
  margenCombustiblePct: number;
  paradas?: ParadaCartaRuta[];
  vehiculo?: Vehiculo;
  distanciaTotalKm?: number;
  duracionEstimadaMin?: number;
  geometriaRuta?: [number, number][];
  ahora?: Date;
}): { valido: boolean; error?: string; misionActualizada?: Mision } {
  if (params.rol !== 'admin' && params.rol !== 'coordinador') {
    return {
      valido: false,
      error: 'Solo Coordinación o Administración pueden aprobar cartas de ruta.',
    };
  }
  if (params.mision.estadoRuta === 'en_curso' || params.mision.estadoRuta === 'finalizada') {
    return {
      valido: false,
      error: 'No puedes re-aprobar una carta de ruta que ya inició o finalizó.',
    };
  }
  const ahora = params.ahora ?? new Date();
  const origen = params.mision.origen ?? {
    nombre: 'Base Operativa',
    direccion: 'Santo Domingo, RD',
    lat: 18.4861,
    lon: -69.9312,
  };
  const paradas = normalizarOrdenParadas(params.paradas ?? params.mision.paradas ?? []);
  const valid = validarSolicitudCartaRuta({
    nombre: params.mision.nombre,
    zona: params.mision.zona,
    provincia: params.mision.provincia,
    fechaInicio: params.mision.fechaInicio,
    fechaFin: params.mision.fechaFin,
    paradas,
    margenCombustiblePct: params.margenCombustiblePct,
  });
  if (!valid.valido) {
    return { valido: false, error: valid.error };
  }

  const distFallback = calcularDistanciaTotalDesdeParadasKm(origen, paradas);
  const distanciaTotalKm = params.distanciaTotalKm ?? distFallback.distanciaTotalKm;
  const duracionEstimadaMin = params.duracionEstimadaMin ?? distFallback.duracionEstimadaMin;
  const geometriaRuta =
    params.geometriaRuta && params.geometriaRuta.length >= 2
      ? params.geometriaRuta
      : distFallback.geometriaRuta;

  const comb = calcularCombustibleCartaRuta({
    distanciaTotalKm,
    kmPorGal: params.vehiculo?.kmPorGal ?? 32,
    precioGalonRD: params.vehiculo?.precioGalonRD ?? 239.1,
    margenCombustiblePct: params.margenCombustiblePct,
  });

  const evento: ActividadCartaRuta = {
    id: `act-ruta-${ahora.getTime()}`,
    fechaIso: ahora.toISOString(),
    fechaAST: formatSantoDomingoAST(ahora),
    autorUsuarioId: params.usuarioId,
    autorNombre: params.usuarioNombre,
    tipo: 'combustible',
    mensaje: `Carta de ruta aprobada con ${paradas.length} paradas y margen de combustible de +${comb.margenCombustiblePct}% (${comb.combustibleTotalAutorizadoGal.toFixed(2)} gal autorizados).`,
  };

  return {
    valido: true,
    misionActualizada: {
      ...params.mision,
      estadoAprobacion: 'aprobada',
      motivoNegacion: undefined,
      aprobadaPorUsuarioId: params.usuarioId,
      aprobadaPorNombre: params.usuarioNombre,
      aprobadaEnIso: ahora.toISOString(),
      estadoRuta: 'por_iniciar',
      paradas,
      origen,
      distanciaTotalKm: comb.distanciaTotalKm,
      duracionEstimadaMin,
      geometriaRuta,
      margenCombustiblePct: comb.margenCombustiblePct,
      combustibleBaseGal: comb.combustibleBaseGal,
      combustibleMargenGal: comb.combustibleMargenGal,
      combustibleTotalAutorizadoGal: comb.combustibleTotalAutorizadoGal,
      combustibleBaseRD: comb.combustibleBaseRD,
      combustibleMargenRD: comb.combustibleMargenRD,
      combustibleTotalAutorizadoRD: comb.combustibleTotalAutorizadoRD,
      actividadesRuta: [evento, ...(params.mision.actividadesRuta ?? [])],
      version: params.mision.version + 1,
      updatedAt: ahora.toISOString(),
      syncStatus: 'pending',
    },
  };
}

export function negarMisionCartaRuta(params: {
  mision: Mision;
  rol: RolEmpresa;
  usuarioId: string;
  usuarioNombre: string;
  motivoNegacion: string;
  ahora?: Date;
}): { valido: boolean; error?: string; misionActualizada?: Mision } {
  if (params.rol !== 'admin' && params.rol !== 'coordinador') {
    return {
      valido: false,
      error: 'Solo Coordinación o Administración pueden negar solicitudes de ruta.',
    };
  }
  const motivo = params.motivoNegacion.trim();
  if (motivo.length < 5) {
    return {
      valido: false,
      error: 'Debes indicar el motivo de la negación (mínimo 5 caracteres).',
    };
  }
  if (params.mision.estadoRuta === 'en_curso' || params.mision.estadoRuta === 'finalizada') {
    return {
      valido: false,
      error: 'No se puede negar una ruta que ya inició o finalizó.',
    };
  }
  const ahora = params.ahora ?? new Date();
  const evento: ActividadCartaRuta = {
    id: `act-ruta-${ahora.getTime()}`,
    fechaIso: ahora.toISOString(),
    fechaAST: formatSantoDomingoAST(ahora),
    autorUsuarioId: params.usuarioId,
    autorNombre: params.usuarioNombre,
    tipo: 'sistema',
    mensaje: `Solicitud negada: ${motivo}`,
  };
  return {
    valido: true,
    misionActualizada: {
      ...params.mision,
      estadoAprobacion: 'negada',
      motivoNegacion: motivo,
      aprobadaPorUsuarioId: params.usuarioId,
      aprobadaPorNombre: params.usuarioNombre,
      aprobadaEnIso: ahora.toISOString(),
      actividadesRuta: [evento, ...(params.mision.actividadesRuta ?? [])],
      version: params.mision.version + 1,
      updatedAt: ahora.toISOString(),
      syncStatus: 'pending',
    },
  };
}

export function iniciarRutaCartaMision(params: {
  mision: Mision;
  usuarioId: string;
  usuarioNombre: string;
  gpsActual?: { lat: number; lon: number };
  ahora?: Date;
}): { valido: boolean; error?: string; misionActualizada?: Mision } {
  if (params.mision.estadoAprobacion !== 'aprobada') {
    return {
      valido: false,
      error:
        params.mision.estadoAprobacion === 'negada'
          ? 'Esta carta de ruta fue negada y no puede iniciarse.'
          : 'La carta de ruta debe ser aprobada antes de iniciar el recorrido.',
    };
  }
  if (params.mision.estadoRuta === 'en_curso') {
    return { valido: false, error: 'La ruta de misión ya se encuentra en curso.' };
  }
  if (params.mision.estadoRuta === 'finalizada') {
    return { valido: false, error: 'Esta carta de ruta ya fue finalizada.' };
  }

  const ahora = params.ahora ?? new Date();
  const fechaAST = formatSantoDomingoAST(ahora);
  const paradasBase = normalizarOrdenParadas(params.mision.paradas ?? []);
  let yaMarcoSiguiente = false;

  const paradasActualizadas: ParadaCartaRuta[] = paradasBase.map((p, idx) => {
    if (idx === 0 && p.tipo === 'origen') {
      return {
        ...p,
        estado: 'completada',
        llegadaIso: ahora.toISOString(),
        llegadaAST: fechaAST,
      };
    }
    if (!yaMarcoSiguiente) {
      yaMarcoSiguiente = true;
      return { ...p, estado: 'en_progreso' };
    }
    return { ...p, estado: 'pendiente' };
  });

  const pos = params.gpsActual ??
    (params.mision.origen
      ? { lat: params.mision.origen.lat, lon: params.mision.origen.lon }
      : paradasActualizadas[0]
      ? { lat: paradasActualizadas[0].lat, lon: paradasActualizadas[0].lon }
      : { lat: 18.4861, lon: -69.9312 });

  const evento: ActividadCartaRuta = {
    id: `act-ruta-${ahora.getTime()}`,
    fechaIso: ahora.toISOString(),
    fechaAST,
    autorUsuarioId: params.usuarioId,
    autorNombre: params.usuarioNombre,
    tipo: 'sistema',
    mensaje: `${params.usuarioNombre} inició la ruta de misión (${paradasActualizadas.length} paradas programadas).`,
  };

  return {
    valido: true,
    misionActualizada: {
      ...params.mision,
      estadoRuta: 'en_curso',
      iniciadaEnIso: ahora.toISOString(),
      iniciadaEnAST: fechaAST,
      paradas: paradasActualizadas,
      posicionActual: {
        lat: pos.lat,
        lon: pos.lon,
        actualizadaEnIso: ahora.toISOString(),
      },
      actividadesRuta: [evento, ...(params.mision.actividadesRuta ?? [])],
      version: params.mision.version + 1,
      updatedAt: ahora.toISOString(),
      syncStatus: 'pending',
    },
  };
}

export function registrarLlegadaParadaCartaRuta(params: {
  mision: Mision;
  paradaId: string;
  usuarioId: string;
  usuarioNombre: string;
  notaChofer?: string;
  omitir?: boolean;
  gpsActual?: { lat: number; lon: number };
  ahora?: Date;
}): { valido: boolean; error?: string; misionActualizada?: Mision } {
  if (params.mision.estadoAprobacion !== 'aprobada' || params.mision.estadoRuta !== 'en_curso') {
    return {
      valido: false,
      error: 'Debes iniciar la ruta de misión antes de registrar paradas.',
    };
  }
  const paradas = params.mision.paradas ?? [];
  const idx = paradas.findIndex((p) => p.id === params.paradaId);
  if (idx < 0) {
    return { valido: false, error: 'Parada no encontrada en la carta de ruta.' };
  }
  const paradaObjetivo = paradas[idx];
  const ahora = params.ahora ?? new Date();
  const fechaAST = formatSantoDomingoAST(ahora);
  const coord = params.gpsActual ?? { lat: paradaObjetivo.lat, lon: paradaObjetivo.lon };
  const utm = latLonToUtm19N(coord.lat, coord.lon, 15);

  let activoMarcado = false;
  const actualizadas: ParadaCartaRuta[] = paradas.map((p, i) => {
    if (i === idx) {
      return {
        ...p,
        estado: params.omitir ? 'omitida' : 'completada',
        llegadaIso: ahora.toISOString(),
        llegadaAST: fechaAST,
        notaChofer: params.notaChofer?.trim() || p.notaChofer,
        gpsLlegada: {
          lat: coord.lat,
          lon: coord.lon,
          easting: Number(utm.easting.toFixed(2)),
          northing: Number(utm.northing.toFixed(2)),
        },
      };
    }
    if (i > idx && !activoMarcado && p.estado === 'pendiente') {
      activoMarcado = true;
      return { ...p, estado: 'en_progreso' };
    }
    return p;
  });

  const distanciaBase = Math.round(
    haversineMeters(coord.lat, coord.lon, paradaObjetivo.lat, paradaObjetivo.lon)
  );
  const evento: ActividadCartaRuta = {
    id: `act-ruta-${ahora.getTime()}`,
    fechaIso: ahora.toISOString(),
    fechaAST,
    autorUsuarioId: params.usuarioId,
    autorNombre: params.usuarioNombre,
    tipo: 'parada',
    paradaId: paradaObjetivo.id,
    mensaje: params.omitir
      ? `Parada #${paradaObjetivo.orden} (${paradaObjetivo.nombre}) omitida${params.notaChofer ? `: ${params.notaChofer.trim()}` : '.'}`
      : `Llegada registrada en parada #${paradaObjetivo.orden}: ${paradaObjetivo.nombre} (${distanciaBase} m del punto).${params.notaChofer ? ` ${params.notaChofer.trim()}` : ''}`,
  };

  return {
    valido: true,
    misionActualizada: {
      ...params.mision,
      paradas: actualizadas,
      posicionActual: {
        lat: coord.lat,
        lon: coord.lon,
        actualizadaEnIso: ahora.toISOString(),
      },
      actividadesRuta: [evento, ...(params.mision.actividadesRuta ?? [])],
      version: params.mision.version + 1,
      updatedAt: ahora.toISOString(),
      syncStatus: 'pending',
    },
  };
}

export function finalizarRutaCartaMision(params: {
  mision: Mision;
  usuarioId: string;
  usuarioNombre: string;
  notaCierre?: string;
  ahora?: Date;
}): { valido: boolean; error?: string; misionActualizada?: Mision } {
  if (params.mision.estadoAprobacion !== 'aprobada' || params.mision.estadoRuta !== 'en_curso') {
    return {
      valido: false,
      error: 'Solo puedes finalizar una ruta de misión que esté en curso.',
    };
  }
  const ahora = params.ahora ?? new Date();
  const fechaAST = formatSantoDomingoAST(ahora);
  const paradas = (params.mision.paradas ?? []).map((p) =>
    p.estado === 'en_progreso' || p.estado === 'pendiente'
      ? {
          ...p,
          estado: 'completada' as const,
          llegadaIso: p.llegadaIso ?? ahora.toISOString(),
          llegadaAST: p.llegadaAST ?? fechaAST,
        }
      : p
  );
  const ultima = paradas[paradas.length - 1];
  const evento: ActividadCartaRuta = {
    id: `act-ruta-${ahora.getTime()}`,
    fechaIso: ahora.toISOString(),
    fechaAST,
    autorUsuarioId: params.usuarioId,
    autorNombre: params.usuarioNombre,
    tipo: 'sistema',
    mensaje: `Ruta de misión finalizada por ${params.usuarioNombre}.${params.notaCierre ? ` ${params.notaCierre.trim()}` : ''}`,
  };

  return {
    valido: true,
    misionActualizada: {
      ...params.mision,
      estadoRuta: 'finalizada',
      finalizadaEnIso: ahora.toISOString(),
      finalizadaEnAST: fechaAST,
      paradas,
      posicionActual: ultima
        ? { lat: ultima.lat, lon: ultima.lon, actualizadaEnIso: ahora.toISOString() }
        : params.mision.posicionActual,
      actividadesRuta: [evento, ...(params.mision.actividadesRuta ?? [])],
      version: params.mision.version + 1,
      updatedAt: ahora.toISOString(),
      syncStatus: 'pending',
    },
  };
}

export function agregarComentarioCartaRuta(params: {
  mision: Mision;
  usuarioId: string;
  usuarioNombre: string;
  mensaje: string;
  ahora?: Date;
}): { valido: boolean; error?: string; misionActualizada?: Mision } {
  const texto = params.mensaje.trim();
  if (!texto) {
    return { valido: false, error: 'Escribe un comentario o novedad de ruta.' };
  }
  const ahora = params.ahora ?? new Date();
  const fechaAST = formatSantoDomingoAST(ahora);
  const evento: ActividadCartaRuta = {
    id: `act-ruta-${ahora.getTime()}`,
    fechaIso: ahora.toISOString(),
    fechaAST,
    autorUsuarioId: params.usuarioId,
    autorNombre: params.usuarioNombre,
    tipo: 'comentario',
    mensaje: texto,
  };
  return {
    valido: true,
    misionActualizada: {
      ...params.mision,
      actividadesRuta: [evento, ...(params.mision.actividadesRuta ?? [])],
      version: params.mision.version + 1,
      updatedAt: ahora.toISOString(),
      syncStatus: 'pending',
    },
  };
}

export function actualizarPosicionCartaRuta(params: {
  mision: Mision;
  gpsActual: { lat: number; lon: number };
  ahora?: Date;
}): { valido: boolean; error?: string; misionActualizada?: Mision } {
  if (
    !Number.isFinite(params.gpsActual.lat) ||
    !Number.isFinite(params.gpsActual.lon)
  ) {
    return { valido: false, error: 'Coordenadas GPS inválidas.' };
  }
  if (params.mision.estadoAprobacion !== 'aprobada' || params.mision.estadoRuta !== 'en_curso') {
    return {
      valido: false,
      error: 'Solo se actualiza la telemetría GPS mientras la ruta está en curso.',
    };
  }
  const ahora = params.ahora ?? new Date();
  return {
    valido: true,
    misionActualizada: {
      ...params.mision,
      posicionActual: {
        lat: Number(params.gpsActual.lat.toFixed(6)),
        lon: Number(params.gpsActual.lon.toFixed(6)),
        actualizadaEnIso: ahora.toISOString(),
      },
      version: params.mision.version + 1,
      updatedAt: ahora.toISOString(),
      syncStatus: 'pending',
    },
  };
}

