import type { ConfiguracionEmpresa, FeriadoOperativo } from '../types/domain';

export const FERIADOS_RD_BASE: readonly FeriadoOperativo[] = [
  // 2026 - Feriados Nacionales RD (Ley 139-97)
  { fechaIso: '2026-01-01', nombre: 'Año Nuevo', tipo: 'inamovible', activo: true },
  { fechaIso: '2026-01-05', nombre: 'Día de los Santos Reyes (trasladado)', tipo: 'trasladado', activo: true },
  { fechaIso: '2026-01-21', nombre: 'Día de Nuestra Señora de la Altagracia', tipo: 'inamovible', activo: true },
  { fechaIso: '2026-01-26', nombre: 'Día de Juan Pablo Duarte', tipo: 'inamovible', activo: true },
  { fechaIso: '2026-02-27', nombre: 'Día de la Independencia Nacional', tipo: 'inamovible', activo: true },
  { fechaIso: '2026-04-03', nombre: 'Viernes Santo', tipo: 'variable', activo: true },
  { fechaIso: '2026-05-04', nombre: 'Día del Trabajo (trasladado)', tipo: 'trasladado', activo: true },
  { fechaIso: '2026-06-04', nombre: 'Corpus Christi', tipo: 'variable', activo: true },
  { fechaIso: '2026-08-16', nombre: 'Día de la Restauración', tipo: 'inamovible', activo: true },
  { fechaIso: '2026-09-24', nombre: 'Día de Nuestra Señora de las Mercedes', tipo: 'inamovible', activo: true },
  { fechaIso: '2026-11-09', nombre: 'Día de la Constitución (trasladado)', tipo: 'trasladado', activo: true },
  { fechaIso: '2026-12-25', nombre: 'Día de Navidad', tipo: 'inamovible', activo: true },

  // 2027 - Feriados Nacionales RD (Ley 139-97)
  { fechaIso: '2027-01-01', nombre: 'Año Nuevo', tipo: 'inamovible', activo: true },
  { fechaIso: '2027-01-06', nombre: 'Día de los Santos Reyes', tipo: 'inamovible', activo: true },
  { fechaIso: '2027-01-21', nombre: 'Día de Nuestra Señora de la Altagracia', tipo: 'inamovible', activo: true },
  { fechaIso: '2027-01-25', nombre: 'Día de Juan Pablo Duarte (trasladado)', tipo: 'trasladado', activo: true },
  { fechaIso: '2027-02-27', nombre: 'Día de la Independencia Nacional', tipo: 'inamovible', activo: true },
  { fechaIso: '2027-03-26', nombre: 'Viernes Santo', tipo: 'variable', activo: true },
  { fechaIso: '2027-05-03', nombre: 'Día del Trabajo (trasladado)', tipo: 'trasladado', activo: true },
  { fechaIso: '2027-05-27', nombre: 'Corpus Christi', tipo: 'variable', activo: true },
  { fechaIso: '2027-08-16', nombre: 'Día de la Restauración', tipo: 'inamovible', activo: true },
  { fechaIso: '2027-09-24', nombre: 'Día de Nuestra Señora de las Mercedes', tipo: 'inamovible', activo: true },
  { fechaIso: '2027-11-08', nombre: 'Día de la Constitución (trasladado)', tipo: 'trasladado', activo: true },
  { fechaIso: '2027-12-25', nombre: 'Día de Navidad', tipo: 'inamovible', activo: true },
];

export function crearFeriadosInicialesRD(): FeriadoOperativo[] {
  return FERIADOS_RD_BASE.map((f) => ({ ...f }));
}

