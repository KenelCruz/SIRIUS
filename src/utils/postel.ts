/**
 * Utilidades de entrada tolerante (Ley de Postel):
 * Acepta variaciones humanas reales (acentos, mayúsculas, símbolos de moneda,
 * comas de miles, espacios extra o guiones opcionales) y entrega datos limpios.
 */

export function normalizarTextoBusqueda(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function coincideBusquedaFlexible(
  objetivo: string | undefined | null,
  consulta: string
): boolean {
  const q = normalizarTextoBusqueda(consulta);
  if (!q) return true;
  const target = normalizarTextoBusqueda(objetivo ?? '');
  if (!target) return false;
  const tokens = q.split(' ').filter(Boolean);
  return tokens.every((tok) => target.includes(tok));
}

/**
 * Interpreta montos financieros escritos con prefijos ("RD$ 150,000.50", "$150 000", "450,50")
 * y devuelve un número finito no negativo.
 */
export function parseMontoFlexible(valor: string | number): number {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? Math.max(0, valor) : 0;
  }
  const cleaned = valor
    .replace(/(?:rd\$|\$|usd|dop|€)/gi, '')
    .replace(/\s+/g, '')
    .replace(/[^\d.,-]/g, '');

  if (!cleaned) return 0;

  let normalized = cleaned;
  const hasComma = normalized.includes(',');
  const hasDot = normalized.includes('.');

  if (hasComma && hasDot) {
    // Si la coma va antes que el punto (ej. 150,000.50), las comas son miles.
    if (normalized.lastIndexOf(',') < normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/,/g, '');
    } else {
      // Formato europeo 150.000,50
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    }
  } else if (hasComma && !hasDot) {
    const parts = normalized.split(',');
    // Un solo separador con 1-2 decimales -> decimal (ej. 450,50); resto -> miles (ej. 150,000)
    if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, parsed);
}

/**
 * Limpia un texto ingresado en un campo monetario conservando la edición natural
 * mientras elimina prefijos de moneda, espacios y comas de miles.
 */
export function limpiarTextoMontoInput(raw: string): string {
  const sinMoneda = raw
    .replace(/(?:rd\$|\$|usd|dop|€)/gi, '')
    .replace(/\s+/g, '');
  if (!sinMoneda) return '';

  // Si ya trae punto decimal, eliminamos comas de miles y dejamos un solo punto
  if (sinMoneda.includes('.')) {
    const sinComas = sinMoneda.replace(/,/g, '').replace(/[^\d.]/g, '');
    const [entero, ...resto] = sinComas.split('.');
    return resto.length > 0 ? `${entero}.${resto.join('')}` : entero;
  }

  // Si trae coma de miles (p.ej. 150,000), quitamos comas; si es 450,50 la pasamos a punto
  if (sinMoneda.includes(',')) {
    const parts = sinMoneda.replace(/[^\d,]/g, '').split(',');
    if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
      return `${parts[0]}.${parts[1]}`;
    }
    return parts.join('');
  }

  return sinMoneda.replace(/[^\d.]/g, '');
}

export function normalizarCodigoContrato(raw: string): string {
  return raw.trim().replace(/\s+/g, '-').toUpperCase();
}

export function normalizarRncFlexible(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}
