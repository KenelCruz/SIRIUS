import { obtenerFechaHoyAST } from './tecnico';

export type FuenteDatosClima =
  | 'pronostico'
  | 'archivo_historico'
  | 'referencia_estacional';

export type NivelViabilidadClimatica = 'optimo' | 'precaucion' | 'desfavorable';

export type CategoriaWmoClima =
  | 'despejado'
  | 'nublado'
  | 'niebla'
  | 'llovizna'
  | 'lluvia'
  | 'tormenta';

export interface InfoWmoClima {
  codigo: number;
  descripcion: string;
  categoria: CategoriaWmoClima;
}

export interface VentanaHorariaClima {
  horaInicio: string; // HH:00
  horaFin: string; // HH:00
  temperaturaC: number;
  vientoKmh: number;
  rafagasKmh: number;
  precipitacionMm: number;
  probabilidadLluviaPct: number;
  nubosidadPct: number;
  codigoWmo: number;
}

export interface DiaPronosticoClima {
  fechaIso: string;
  codigoWmo: number;
  descripcionClima: string;
  categoriaClima: CategoriaWmoClima;
  temperaturaMaxC: number;
  temperaturaMinC: number;
  precipitacionMm: number;
  probabilidadLluviaPct: number | null;
  vientoMaxKmh: number;
  rafagasMaxKmh: number;
  direccionVientoDeg?: number | null;
  irradianciaMediaWm2?: number | null;
  uvMax: number | null;
  nubosidadPct: number | null;
}

export interface DatosClimaDiario {
  lat: number;
  lon: number;
  fechaSolicitadaIso: string;
  fechaEfectivaIso: string;
  fuente: FuenteDatosClima;
  zonaHoraria: string;
  codigoWmo: number;
  descripcionClima: string;
  categoriaClima: CategoriaWmoClima;
  temperaturaMaxC: number;
  temperaturaMinC: number;
  precipitacionMm: number;
  probabilidadLluviaPct: number | null;
  vientoMaxKmh: number;
  rafagasMaxKmh: number;
  direccionVientoDeg?: number | null;
  radiacionSolarMjM2?: number | null;
  irradianciaMediaWm2?: number | null;
  nubosidadPct: number | null;
  uvMax: number | null;
  amanecerIso?: string;
  atardecerIso?: string;
  ventanasHorarias?: VentanaHorariaClima[];
  pronosticoExtendido?: DiaPronosticoClima[];
}

export interface ServicioClimaInput {
  codigo?: string;
  nombre: string;
}

export type PerfilClimaticoServicio =
  | 'drone_lidar'
  | 'rtk'
  | 'deslinde'
  | 'ingenieria'
  | 'arquitectura'
  | 'general';

export interface EvaluacionClimaServicio {
  servicioCodigo: string;
  servicioNombre: string;
  perfil: PerfilClimaticoServicio;
  nivel: NivelViabilidadClimatica;
  indiceViabilidadPct: number;
  etiquetaNivel: string;
  resumen: string;
  factoresCriticos: string[];
  recomendaciones: string[];
  mejorVentanaHoraria?: string;
}

export interface ResumenClimaOperativo {
  clima: DatosClimaDiario;
  nivelGeneral: NivelViabilidadClimatica;
  indiceGeneralPct: number;
  etiquetaGeneral: string;
  resumenGeneral: string;
  evaluacionesPorServicio: EvaluacionClimaServicio[];
  mejorVentanaDiurna?: string;
  recomendacionesGenerales: string[];
}