function esFechaCalendarioValida(fechaIso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return false;
  const dt = new Date(`${fechaIso}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === fechaIso;
}

/**
 * Obtiene la fecha local actual del dispositivo en formato YYYY-MM-DD.
 */
export function obtenerFechaDispositivoIso(ahora: Date = new Date()): string {
  const year = ahora.getFullYear();
  const month = String(ahora.getMonth() + 1).padStart(2, '0');
  const day = String(ahora.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function esFechaPasada(
  fechaIso: string,
  hoyIso: string = obtenerFechaDispositivoIso()
): boolean {
  if (!esFechaCalendarioValida(fechaIso) || !esFechaCalendarioValida(hoyIso)) {
    return false;
  }
  return fechaIso < hoyIso;
}

export function ajustarFechaNoPasada(
  fechaIso: string,
  hoyIso: string = obtenerFechaDispositivoIso()
): string {
  if (!esFechaCalendarioValida(hoyIso)) return fechaIso;
  if (!esFechaCalendarioValida(fechaIso) || fechaIso < hoyIso) {
    return hoyIso;
  }
  return fechaIso;
}

export function validarFechaNoPasadaAgenda(params: {
  fechaInicio: string;
  fechaFin: string;
  hoyIso?: string;
  modoEdicion?: boolean;
  fechaInicioOriginal?: string;
  fechaFinOriginal?: string;
}): { valido: boolean; error?: string } {
  const hoy = params.hoyIso ?? obtenerFechaDispositivoIso();
  if (!esFechaCalendarioValida(params.fechaInicio) || !esFechaCalendarioValida(params.fechaFin)) {
    return {
      valido: false,
      error: 'Debes indicar fechas válidas para el evento en agenda.',
    };
  }
  if (params.fechaInicio > params.fechaFin) {
    return {
      valido: false,
      error: 'El rango de fechas es inválido (fecha inicio debe ser menor o igual a fecha fin).',
    };
  }

  const inicioEsPasado = params.fechaInicio < hoy;
  const finEsPasado = params.fechaFin < hoy;

  if (!params.modoEdicion) {
    if (inicioEsPasado) {
      return {
        valido: false,
        error: `No se pueden colocar eventos en fechas pasadas. Fecha actual del dispositivo: ${hoy}.`,
      };
    }
    return { valido: true };
  }

  if (inicioEsPasado && params.fechaInicio !== params.fechaInicioOriginal) {
    return {
      valido: false,
      error: `No puedes mover un evento a una fecha pasada (${params.fechaInicio}). Fecha actual del dispositivo: ${hoy}.`,
    };
  }
  if (finEsPasado && params.fechaFin !== params.fechaFinOriginal) {
    return {
      valido: false,
      error: `No puedes fijar una fecha de fin pasada (${params.fechaFin}). Fecha actual del dispositivo: ${hoy}.`,
    };
  }
  return { valido: true };
}

export function extraerFeriadosConfigurados(
  source?: ConfiguracionEmpresa | FeriadoOperativo[] | null
): FeriadoOperativo[] {
  if (!source) return [];
  if (Array.isArray(source)) return source;
  return source.feriados ?? [];
}

export function obtenerFeriadosActivos(
  source?: ConfiguracionEmpresa | FeriadoOperativo[] | null
): FeriadoOperativo[] {
  return extraerFeriadosConfigurados(source)
    .filter((f) => f.activo)
    .sort((a, b) => a.fechaIso.localeCompare(b.fechaIso));
}

export function obtenerFeriadoEnFecha(
  fechaIso: string,
  source?: ConfiguracionEmpresa | FeriadoOperativo[] | null
): FeriadoOperativo | undefined {
  if (!fechaIso) return undefined;
  return extraerFeriadosConfigurados(source).find((f) => f.fechaIso === fechaIso && f.activo);
}

export function esFeriadoNacional(
  fechaIso: string,
  source?: ConfiguracionEmpresa | FeriadoOperativo[] | null
): boolean {
  return Boolean(obtenerFeriadoEnFecha(fechaIso, source));
}

export function obtenerDiasOperativosRango(
  fechaInicio: string,
  fechaFin: string,
  source?: ConfiguracionEmpresa | FeriadoOperativo[] | null,
  maxDias = 365
): string[] {
  if (!esFechaCalendarioValida(fechaInicio) || !esFechaCalendarioValida(fechaFin)) {
    return [];
  }
  if (fechaInicio > fechaFin) return [];

  const feriadosSet = new Set(obtenerFeriadosActivos(source).map((f) => f.fechaIso));
  const start = new Date(`${fechaInicio}T00:00:00Z`);
  const end = new Date(`${fechaFin}T00:00:00Z`);
  const dias: string[] = [];
  const cursor = new Date(start);
  let iteraciones = 0;

  while (cursor <= end && iteraciones < maxDias) {
    const iso = cursor.toISOString().slice(0, 10);
    if (!feriadosSet.has(iso)) {
      dias.push(iso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    iteraciones += 1;
  }

  return dias;
}

export function contarDiasCampoSinFeriados(
  fechaInicio: string,
  fechaFin: string,
  source?: ConfiguracionEmpresa | FeriadoOperativo[] | null
): number {
  if (!esFechaCalendarioValida(fechaInicio) || !esFechaCalendarioValida(fechaFin)) {
    return 0;
  }
  if (fechaInicio > fechaFin) return 0;

  const start = new Date(`${fechaInicio}T00:00:00Z`).getTime();
  const end = new Date(`${fechaFin}T00:00:00Z`).getTime();
  const totalDias = Math.max(1, Math.round((end - start) / 86400000) + 1);

  const feriadosEnRango = new Set(
    obtenerFeriadosActivos(source)
      .filter((f) => f.fechaIso >= fechaInicio && f.fechaIso <= fechaFin)
      .map((f) => f.fechaIso)
  );

  return Math.max(0, totalDias - feriadosEnRango.size);
}

export function validarFeriadoOperativo(
  nuevo: FeriadoOperativo,
  existentes: FeriadoOperativo[],
  fechaOriginal?: string
): { valido: boolean; error?: string } {
  const fecha = nuevo.fechaIso.trim();
  const nombre = nuevo.nombre.trim();

  if (!esFechaCalendarioValida(fecha)) {
    return { valido: false, error: 'La fecha del feriado debe tener formato válido YYYY-MM-DD.' };
  }
  if (!nombre) {
    return { valido: false, error: 'Debes indicar el nombre del feriado operativo.' };
  }
  const duplicado = existentes.some(
    (f) => f.fechaIso === fecha && f.fechaIso !== fechaOriginal
  );
  if (duplicado) {
    return {
      valido: false,
      error: `Ya existe un feriado configurado para la fecha ${fecha}.`,
    };
  }
  return { valido: true };
}
