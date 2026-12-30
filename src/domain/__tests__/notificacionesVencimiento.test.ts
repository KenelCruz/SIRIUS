import { describe, expect, it } from 'vitest';
import type { Cliente, Oportunidad, Renta } from '../../types/domain';
import {
  calcularNotificacionesVencimiento,
  filtrarNotificacionesVencimientoActivas,
  formatearEtiquetaPlazoVencimiento,
  marcarNotificacionVencimientoVista,
  posponerNotificacionVencimiento,
  PREFERENCIAS_VENCIMIENTO_DEFAULT,
  reactivarNotificacionVencimiento,
  resumenConteoVencimientos,
  type EstadoNotificacionesVencimiento,
} from '../notificacionesVencimiento';

const clientes: Cliente[] = [
  {
    id: 'cli-1',
    empresaId: 'emp-aia',
    nombre: 'MOPC',
    rnc: '401000001',
    contacto: 'Ing. Pérez',
  },
];

const crearOp = (partial: Partial<Oportunidad>): Oportunidad => ({
  id: 'opp-1',
  empresaId: 'emp-aia',
  clienteId: 'cli-1',
  contactoId: 'cnt-1',
  tipo: 'publica',
  etapa: 'licitacion_en_curso',
  titulo: 'Licitación Vial Higüey',
  valorEstimadoRD: 500000,
  responsableUsuarioId: 'usr-admin',
  proximaAccion: 'Entregar sobres',
  fechaProximaAccion: '2026-12-30',
  version: 1,
  updatedAt: '2026-12-28T10:00:00-04:00',
  ...partial,
});

const crearRenta = (partial: Partial<Renta>): Renta => ({
  id: 'rent-1',
  empresaId: 'emp-aia',
  recursoTipo: 'equipo',
  recursoId: 'eq-1',
  recursoEtiqueta: 'Trimble R12i',
  proveedor: 'TopGeo SRL',
  fechaInicio: '2026-12-20',
  fechaFin: '2026-12-31',
  modalidadTarifa: 'por_dia',
  tarifaRD: 3000,
  cantidadEstimada: 10,
  incluyeItbis: true,
  itbisRD: 5400,
  costoTotalRD: 35400,
  estado: 'activa',
  repartos: [],
  version: 1,
  updatedAt: '2026-12-20T10:00:00-04:00',
  syncStatus: 'synced',
  ...partial,
});

