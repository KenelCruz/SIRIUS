import { describe, expect, it } from 'vitest';
import {
  esAccionPermitidaParaRol,
  obtenerSugerenciasIniciales,
  sanitizarCategoriaViatico,
  sanitizarTipoOportunidad,
} from '../asistenteSirius';

describe('asistenteSirius', () => {
  it('restringe acciones administrativas y comerciales según el rol activo', () => {
    expect(
      esAccionPermitidaParaRol('navegar_modulo', 'tecnico', { modulo: 'rutas_tecnico' }).permitida
    ).toBe(true);
    expect(
      esAccionPermitidaParaRol('navegar_modulo', 'tecnico', { modulo: 'configuracion' }).permitida
    ).toBe(false);
    expect(
      esAccionPermitidaParaRol('crear_oportunidad_rapida', 'tecnico').permitida
    ).toBe(false);
    expect(
      esAccionPermitidaParaRol('registrar_viatico_rapido', 'tecnico').permitida
    ).toBe(true);

    expect(
      esAccionPermitidaParaRol('navegar_modulo', 'coordinador', { modulo: 'comercial' }).permitida
    ).toBe(true);
    expect(
      esAccionPermitidaParaRol('navegar_modulo', 'coordinador', { modulo: 'configuracion' }).permitida
    ).toBe(true);
    expect(
      esAccionPermitidaParaRol('abrir_asistente_onboarding', 'coordinador').permitida
    ).toBe(false);

    expect(
      esAccionPermitidaParaRol('navegar_modulo', 'admin', { modulo: 'configuracion' }).permitida
    ).toBe(true);
    expect(
      esAccionPermitidaParaRol('abrir_asistente_onboarding', 'admin').permitida
    ).toBe(true);
    expect(
      esAccionPermitidaParaRol('crear_cliente_rapido', 'admin').permitida
    ).toBe(true);
  });

  it('sanitiza categorías de viáticos y tipos de oportunidad en español', () => {
    expect(sanitizarCategoriaViatico('gasolina premium')).toBe('Combustible');
    expect(sanitizarCategoriaViatico('almuerzo brigada')).toBe('Dieta');
    expect(sanitizarCategoriaViatico('hotel santiago')).toBe('Hospedaje');
    expect(sanitizarCategoriaViatico('peaje autovia')).toBe('Peaje');
    expect(sanitizarCategoriaViatico('estacas y pintura')).toBe('Materiales');
    expect(sanitizarCategoriaViatico('miscelaneo')).toBe('Otro');

    expect(sanitizarTipoOportunidad('publica')).toBe('publica');
    expect(sanitizarTipoOportunidad('PUBLICA')).toBe('publica');
    expect(sanitizarTipoOportunidad('privada')).toBe('privada');
    expect(sanitizarTipoOportunidad('desconocida')).toBe('privada');
  });

  it('ofrece sugerencias iniciales adaptadas al rol', () => {
    const sugTec = obtenerSugerenciasIniciales('tecnico');
    const sugAdmin = obtenerSugerenciasIniciales('admin');
    expect(sugTec.length).toBeGreaterThanOrEqual(3);
    expect(sugAdmin.length).toBeGreaterThanOrEqual(3);
    expect(sugTec.some((s) => s.toLowerCase().includes('rutas'))).toBe(true);
    expect(sugAdmin.some((s) => s.toLowerCase().includes('licitaciones'))).toBe(true);
  });
});
