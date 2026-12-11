import { describe, expect, it } from 'vitest';
import {
  ajustarFechaNoPasada,
  esFechaPasada,
  obtenerFechaDispositivoIso,
  validarFechaNoPasadaAgenda,
} from '../index';

describe('Fecha del dispositivo y bloqueo de fechas pasadas en Agenda', () => {
  it('1. obtenerFechaDispositivoIso usa la fecha local del calendario del dispositivo', () => {
    const finDeDiaLocal = new Date(2026, 11, 11, 23, 45, 0);
    expect(obtenerFechaDispositivoIso(finDeDiaLocal)).toBe('2026-12-11');

    const inicioDeDiaLocal = new Date(2026, 0, 5, 0, 5, 0);
    expect(obtenerFechaDispositivoIso(inicioDeDiaLocal)).toBe('2026-01-05');
  });

  it('2. esFechaPasada y ajustarFechaNoPasada detectan y corrigen fechas anteriores a hoy', () => {
    const hoy = '2026-12-11';

    expect(esFechaPasada('2026-12-10', hoy)).toBe(true);
    expect(esFechaPasada('2026-12-11', hoy)).toBe(false);
    expect(esFechaPasada('2026-12-12', hoy)).toBe(false);
    expect(esFechaPasada('invalida', hoy)).toBe(false);

    expect(ajustarFechaNoPasada('2026-11-01', hoy)).toBe('2026-12-11');
    expect(ajustarFechaNoPasada('2026-12-11', hoy)).toBe('2026-12-11');
    expect(ajustarFechaNoPasada('2026-12-20', hoy)).toBe('2026-12-20');
    expect(ajustarFechaNoPasada('2026-02-30', hoy)).toBe('2026-12-11');
  });

  it('3. validarFechaNoPasadaAgenda bloquea colocar nuevos eventos en fechas pasadas', () => {
    const hoy = '2026-12-11';

    const pasado = validarFechaNoPasadaAgenda({
      fechaInicio: '2026-12-10',
      fechaFin: '2026-12-12',
      hoyIso: hoy,
    });
    expect(pasado.valido).toBe(false);
    expect(pasado.error).toContain('fechas pasadas');
    expect(pasado.error).toContain(hoy);

    const hoyValido = validarFechaNoPasadaAgenda({
      fechaInicio: '2026-12-11',
      fechaFin: '2026-12-11',
      hoyIso: hoy,
    });
    expect(hoyValido.valido).toBe(true);

    const futuroValido = validarFechaNoPasadaAgenda({
      fechaInicio: '2026-12-15',
      fechaFin: '2026-12-17',
      hoyIso: hoy,
    });
    expect(futuroValido.valido).toBe(true);

    const rangoInvertido = validarFechaNoPasadaAgenda({
      fechaInicio: '2026-12-16',
      fechaFin: '2026-12-14',
      hoyIso: hoy,
    });
    expect(rangoInvertido.valido).toBe(false);
  });

  it('4. En modo edición permite conservar fechaInicio original en curso pero bloquea mover a fecha pasada', () => {
    const hoy = '2026-12-11';

    // Asignación que inició el día 9 y termina el 13: permitir extender/guardar si conserva su inicio original
    const conservarInicioEnCurso = validarFechaNoPasadaAgenda({
      fechaInicio: '2026-12-09',
      fechaFin: '2026-12-13',
      hoyIso: hoy,
      modoEdicion: true,
      fechaInicioOriginal: '2026-12-09',
      fechaFinOriginal: '2026-12-12',
    });
    expect(conservarInicioEnCurso.valido).toBe(true);

    // Bloquea mover fechaInicio a una fecha pasada distinta
    const moverAPasado = validarFechaNoPasadaAgenda({
      fechaInicio: '2026-12-08',
      fechaFin: '2026-12-12',
      hoyIso: hoy,
      modoEdicion: true,
      fechaInicioOriginal: '2026-12-09',
      fechaFinOriginal: '2026-12-12',
    });
    expect(moverAPasado.valido).toBe(false);

    // Bloquea fijar una nueva fechaFin pasada
    const finPasado = validarFechaNoPasadaAgenda({
      fechaInicio: '2026-12-09',
      fechaFin: '2026-12-10',
      hoyIso: hoy,
      modoEdicion: true,
      fechaInicioOriginal: '2026-12-09',
      fechaFinOriginal: '2026-12-12',
    });
    expect(finPasado.valido).toBe(false);
  });
});
