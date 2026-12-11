import { describe, expect, it } from 'vitest';
import type { Ruta, Viatico } from '../../types/domain';
import {
  filtrarProyectoPorRangoFechas,
  filtrarProyectosPorEstados,
  validarRangoFechasOperacion,
} from '../estados';
import {
  calcularRangoFechaPreset,
  filtrarViaticosConCriterios,
} from '../viaticos';

const makeViatico = (
  id: string,
  fechaIso: string,
  estadoAprobacion: Viatico['estadoAprobacion'],
  categoria: Viatico['categoria'] = 'Combustible'
): Viatico => ({
  id,
  empresaId: 'emp-1',
  creadoPorUsuarioId: 'usr-1',
  creadoPorNombre: 'Técnico Prueba',
  fechaIso,
  timestampAST: `${fechaIso} 10:00:00 AST`,
  categoria,
  comercio: `Comercio ${id}`,
  montoRD: 1500,
  itbisRD: 0,
  metodo: 'Manual',
  estadoAprobacion,
  repartos: [{ proyectoId: 'proy-1', montoRD: 1500 }],
  version: 1,
  updatedAt: `${fechaIso}T14:00:00.000Z`,
  syncStatus: 'synced',
});

describe('Filtros operativos de rango de fechas y multi-selección de estados', () => {
  it('calcula correctamente los atajos de rango de fechas', () => {
    expect(calcularRangoFechaPreset('hoy', '2026-03-15')).toEqual({
      fechaDesde: '2026-03-15',
      fechaHasta: '2026-03-15',
    });
    expect(calcularRangoFechaPreset('ultimos_7', '2026-03-15')).toEqual({
      fechaDesde: '2026-03-09',
      fechaHasta: '2026-03-15',
    });
    expect(calcularRangoFechaPreset('ultimos_30', '2026-03-15')).toEqual({
      fechaDesde: '2026-02-14',
      fechaHasta: '2026-03-15',
    });
    expect(calcularRangoFechaPreset('este_mes', '2026-03-15')).toEqual({
      fechaDesde: '2026-03-01',
      fechaHasta: '2026-03-15',
    });
    expect(calcularRangoFechaPreset('mes_anterior', '2026-03-15')).toEqual({
      fechaDesde: '2026-02-01',
      fechaHasta: '2026-02-28',
    });
  });

  it('filtra viáticos por rango de fechas y múltiples estados simultáneos', () => {
    const lista: Viatico[] = [
      makeViatico('v1', '2026-11-01', 'aprobado', 'Combustible'),
      makeViatico('v2', '2026-11-10', 'pendiente', 'Dieta'),
      makeViatico('v3', '2026-11-12', 'rechazado', 'Peaje'),
      makeViatico('v4', '2026-11-14', 'aprobado', 'Dieta'),
      makeViatico('v5', '2026-11-25', 'pendiente', 'Hospedaje'),
    ];

    const multi = filtrarViaticosConCriterios(lista, {
      fechaDesde: '2026-11-05',
      fechaHasta: '2026-11-20',
      estados: ['pendiente', 'rechazado'],
    });
    expect(multi.map((v) => v.id)).toEqual(['v2', 'v3']);

    const todosSiVacio = filtrarViaticosConCriterios(lista, {
      fechaDesde: '2026-11-05',
      fechaHasta: '2026-11-20',
      estados: [],
    });
    expect(todosSiVacio.map((v) => v.id)).toEqual(['v2', 'v3', 'v4']);
  });

  it('valida rangos de fecha operativos', () => {
    expect(validarRangoFechasOperacion('', '')).toEqual({ valido: true });
    expect(validarRangoFechasOperacion('2026-11-01', '2026-11-10')).toEqual({ valido: true });
    expect(validarRangoFechasOperacion('2026-11-15', '2026-11-10').valido).toBe(false);
    expect(validarRangoFechasOperacion('15/11/2026', '2026-11-20').valido).toBe(false);
  });

  it('filtra proyectos por rango de fechas considerando creación y rutas previstas', () => {
    const proyecto = { fechaCreacion: '2026-10-05' };
    const rutas: Array<Pick<Ruta, 'fechaPrevista' | 'estado'>> = [
      { fechaPrevista: '2026-11-12', estado: 'activa' },
      { fechaPrevista: '2026-12-01', estado: 'cancelada' },
    ];

    expect(filtrarProyectoPorRangoFechas(proyecto, rutas, '', '')).toBe(true);
    expect(filtrarProyectoPorRangoFechas(proyecto, rutas, '2026-10-01', '2026-10-10')).toBe(true);
    expect(filtrarProyectoPorRangoFechas(proyecto, rutas, '2026-11-10', '2026-11-15')).toBe(true);
    expect(filtrarProyectoPorRangoFechas(proyecto, rutas, '2026-11-28', '2026-12-05')).toBe(false);
    expect(filtrarProyectoPorRangoFechas(proyecto, rutas, '2026-11-20', '2026-11-10')).toBe(false);
  });

  it('filtra proyectos por múltiples estados seleccionados', () => {
    expect(filtrarProyectosPorEstados('en_campo', [])).toBe(true);
    expect(filtrarProyectosPorEstados('en_campo', ['programado', 'en_campo'])).toBe(true);
    expect(filtrarProyectosPorEstados('cobrado', ['programado', 'en_campo'])).toBe(false);
  });
});