describe('notificacionesVencimiento', () => {
  const hoyIso = '2026-12-30';

  it('detecta y ordena licitaciones, contratos marco y rentas por urgencia', () => {
    const oportunidades: Oportunidad[] = [
      crearOp({
        id: 'opp-lic-prox',
        titulo: 'Licitación en 5 días',
        datosLicitacion: {
          entidadConvocante: 'MOPC',
          numeroProceso: 'MOPC-001',
          fechaLimiteOfertas: '2027-01-04',
          documentosRequeridos: [
            { nombre: 'Garantía', entregado: false },
            { nombre: 'DGII', entregado: true },
          ],
        },
      }),
      crearOp({
        id: 'opp-lic-crit',
        titulo: 'Licitación mañana',
        datosLicitacion: {
          entidadConvocante: 'APORDOM',
          numeroProceso: 'APORDOM-002',
          fechaLimiteOfertas: '2026-12-31',
          documentosRequeridos: [],
        },
      }),
      crearOp({
        id: 'opp-ctr-venc',
        tipo: 'privada',
        etapa: 'ganada',
        titulo: 'Hacienda Macorís',
        contratoFirmado: {
          fechaFirma: '2026-12-10',
          documentoAdjunto: 'Contrato_Macoris.pdf',
          plazoFormalizarCotizacionDias: 15,
        },
      }),
      crearOp({
        id: 'opp-cerrada',
        etapa: 'perdida',
        titulo: 'Descartada',
        datosLicitacion: {
          entidadConvocante: 'N/A',
          numeroProceso: 'X-99',
          fechaLimiteOfertas: '2026-12-25',
          documentosRequeridos: [],
        },
      }),
    ];

    const rentas: Renta[] = [
      crearRenta({ id: 'rent-prox', fechaFin: '2027-01-05' }),
      crearRenta({ id: 'rent-devuelta', fechaFin: '2026-12-29', fechaDevolucion: '2026-12-29' }),
    ];

    const { items } = calcularNotificacionesVencimiento({
      empresaId: 'emp-aia',
      oportunidades,
      clientes,
      rentas,
      hoyIso,
      ventanaDiasOverride: 10,
    });

    expect(items).toHaveLength(4);
    expect(items[0].id).toBe('venc-ctr-form-opp-ctr-venc');
    expect(items[0].urgencia).toBe('vencido');
    expect(items[0].etiquetaPlazo).toBe('Venció hace 5d');

    expect(items[1].id).toBe('venc-lic-opp-lic-crit');
    expect(items[1].urgencia).toBe('critico');
    expect(items[1].etiquetaPlazo).toBe('Vence mañana');

    expect(items[2].id).toBe('venc-lic-opp-lic-prox');
    expect(items[2].urgencia).toBe('proximo');
    expect(items[2].documentosPendientes).toBe(1);

    expect(items[3].id).toBe('venc-renta-rent-prox');
    expect(items[3].categoria).toBe('contrato_renta');

    const resumen = resumenConteoVencimientos(items);
    expect(resumen).toEqual({
      vencidos: 1,
      criticos: 1,
      proximos: 2,
      licitaciones: 2,
      contratos: 2,
      total: 4,
    });
  });

  it('soporta posponer, reactivar y marcar como vista cambiando si resurge por nueva fecha', () => {
    const oportunidades: Oportunidad[] = [
      crearOp({
        id: 'opp-1',
        datosLicitacion: {
          entidadConvocante: 'MOPC',
          numeroProceso: 'PROC-1',
          fechaLimiteOfertas: '2026-12-31',
          documentosRequeridos: [],
        },
      }),
    ];

    const { items } = calcularNotificacionesVencimiento({
      empresaId: 'emp-aia',
      oportunidades,
      clientes,
      hoyIso,
    });
    const clave = items[0].claveDedupe;

    let estado: EstadoNotificacionesVencimiento = {
      vistasClaves: [],
      pospuestasHasta: {},
      preferencias: { ...PREFERENCIAS_VENCIMIENTO_DEFAULT },
    };

    // Inicialmente aparece como urgente no vista
    expect(filtrarNotificacionesVencimientoActivas(items, estado, hoyIso).urgentesNoVistos).toHaveLength(1);

    // Posponer 2 días lo oculta de activos hoy, pero resurge en 2 días
    estado = posponerNotificacionVencimiento(estado, clave, 2, hoyIso);
    expect(filtrarNotificacionesVencimientoActivas(items, estado, hoyIso).activos).toHaveLength(0);
    expect(filtrarNotificacionesVencimientoActivas(items, estado, hoyIso).pospuestos).toHaveLength(1);
    expect(filtrarNotificacionesVencimientoActivas(items, estado, '2027-01-01').activos).toHaveLength(1);

    // Reactivar y marcar vista
    estado = reactivarNotificacionVencimiento(estado, clave);
    expect(filtrarNotificacionesVencimientoActivas(items, estado, hoyIso).activos).toHaveLength(1);

    estado = marcarNotificacionVencimientoVista(estado, clave);
    expect(filtrarNotificacionesVencimientoActivas(items, estado, hoyIso).urgentesNoVistos).toHaveLength(0);

    // Si cambia la fecha límite, la clave dedupe cambia y vuelve a notificarse
    const reprogramada = calcularNotificacionesVencimiento({
      empresaId: 'emp-aia',
      oportunidades: [
        crearOp({
          id: 'opp-1',
          datosLicitacion: {
            entidadConvocante: 'MOPC',
            numeroProceso: 'PROC-1',
            fechaLimiteOfertas: '2026-12-30',
            documentosRequeridos: [],
          },
        }),
      ],
      clientes,
      hoyIso,
    }).items;
    expect(filtrarNotificacionesVencimientoActivas(reprogramada, estado, hoyIso).urgentesNoVistos).toHaveLength(1);
  });

  it('formatea etiquetas de plazo en español claro', () => {
    expect(formatearEtiquetaPlazoVencimiento(-3)).toBe('Venció hace 3d');
    expect(formatearEtiquetaPlazoVencimiento(-1)).toBe('Venció ayer');
    expect(formatearEtiquetaPlazoVencimiento(0)).toBe('Vence hoy');
    expect(formatearEtiquetaPlazoVencimiento(1)).toBe('Vence mañana');
    expect(formatearEtiquetaPlazoVencimiento(7)).toBe('En 7d');
  });
});
