import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cargarEventosPushCampo,
  cargarPreferenciasPushCampo,
  crearEventoCampoPush,
  eventoCampoLeidoPor,
  formatearEtiquetaGeocercaPush,
  guardarPreferenciasPushCampo,
  limpiarEventosPushCampo,
  mapEventoCampoPushAAlertaOperativa,
  marcarEventoCampoLeido,
  marcarTodosEventosCampoLeidos,
  MAX_EVENTOS_PUSH_CAMPO,
  obtenerEventosCampoNoLeidos,
  registrarEventoCampoPush,
} from '../pushCampo';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('pushCampo domain utilities', () => {
  const empresaId = 'emp-test-01';

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    limpiarEventosPushCampo(empresaId);
    vi.unstubAllGlobals();
  });

  it('crea eventos de inicio y cierre de campo con metadatos de geocerca', () => {
    const inicio = crearEventoCampoPush({
      empresaId,
      tipo: 'inicio_campo',
      rutaId: 'ruta-1',
      codigoParcela: 'PAR-402',
      rutaNombre: 'Finca Las Colinas',
      proyectoId: 'proy-1',
      proyectoNombre: 'Deslinde Norte',
      servicioId: 'srv-1',
      servicioNombre: 'Levantamiento GNSS',
      tecnicoUsuarioId: 'usr-tec-1',
      tecnicoNombre: 'Carlos Méndez',
      checkInOut: {
        lat: 18.48,
        lon: -69.93,
        easting: 401200,
        northing: 2043500,
        zone: '19Q',
        distanciaBordeM: 0,
        dentroPoligono: true,
        estadoGeocerca: 'en_parcela',
        capturadoEnIso: '2026-12-11T10:00:00.000Z',
        capturadoEnAST: '11/12/2026 06:00:00 AST',
      },
      now: new Date('2026-12-11T10:00:00.000Z'),
    });

    expect(inicio.id).toMatch(/^push-campo-inicio_campo-/);
    expect(inicio.estadoGeocerca).toBe('en_parcela');
    expect(inicio.distanciaParcelaM).toBe(0);
    expect(inicio.fechaIso).toBe('2026-12-11');
    expect(inicio.leidoPorUsuarioIds).toEqual([]);

    const cierre = crearEventoCampoPush({
      empresaId,
      tipo: 'cierre_campo',
      rutaId: 'ruta-1',
      codigoParcela: 'PAR-402',
      rutaNombre: 'Finca Las Colinas',
      proyectoId: 'proy-1',
      proyectoNombre: 'Deslinde Norte',
      servicioId: 'srv-1',
      servicioNombre: 'Levantamiento GNSS',
      tecnicoUsuarioId: 'usr-tec-1',
      tecnicoNombre: 'Carlos Méndez',
      simulado: true,
      now: new Date('2026-12-11T15:30:00.000Z'),
    });

    expect(cierre.tipo).toBe('cierre_campo');
    expect(cierre.simulado).toBe(true);
  });

  it('persiste, ordena descendentemente y acota eventos al máximo permitido', () => {
    for (let i = 0; i < MAX_EVENTOS_PUSH_CAMPO + 5; i++) {
      const fecha = new Date(Date.UTC(2026, 11, 1, 8, i, 0));
      const ev = crearEventoCampoPush({
        empresaId,
        tipo: i % 2 === 0 ? 'inicio_campo' : 'cierre_campo',
        rutaId: `ruta-${i}`,
        codigoParcela: `PAR-${i}`,
        rutaNombre: `Ruta ${i}`,
        proyectoId: 'proy-1',
        proyectoNombre: 'Proyecto Demo',
        servicioId: `srv-${i}`,
        servicioNombre: 'Topografía',
        tecnicoUsuarioId: 'usr-tec-1',
        tecnicoNombre: 'Técnico Prueba',
        now: fecha,
      });
      registrarEventoCampoPush(ev);
    }

    const cargados = cargarEventosPushCampo(empresaId);
    expect(cargados).toHaveLength(MAX_EVENTOS_PUSH_CAMPO);
    expect(cargados[0].codigoParcela).toBe(`PAR-${MAX_EVENTOS_PUSH_CAMPO + 4}`);
  });

  it('gestiona estado de lectura por usuario y marca todos como vistos', () => {
    const ev1 = crearEventoCampoPush({
      empresaId,
      tipo: 'inicio_campo',
      rutaId: 'r-1',
      codigoParcela: 'PAR-01',
      rutaNombre: 'Parcela 01',
      proyectoId: 'p-1',
      proyectoNombre: 'P1',
      servicioId: 's-1',
      servicioNombre: 'Deslinde',
      tecnicoUsuarioId: 'usr-tec',
      tecnicoNombre: 'Luis',
      now: new Date('2026-12-11T11:00:00.000Z'),
    });
    const ev2 = crearEventoCampoPush({
      empresaId,
      tipo: 'cierre_campo',
      rutaId: 'r-2',
      codigoParcela: 'PAR-02',
      rutaNombre: 'Parcela 02',
      proyectoId: 'p-1',
      proyectoNombre: 'P1',
      servicioId: 's-2',
      servicioNombre: 'Plano',
      tecnicoUsuarioId: 'usr-tec',
      tecnicoNombre: 'Luis',
      now: new Date('2026-12-11T12:00:00.000Z'),
    });

    registrarEventoCampoPush(ev1);
    registrarEventoCampoPush(ev2);

    expect(obtenerEventosCampoNoLeidos(cargarEventosPushCampo(empresaId), 'usr-admin')).toHaveLength(2);
    expect(eventoCampoLeidoPor(ev1, 'usr-admin')).toBe(false);

    const trasUno = marcarEventoCampoLeido(empresaId, ev1.id, 'usr-admin');
    expect(obtenerEventosCampoNoLeidos(trasUno, 'usr-admin')).toHaveLength(1);
    expect(obtenerEventosCampoNoLeidos(trasUno, 'usr-coord')).toHaveLength(2);

    const trasTodos = marcarTodosEventosCampoLeidos(empresaId, 'usr-admin');
    expect(obtenerEventosCampoNoLeidos(trasTodos, 'usr-admin')).toHaveLength(0);
  });

  it('formatea geocerca y convierte eventos push en AlertaOperativa', () => {
    expect(formatearEtiquetaGeocercaPush('en_parcela', 0)).toBe('En parcela');
    expect(formatearEtiquetaGeocercaPush('cerca_parcela', 240)).toBe('Cerca de parcela · 240 m');
    expect(formatearEtiquetaGeocercaPush('fuera_rango', 1500)).toBe('Fuera de geocerca · 1.50 km');
    expect(formatearEtiquetaGeocercaPush(undefined)).toBeNull();

    const ev = crearEventoCampoPush({
      empresaId,
      tipo: 'cierre_campo',
      rutaId: 'ruta-xyz',
      codigoParcela: 'PAR-777',
      rutaNombre: 'Polígono Sur',
      proyectoId: 'proy-9',
      proyectoNombre: 'Catastro Sur',
      servicioId: 'srv-9',
      servicioNombre: 'Levantamiento Dron',
      tecnicoUsuarioId: 'usr-tec-2',
      tecnicoNombre: 'Ana Peña',
      checkInOut: {
        lat: 18.4,
        lon: -69.9,
        easting: 402000,
        northing: 2041000,
        zone: '19Q',
        distanciaBordeM: 180,
        dentroPoligono: false,
        estadoGeocerca: 'cerca_parcela',
        capturadoEnIso: '2026-12-11T16:00:00.000Z',
        capturadoEnAST: '11/12/2026 12:00:00 AST',
      },
      simulado: true,
      now: new Date('2026-12-11T16:00:00.000Z'),
    });

    const alerta = mapEventoCampoPushAAlertaOperativa(ev, 'admin');
    expect(alerta.moduloEtiqueta).toBe('Campo en vivo');
    expect(alerta.titulo).toContain('PAR-777');
    expect(alerta.detalle).toContain('Ana Peña');
    expect(alerta.detalle).toContain('Cerca de parcela · 180 m');
    expect(alerta.detalle).toContain('Simulación');
    expect(alerta.tabDestinoAdmin).toBe('proyectos');
    expect(alerta.tabDestinoTecnico).toBe('ruta_detalle');
    expect(alerta.entidadId).toBe('ruta-xyz');
  });

  it('guarda y recupera preferencias de alertas push por usuario', () => {
    expect(cargarPreferenciasPushCampo('usr-pref')).toEqual({
      sonidoActivo: true,
      notificacionBrowserActiva: false,
    });

    guardarPreferenciasPushCampo('usr-pref', {
      sonidoActivo: false,
      notificacionBrowserActiva: true,
    });

    expect(cargarPreferenciasPushCampo('usr-pref')).toEqual({
      sonidoActivo: false,
      notificacionBrowserActiva: true,
    });
  });
});