export function esFechaIsoClimaValida(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const dt = new Date(`${fecha}T12:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === fecha;
}

export function calcularDiferenciaDiasIso(fechaDestinoIso: string, fechaBaseIso: string): number {
  const a = new Date(`${fechaDestinoIso}T12:00:00Z`).getTime();
  const b = new Date(`${fechaBaseIso}T12:00:00Z`).getTime();
  return Math.round((a - b) / 86_400_000);
}

/**
 * Determina cómo consultar Open-Meteo según la fecha de consulta respecto al día actual AST:
 * - Fechas pasadas (< hoy): archivo histórico observado (o past_days si son recientes).
 * - Hoy hasta +15 días: pronóstico meteorológico directo.
 * - Más de +15 días en el futuro: referencia estacional del mismo mes y día en el año anterior.
 */
export function determinarFuenteClimaPorFecha(
  fechaSolicitadaIso: string,
  hoyIso: string = obtenerFechaHoyAST()
): {
  fuente: FuenteDatosClima;
  fechaConsultaApiIso: string;
  usarPastDaysForecast: boolean;
  diferenciaDias: number;
} {
  const diff = calcularDiferenciaDiasIso(fechaSolicitadaIso, hoyIso);

  if (diff < 0) {
    return {
      fuente: 'archivo_historico',
      fechaConsultaApiIso: fechaSolicitadaIso,
      usarPastDaysForecast: diff >= -5,
      diferenciaDias: diff,
    };
  }

  if (diff <= 15) {
    return {
      fuente: 'pronostico',
      fechaConsultaApiIso: fechaSolicitadaIso,
      usarPastDaysForecast: false,
      diferenciaDias: diff,
    };
  }

  // Referencia estacional: mismo mes y día en año anterior (manejando 29 de febrero -> 28 de febrero)
  const [, mm, dd] = fechaSolicitadaIso.split('-').map(Number);
  const hoyYear = Number(hoyIso.slice(0, 4));
  let refYear = Number(fechaSolicitadaIso.slice(0, 4)) - 1;
  if (refYear > hoyYear) {
    refYear = hoyYear;
  }
  const ajustarDia = (y: number, m: number, d: number): string => {
    const ultimoDiaMes = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const diaFinal = Math.min(d, ultimoDiaMes);
    return `${y}-${String(m).padStart(2, '0')}-${String(diaFinal).padStart(2, '0')}`;
  };
  let refIso = ajustarDia(refYear, mm, dd);
  if (calcularDiferenciaDiasIso(refIso, hoyIso) > -3) {
    refIso = ajustarDia(refYear - 1, mm, dd);
  }

  return {
    fuente: 'referencia_estacional',
    fechaConsultaApiIso: refIso,
    usarPastDaysForecast: false,
    diferenciaDias: diff,
  };
}

export function clasificarCodigoWmo(codigoRaw: number): InfoWmoClima {
  const codigo = Number.isFinite(codigoRaw) ? Math.round(codigoRaw) : 0;

  if (codigo === 0) {
    return { codigo, descripcion: 'Cielo despejado', categoria: 'despejado' };
  }
  if (codigo === 1) {
    return { codigo, descripcion: 'Mayormente despejado', categoria: 'despejado' };
  }
  if (codigo === 2) {
    return { codigo, descripcion: 'Parcialmente nublado', categoria: 'nublado' };
  }
  if (codigo === 3) {
    return { codigo, descripcion: 'Nublado / cubierto', categoria: 'nublado' };
  }
  if (codigo === 45 || codigo === 48) {
    return { codigo, descripcion: 'Niebla o bruma densa', categoria: 'niebla' };
  }
  if ([51, 53, 55, 56, 57].includes(codigo)) {
    return { codigo, descripcion: 'Llovizna intermitente', categoria: 'llovizna' };
  }
  if ([61, 80].includes(codigo)) {
    return { codigo, descripcion: 'Lluvia ligera o chubasco aislado', categoria: 'lluvia' };
  }
  if ([63, 66, 81].includes(codigo)) {
    return { codigo, descripcion: 'Lluvia moderada', categoria: 'lluvia' };
  }
  if ([65, 67, 82].includes(codigo)) {
    return { codigo, descripcion: 'Lluvia fuerte', categoria: 'lluvia' };
  }
  if ([95, 96, 99].includes(codigo)) {
    return { codigo, descripcion: 'Tormenta eléctrica', categoria: 'tormenta' };
  }
  return { codigo, descripcion: 'Condición atmosférica variable', categoria: 'nublado' };
}

export function formatearDireccionViento(grados?: number | null): string {
  if (grados === null || grados === undefined || !Number.isFinite(grados)) {
    return 'N/D';
  }
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const norm = ((grados % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

export function detectarPerfilClimaticoServicio(
  servicio: ServicioClimaInput
): PerfilClimaticoServicio {
  const texto = `${servicio.codigo ?? ''} ${servicio.nombre}`.toLowerCase();

  if (
    texto.includes('drone') ||
    texto.includes('dron') ||
    texto.includes('lidar') ||
    texto.includes('fotogram') ||
    texto.includes('uav') ||
    texto.includes('vuelo')
  ) {
    return 'drone_lidar';
  }
  if (texto.includes('rtk') || texto.includes('gnss') || texto.includes('gps')) {
    return 'rtk';
  }
  if (
    texto.includes('deslinde') ||
    texto.includes('catastr') ||
    texto.includes('mensura') ||
    texto.includes('saneamiento')
  ) {
    return 'deslinde';
  }
  if (
    texto.includes('ingenier') ||
    texto.includes('vial') ||
    texto.includes('nivelaci') ||
    texto.includes('replanteo') ||
    texto.includes('corredor')
  ) {
    return 'ingenieria';
  }
  if (
    texto.includes('arquitect') ||
    texto.includes('bim') ||
    texto.includes('plano')
  ) {
    return 'arquitectura';
  }
  return 'general';
}

export function etiquetaNivelViabilidad(nivel: NivelViabilidadClimatica): string {
  switch (nivel) {
    case 'optimo':
      return 'Óptimo para operar';
    case 'precaucion':
      return 'Operar con precaución';
    case 'desfavorable':
      return 'Reprogramar / No recomendado';
  }
}

export function etiquetaFuenteClima(fuente: FuenteDatosClima): string {
  switch (fuente) {
    case 'pronostico':
      return 'Pronóstico meteorológico';
    case 'archivo_historico':
      return 'Registro histórico';
    case 'referencia_estacional':
      return 'Referencia estacional (>15 días)';
  }
}

export function calcularIndiceViabilidadPerfil(
  perfil: PerfilClimaticoServicio,
  clima: Pick<
    DatosClimaDiario,
    | 'categoriaClima'
    | 'precipitacionMm'
    | 'probabilidadLluviaPct'
    | 'vientoMaxKmh'
    | 'rafagasMaxKmh'
    | 'nubosidadPct'
  >,
  nivel: NivelViabilidadClimatica
): number {
  const prob = clima.probabilidadLluviaPct ?? 0;
  const nubes = clima.nubosidadPct ?? 25;
  let score = 100;

  if (clima.categoriaClima === 'tormenta') {
    score -= perfil === 'drone_lidar' ? 82 : 68;
  } else if (clima.categoriaClima === 'lluvia') {
    score -= perfil === 'drone_lidar' ? 52 : 28;
  } else if (clima.categoriaClima === 'llovizna' || clima.categoriaClima === 'niebla') {
    score -= perfil === 'drone_lidar' ? 28 : 12;
  }

  if (perfil === 'drone_lidar') {
    score -= Math.max(0, clima.vientoMaxKmh - 10) * 1.9;
    score -= Math.max(0, clima.rafagasMaxKmh - 18) * 1.1;
    score -= clima.precipitacionMm * 14;
    score -= prob * 0.38;
    score -= Math.max(0, nubes - 60) * 0.25;
  } else if (perfil === 'rtk') {
    score -= clima.precipitacionMm * 2.5;
    score -= prob * 0.22;
    score -= Math.max(0, clima.vientoMaxKmh - 22) * 0.85;
    score -= Math.max(0, clima.rafagasMaxKmh - 36) * 0.65;
  } else if (perfil === 'deslinde') {
    score -= clima.precipitacionMm * 2.2;
    score -= prob * 0.2;
    score -= Math.max(0, clima.rafagasMaxKmh - 38) * 0.55;
  } else if (perfil === 'ingenieria') {
    score -= clima.precipitacionMm * 2.8;
    score -= prob * 0.24;
    score -= Math.max(0, clima.vientoMaxKmh - 24) * 0.75;
  } else {
    score -= clima.precipitacionMm * 1.8;
    score -= prob * 0.16;
    score -= Math.max(0, clima.rafagasMaxKmh - 42) * 0.45;
  }

  const clamped = Math.round(Math.max(5, Math.min(100, score)));
  if (nivel === 'optimo') return Math.max(76, clamped);
  if (nivel === 'precaucion') return Math.max(45, Math.min(74, clamped));
  return Math.max(6, Math.min(42, clamped));
}

function seleccionarMejorVentanaParaPerfil(
  ventanas: VentanaHorariaClima[] | undefined,
  perfil: PerfilClimaticoServicio
): string | undefined {
  if (!ventanas || ventanas.length === 0) return undefined;

  const diurnas = ventanas.filter((v) => {
    const h = Number(v.horaInicio.slice(0, 2));
    return h >= 6 && h <= 17;
  });
  const candidatas = diurnas.length > 0 ? diurnas : ventanas;

  let mejorInicio = '';
  let mejorFin = '';
  let mejorScore = Infinity;

  // Buscar la ventana continua de 2 horas con menor penalización operativa
  for (let i = 0; i < candidatas.length; i += 1) {
    const a = candidatas[i];
    const b = candidatas[i + 1] ?? candidatas[i];

    const scoreSlot = (s: VentanaHorariaClima): number => {
      const cat = clasificarCodigoWmo(s.codigoWmo).categoria;
      const pesoTormenta = cat === 'tormenta' ? 500 : cat === 'lluvia' ? 80 : cat === 'llovizna' ? 25 : 0;
      const pesoViento =
        perfil === 'drone_lidar'
          ? s.vientoKmh * 2.5 + s.rafagasKmh * 1.4
          : s.vientoKmh * 0.6 + s.rafagasKmh * 0.3;
      const pesoLluvia =
        s.precipitacionMm * (perfil === 'drone_lidar' ? 45 : 22) +
        s.probabilidadLluviaPct * (perfil === 'drone_lidar' ? 1.1 : 0.45);
      return pesoTormenta + pesoViento + pesoLluvia;
    };

    const total = (scoreSlot(a) + scoreSlot(b)) / 2;
    if (total < mejorScore) {
      mejorScore = total;
      mejorInicio = a.horaInicio;
      mejorFin = b.horaFin;
    }
  }

  if (!mejorInicio || !mejorFin) return undefined;
  return `${mejorInicio} – ${mejorFin}`;
}

export function evaluarViabilidadServicioClima(
  servicio: ServicioClimaInput,
  clima: DatosClimaDiario
): EvaluacionClimaServicio {
  const perfil = detectarPerfilClimaticoServicio(servicio);
  const codigo = servicio.codigo?.trim() || perfil;
  const nombre = servicio.nombre.trim() || codigo;
  const prob = clima.probabilidadLluviaPct ?? 0;
  const nubosidad = clima.nubosidadPct ?? 0;
  const uv = clima.uvMax ?? 0;
  const esTormenta = clima.categoriaClima === 'tormenta';
  const esLluvia = clima.categoriaClima === 'lluvia';
  const esLlovizna = clima.categoriaClima === 'llovizna';
  const esNiebla = clima.categoriaClima === 'niebla';

  const factoresCriticos: string[] = [];
  const recomendaciones: string[] = [];
  let nivel: NivelViabilidadClimatica = 'optimo';

  const elevarNivel = (candidato: NivelViabilidadClimatica) => {
    if (candidato === 'desfavorable') {
      nivel = 'desfavorable';
    } else if (candidato === 'precaucion' && nivel === 'optimo') {
      nivel = 'precaucion';
    }
  };

  if (perfil === 'drone_lidar') {
    if (esTormenta) {
      elevarNivel('desfavorable');
      factoresCriticos.push('Tormenta eléctrica en zona de vuelo');
      recomendaciones.push('Suspender vuelos UAV/LiDAR por riesgo eléctrico y pérdida de enlace.');
    }
    if (clima.vientoMaxKmh >= 35 || clima.rafagasMaxKmh >= 45) {
      elevarNivel('desfavorable');
      factoresCriticos.push(
        `Viento/ráfagas altas (${Math.round(clima.vientoMaxKmh)} / ${Math.round(clima.rafagasMaxKmh)} km/h)`
      );
      recomendaciones.push('Supera el límite seguro para dron RTK/LiDAR; reprogramar vuelo.');
    } else if (clima.vientoMaxKmh >= 24 || clima.rafagasMaxKmh >= 32) {
      elevarNivel('precaucion');
      factoresCriticos.push(
        `Viento moderado en altura (${Math.round(clima.vientoMaxKmh)} km/h, ráfagas ${Math.round(clima.rafagasMaxKmh)} km/h)`
      );
      recomendaciones.push('Volar en ventana temprana, reducir altitud y vigilar deriva de baterías.');
    }

    if (clima.precipitacionMm >= 2.5 || prob >= 60 || esLluvia) {
      elevarNivel('desfavorable');
      factoresCriticos.push(
        `Lluvia incompatible con sensores (${clima.precipitacionMm.toFixed(1)} mm${prob > 0 ? ` · ${prob}% prob.` : ''})`
      );
      recomendaciones.push('No despegar con lluvia para proteger óptica fotogramétrica y sensor LiDAR.');
    } else if (clima.precipitacionMm >= 0.4 || prob >= 30 || esLlovizna || esNiebla) {
      elevarNivel('precaucion');
      factoresCriticos.push('Riesgo de llovizna o neblina en el predio');
      recomendaciones.push('Verificar techo visual VLOS y planificar vuelos en bloques cortos.');
    }

    if (nubosidad >= 80 && nivel === 'optimo') {
      elevarNivel('precaucion');
      factoresCriticos.push(`Alta nubosidad (${nubosidad}%) afecta contraste fotogramétrico`);
      recomendaciones.push('Ajustar exposición/ISO en cámara o priorizar LiDAR si hay cobertura densa.');
    }
  } else if (perfil === 'rtk') {
    if (esTormenta) {
      elevarNivel('desfavorable');
      factoresCriticos.push('Actividad eléctrica peligrosa para bastón y antena GNSS');
      recomendaciones.push('No operar equipos GNSS en campo abierto durante tormenta eléctrica.');
    }
    if (clima.precipitacionMm >= 18) {
      elevarNivel('desfavorable');
      factoresCriticos.push(`Lluvia intensa prevista (${clima.precipitacionMm.toFixed(1)} mm)`);
      recomendaciones.push('Alta atenuación de señal L1/L2 y acceso difícil; considerar reprogramar.');
    } else if (clima.precipitacionMm >= 3 || prob >= 50 || esLluvia) {
      elevarNivel('precaucion');
      factoresCriticos.push(`Precipitación probable (${clima.precipitacionMm.toFixed(1)} mm)`);
      recomendaciones.push('Usar fundas impermeables en colectora/radio y verificar fijación FIXED bajo copa.');
    }
    if (clima.rafagasMaxKmh >= 60) {
      elevarNivel('desfavorable');
      factoresCriticos.push(`Ráfagas severas (${Math.round(clima.rafagasMaxKmh)} km/h)`);
      recomendaciones.push('Riesgo para trípode de base GNSS; asegurar vientos o postergar.');
    } else if (clima.vientoMaxKmh >= 38) {
      elevarNivel('precaucion');
      factoresCriticos.push(`Viento fuerte (${Math.round(clima.vientoMaxKmh)} km/h)`);
      recomendaciones.push('Estabilizar trípode de estación base con contrapeso y nivelación frecuente.');
    }
    if (uv >= 10) {
      recomendaciones.push(`Índice UV extremo (${uv.toFixed(0)}); prever hidratación y sombra para la brigada.`);
    }
  } else if (perfil === 'deslinde') {
    if (esTormenta) {
      elevarNivel('desfavorable');
      factoresCriticos.push('Tormenta eléctrica en zona catastral');
      recomendaciones.push('Suspender estacado y caminamiento de linderos ante descargas eléctricas.');
    }
    if (clima.precipitacionMm >= 20) {
      elevarNivel('desfavorable');
      factoresCriticos.push(`Acumulación fuerte de lluvia (${clima.precipitacionMm.toFixed(1)} mm)`);
      recomendaciones.push('Terreno anegado dificulta visibilidad de linderos y firma en campo.');
    } else if (clima.precipitacionMm >= 4 || prob >= 55 || esLluvia) {
      elevarNivel('precaucion');
      factoresCriticos.push(`Posibles chubascos (${clima.precipitacionMm.toFixed(1)} mm)`);
      recomendaciones.push('Proteger actas de colindancia y comenzar por linderos de acceso difícil.');
    }
    if (uv >= 10) {
      recomendaciones.push(`Radiación UV alta (${uv.toFixed(0)}); programar recorrido temprano.`);
    }
  } else if (perfil === 'ingenieria') {
    if (esTormenta || clima.precipitacionMm >= 15) {
      elevarNivel('desfavorable');
      factoresCriticos.push(
        esTormenta
          ? 'Tormenta eléctrica incompatible con trazado y nivelación'
          : `Lluvia intensa (${clima.precipitacionMm.toFixed(1)} mm) afecta trazado vial`
      );
      recomendaciones.push('Reprogramar replanteo y nivelación geométrica para evitar errores y deslaves.');
    } else if (clima.precipitacionMm >= 2 || prob >= 45 || esLluvia || clima.vientoMaxKmh >= 35) {
      elevarNivel('precaucion');
      factoresCriticos.push('Lluvia ligera o viento afecta lectura de nivel/prisma');
      recomendaciones.push('Asegurar plomadas/miras y usar marcaje resistente a humedad en vía.');
    }
  } else {
    // arquitectura o general
    if (esTormenta || clima.precipitacionMm >= 25) {
      elevarNivel('desfavorable');
      factoresCriticos.push('Condiciones severas de lluvia o tormenta en el sitio');
      recomendaciones.push('Limitar inspección exterior o reprogramar levantamiento en obra.');
    } else if (clima.precipitacionMm >= 5 || prob >= 60 || esLluvia) {
      elevarNivel('precaucion');
      factoresCriticos.push(`Lluvia probable (${clima.precipitacionMm.toFixed(1)} mm)`);
      recomendaciones.push('Priorizar mediciones en exteriores en horas secas y proteger equipos electrónicos.');
    }
  }

  if (factoresCriticos.length === 0) {
    recomendaciones.push('Condiciones meteorológicas favorables para ejecutar el servicio completo.');
  }

  const resumen =
    factoresCriticos.length > 0
      ? factoresCriticos.join(' · ')
      : `${clima.descripcionClima} (${Math.round(clima.temperaturaMinC)}°–${Math.round(clima.temperaturaMaxC)}°C, viento ${Math.round(clima.vientoMaxKmh)} km/h).`;

  return {
    servicioCodigo: codigo,
    servicioNombre: nombre,
    perfil,
    nivel,
    indiceViabilidadPct: calcularIndiceViabilidadPerfil(perfil, clima, nivel),
    etiquetaNivel: etiquetaNivelViabilidad(nivel),
    resumen,
    factoresCriticos,
    recomendaciones,
    mejorVentanaHoraria: seleccionarMejorVentanaParaPerfil(clima.ventanasHorarias, perfil),
  };
}

export function evaluarClimaParaServicios(
  clima: DatosClimaDiario,
  servicios: ServicioClimaInput[]
): ResumenClimaOperativo {
  const listaBase: ServicioClimaInput[] =
    servicios.length > 0
      ? servicios
      : [{ codigo: 'general', nombre: 'Operación de campo general' }];

  const evaluacionesPorServicio = listaBase.map((svc) =>
    evaluarViabilidadServicioClima(svc, clima)
  );

  let nivelGeneral: NivelViabilidadClimatica = 'optimo';
  let minIndice = 100;
  let sumIndice = 0;
  for (const ev of evaluacionesPorServicio) {
    sumIndice += ev.indiceViabilidadPct;
    if (ev.indiceViabilidadPct < minIndice) minIndice = ev.indiceViabilidadPct;
    if (ev.nivel === 'desfavorable') {
      nivelGeneral = 'desfavorable';
    } else if (ev.nivel === 'precaucion' && nivelGeneral === 'optimo') {
      nivelGeneral = 'precaucion';
    }
  }

  const avgIndice = Math.round(sumIndice / Math.max(1, evaluacionesPorServicio.length));
  const indiceGeneralPct =
    nivelGeneral === 'desfavorable'
      ? Math.min(avgIndice, minIndice + 8)
      : avgIndice;

  const desfavorables = evaluacionesPorServicio.filter((e) => e.nivel === 'desfavorable');
  const precauciones = evaluacionesPorServicio.filter((e) => e.nivel === 'precaucion');

  let resumenGeneral = `${clima.descripcionClima} con condiciones óptimas para los servicios evaluados.`;
  if (desfavorables.length > 0) {
    resumenGeneral = `Condiciones adversas para ${desfavorables.map((d) => d.servicioNombre).join(', ')}.`;
  } else if (precauciones.length > 0) {
    resumenGeneral = `Operar con precaución en ${precauciones.map((p) => p.servicioNombre).join(', ')}.`;
  }

  const perfilPrioritario = evaluacionesPorServicio.some((e) => e.perfil === 'drone_lidar')
    ? 'drone_lidar'
    : evaluacionesPorServicio[0].perfil;
  const mejorVentanaDiurna = seleccionarMejorVentanaParaPerfil(
    clima.ventanasHorarias,
    perfilPrioritario
  );

  const recsSet = new Set<string>();
  for (const ev of evaluacionesPorServicio) {
    for (const r of ev.recomendaciones) {
      recsSet.add(r);
    }
  }

  return {
    clima,
    nivelGeneral,
    indiceGeneralPct,
    etiquetaGeneral: etiquetaNivelViabilidad(nivelGeneral),
    resumenGeneral,
    evaluacionesPorServicio,
    mejorVentanaDiurna,
    recomendacionesGenerales: Array.from(recsSet).slice(0, 4),
  };
}
