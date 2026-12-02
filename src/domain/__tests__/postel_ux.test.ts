import { describe, expect, it } from 'vitest';
import {
  coincideBusquedaFlexible,
  limpiarTextoMontoInput,
  normalizarCodigoContrato,
  normalizarRncFlexible,
  normalizarTextoBusqueda,
  parseMontoFlexible,
} from '../../utils/postel';

describe('Utilidades UX Postel (postel.ts)', () => {
  it('normaliza textos con acentos, diacríticos y espacios múltiples', () => {
    expect(normalizarTextoBusqueda('  Bávaro —   San Cristóbal  ')).toBe('bavaro — san cristobal');
    expect(normalizarTextoBusqueda('Ing. Carlos   Méndez')).toBe('ing. carlos mendez');
  });

  it('realiza búsqueda flexible insensible a acentos y multi-token', () => {
    expect(coincideBusquedaFlexible('Parcela Bávaro Norte', 'bavaro norte')).toBe(true);
    expect(coincideBusquedaFlexible('Deslinde Sánchez Ramírez', 'sanchez ramirez')).toBe(true);
    expect(coincideBusquedaFlexible('Estación Texaco Las Américas', 'texaco americas')).toBe(true);
    expect(coincideBusquedaFlexible('Estación Texaco', 'shell')).toBe(false);
    expect(coincideBusquedaFlexible(undefined, '')).toBe(true);
    expect(coincideBusquedaFlexible(undefined, 'algo')).toBe(false);
  });

  it('interpreta montos flexibles con símbolos de moneda y separadores', () => {
    expect(parseMontoFlexible('RD$ 150,000.50')).toBe(150000.5);
    expect(parseMontoFlexible('$150 000')).toBe(150000);
    expect(parseMontoFlexible('450,50')).toBe(450.5);
    expect(parseMontoFlexible('150.000,75')).toBe(150000.75);
    expect(parseMontoFlexible('')).toBe(0);
    expect(parseMontoFlexible(-20)).toBe(0);
  });

  it('limpia entrada de texto monetario preservando escritura decimal natural', () => {
    expect(limpiarTextoMontoInput('RD$ 12,500.75')).toBe('12500.75');
    expect(limpiarTextoMontoInput('$ 8,400')).toBe('8400');
    expect(limpiarTextoMontoInput('450,50')).toBe('450.50');
    expect(limpiarTextoMontoInput('')).toBe('');
  });

  it('normaliza códigos de contrato y RNC flexibles', () => {
    expect(normalizarCodigoContrato('  sir 2026   09  ')).toBe('SIR-2026-09');
    expect(normalizarRncFlexible('  1-31 00452-1  ')).toBe('1-3100452-1');
  });
});
