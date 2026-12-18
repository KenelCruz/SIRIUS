import { describe, expect, it } from 'vitest';
import type { Cliente, Contacto, Empresa, Oportunidad } from '../../types/domain';
import { generarPdfCotizacionOportunidad } from '../../utils/cotizacionPdf';

const EMPRESA_DEMO: Pick<Empresa, 'nombre' | 'rnc' | 'telefono' | 'direccionBase' | 'moneda'> = {
  nombre: 'AIA Services',
  rnc: '1-31-84920-4',
  telefono: '809-555-0100',
  direccionBase: 'Av. 27 de Febrero #340, Santo Domingo',
  moneda: 'RD$',
};

const CLIENTE_DEMO: Cliente = {
  id: 'cli-1',
  empresaId: 'emp-aia',
  nombre: 'Agroindustria del Cibao SRL',
  rnc: '1-30-55555-2',
  contacto: 'Ing. Laura Méndez',
};

const CONTACTO_DEMO: Contacto = {
  id: 'con-1',
  clienteId: 'cli-1',
  nombre: 'Ing. Laura Méndez',
  cargo: 'Directora de Operaciones',
  telefono: '809-555-0188',
  correo: 'laura@agrocibao.do',
  preferenciaContacto: 'correo',
  esPrincipal: true,
  version: 1,
  updatedAt: '2026-11-18T10:00:00Z',
};

const OPORTUNIDAD_DEMO: Oportunidad = {
  id: 'opp-abc12345',
  empresaId: 'emp-aia',
  clienteId: 'cli-1',
  contactoId: 'con-1',
  tipo: 'publica',
  etapa: 'cotizacion_enviada',
  titulo: 'Levantamiento Topográfico y Fotogrametría La Vega',
  servicioCodigo: 'TOPO',
  valorEstimadoRD: 100000,
  responsableUsuarioId: 'usr-admin',
  proximaAccion: 'Confirmar entrega de sobre A/B',
  fechaProximaAccion: '2026-12-01',
  datosLicitacion: {
    entidadConvocante: 'INDRHI',
    numeroProceso: 'INDRHI-CCC-LPN-2026-0014',
    fechaLimiteOfertas: '2026-12-10',
    documentosRequeridos: [],
  },
  version: 1,
  updatedAt: '2026-11-18T10:00:00Z',
};

describe('Cotización formal PDF desde oportunidad CRM', () => {
  it('Genera bytes PDF válidos calculando 18% ITBIS cuando está habilitado', () => {
    const res = generarPdfCotizacionOportunidad({
      oportunidad: OPORTUNIDAD_DEMO,
      empresa: EMPRESA_DEMO,
      cliente: CLIENTE_DEMO,
      contacto: CONTACTO_DEMO,
      responsableNombre: 'Lic. Patricia Vargas',
      serviciosCatalogo: [{ codigo: 'TOPO', nombre: 'Levantamiento Topográfico GNSS' }],
      incluirItbis: true,
      validezDias: 30,
      descargar: false,
    });

    expect(res.subtotalRD).toBe(100000);
    expect(res.itbisRD).toBe(18000);
    expect(res.totalRD).toBe(118000);
    expect(res.fileName).toContain('Cotizacion_COT-');
    expect(res.fileName.endsWith('.pdf')).toBe(true);
    expect(res.bytes.byteLength).toBeGreaterThan(1000);
    // Verifica cabecera PDF (%PDF)
    expect(String.fromCharCode(...res.bytes.slice(0, 4))).toBe('%PDF');
  });

  it('Permite exportar cotización exenta sin ITBIS', () => {
    const res = generarPdfCotizacionOportunidad({
      oportunidad: { ...OPORTUNIDAD_DEMO, tipo: 'privada', datosLicitacion: undefined },
      empresa: EMPRESA_DEMO,
      cliente: CLIENTE_DEMO,
      incluirItbis: false,
      validezDias: 15,
      descargar: false,
    });

    expect(res.subtotalRD).toBe(100000);
    expect(res.itbisRD).toBe(0);
    expect(res.totalRD).toBe(100000);
    expect(res.bytes.byteLength).toBeGreaterThan(1000);
  });
});
