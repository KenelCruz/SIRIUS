import { describe, expect, it, vi } from 'vitest';
import {
  AVISO_USO_NO_COMERCIAL_GEE,
  crearConfiguracionInicialEmpresa,
  evaluarLimiteDiario,
  interpretarNdvi,
  obtenerConfiguracionSateliteVigente,
  puedeEditarConfiguracion,
  puedeVerSeccionConfiguracion,
  resolverEstadoSatelite,
  validarNuevaVigenciaSatelite,
  validarRangoFechasNdvi,
} from '../index';
import {
  ejecutarNdviConEarthEngine,
  MENSAJE_SATELITE_DESHABILITADO,
  procesarSolicitudNdvi,
  resolverCredencialesEarthEngine,
} from '../../server/sateliteNdviService';
import { solicitarCalculoNdviServidor } from '../../services/sateliteService';
import type { ConfiguracionSateliteVersion, Ruta } from '../../types/domain';

const POLIGONO_PRUEBA = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-69.94, 18.48],
      [-69.93, 18.48],
      [-69.93, 18.49],
      [-69.94, 18.49],
      [-69.94, 18.48],
    ],
  ],
};

const RUTA_PRUEBA: Pick<Ruta, 'id' | 'codigoParcela' | 'nombre' | 'features'> = {
  id: 'ruta-prueba-1',
  codigoParcela: 'PARC-NDVI-01',
  nombre: 'Finca Piloto La Vega',
  features: [
    {
      id: 'feat-1',
      name: 'Polígono principal',
      geometryType: 'Polygon',
      points: [
        { lat: 18.48, lon: -69.94, easting: 0, northing: 0, elev: 40, zone: '19N' },
        { lat: 18.48, lon: -69.93, easting: 0, northing: 0, elev: 40, zone: '19N' },
        { lat: 18.49, lon: -69.93, easting: 0, northing: 0, elev: 40, zone: '19N' },
        { lat: 18.49, lon: -69.94, easting: 0, northing: 0, elev: 40, zone: '19N' },
      ],
      areaM2: 1200000,
      perimeterM: 4400,
    },
  ],
};

describe('Lógica pura satelital NDVI (src/domain/satelite.ts)', () => {
  it('validarRangoFechasNdvi acepta rangos válidos hasta 180 días exactos y mismo día', () => {
    const mismoDia = validarRangoFechasNdvi({
      fechaInicio: '2026-06-15',
      fechaFin: '2026-06-15',
      hoyIso: '2026-06-20',
    });
    expect(mismoDia.valido).toBe(true);
    expect(mismoDia.dias).toBe(0);

    const limiteExacto = validarRangoFechasNdvi({
      fechaInicio: '2026-01-01',
      fechaFin: '2026-06-30',
      hoyIso: '2026-07-01',
    });
    expect(limiteExacto.valido).toBe(true);
    expect(limiteExacto.dias).toBe(180);
  });

  it('validarRangoFechasNdvi rechaza rangos invertidos, mayores a 180 días, futuros e inválidos', () => {
    const invertido = validarRangoFechasNdvi({
      fechaInicio: '2026-06-15',
      fechaFin: '2026-06-01',
      hoyIso: '2026-06-20',
    });
    expect(invertido.valido).toBe(false);
    expect(invertido.error).toContain('invertido');

    const mayor180 = validarRangoFechasNdvi({
      fechaInicio: '2026-01-01',
      fechaFin: '2026-07-01',
      hoyIso: '2026-07-10',
    });
    expect(mayor180.valido).toBe(false);
    expect(mayor180.dias).toBe(181);
    expect(mayor180.error).toContain('180');

    const futuroFin = validarRangoFechasNdvi({
      fechaInicio: '2026-06-01',
      fechaFin: '2026-06-21',
      hoyIso: '2026-06-20',
    });
    expect(futuroFin.valido).toBe(false);
    expect(futuroFin.error).toContain('futuras');

    const formatoMalo = validarRangoFechasNdvi({
      fechaInicio: '2026-02-30',
      fechaFin: '2026-06-20',
      hoyIso: '2026-06-20',
    });
    expect(formatoMalo.valido).toBe(false);
  });

  it('interpretarNdvi clasifica correctamente suelo desnudo, vegetación escasa y densa incluyendo bordes exactos', () => {
    expect(interpretarNdvi(-0.12).clasificacion).toBe('suelo_desnudo');
    expect(interpretarNdvi(0.1999).clasificacion).toBe('suelo_desnudo');

    // Bordes exactos 0.2 y 0.5 pertenecen a vegetación escasa
    const bordeInferior = interpretarNdvi(0.2);
    expect(bordeInferior.clasificacion).toBe('vegetacion_escasa');
    expect(bordeInferior.etiqueta).toBe('Vegetación escasa');

    expect(interpretarNdvi(0.35).clasificacion).toBe('vegetacion_escasa');

    const bordeSuperior = interpretarNdvi(0.5);
    expect(bordeSuperior.clasificacion).toBe('vegetacion_escasa');
    expect(bordeSuperior.etiqueta).toBe('Vegetación escasa');

    const sobreBorde = interpretarNdvi(0.5001);
    expect(sobreBorde.clasificacion).toBe('vegetacion_densa');
    expect(sobreBorde.etiqueta).toBe('Vegetación densa');
  });

  it('evaluarLimiteDiario controla el contador diario frente al límite configurado', () => {
    const ok = evaluarLimiteDiario({ consultasHoy: 19, limiteDiario: 20 });
    expect(ok.permitido).toBe(true);
    expect(ok.restantes).toBe(1);

    const exacto = evaluarLimiteDiario({ consultasHoy: 20, limiteDiario: 20 });
    expect(exacto.permitido).toBe(false);
    expect(exacto.restantes).toBe(0);
    expect(exacto.mensaje).toContain('20');

    const excedido = evaluarLimiteDiario({ consultasHoy: 25, limiteDiario: 20 });
    expect(excedido.permitido).toBe(false);
  });

  it('resolverEstadoSatelite reporta motivo exacto si está apagado, sin conexión, sin credenciales o en límite', () => {
    const apagado = resolverEstadoSatelite({
      habilitado: false,
      credencialesDisponibles: true,
      enLinea: true,
    });
    expect(apagado.disponible).toBe(false);
    expect(apagado.motivoCodigo).toBe('interruptor_apagado');

    const sinConexion = resolverEstadoSatelite({
      habilitado: true,
      credencialesDisponibles: true,
      enLinea: false,
    });
    expect(sinConexion.disponible).toBe(false);
    expect(sinConexion.motivoCodigo).toBe('sin_conexion');
    expect(sinConexion.motivo).toBe('Requiere conexión');

    const sinCredenciales = resolverEstadoSatelite({
      habilitado: true,
      credencialesDisponibles: false,
      enLinea: true,
    });
    expect(sinCredenciales.disponible).toBe(false);
    expect(sinCredenciales.motivoCodigo).toBe('credenciales_ausentes');

    const enLimite = resolverEstadoSatelite({
      habilitado: true,
      credencialesDisponibles: true,
      enLinea: true,
      consultasHoy: 20,
      limiteDiario: 20,
    });
    expect(enLimite.disponible).toBe(false);
    expect(enLimite.motivoCodigo).toBe('limite_diario');

    const disponible = resolverEstadoSatelite({
      habilitado: true,
      credencialesDisponibles: true,
      enLinea: true,
      consultasHoy: 3,
      limiteDiario: 20,
    });
    expect(disponible.disponible).toBe(true);
    expect(disponible.motivo).toBeUndefined();
  });

  it('configuración inicial de análisis satelital inicia apagada, en prueba y con límite 20; coordinador ve en solo lectura', () => {
    const config = crearConfiguracionInicialEmpresa('emp-test');
    const vigente = obtenerConfiguracionSateliteVigente(config, '2026-06-15');
    expect(vigente).not.toBeNull();
    expect(vigente?.habilitado).toBe(false);
    expect(vigente?.tipoCuenta).toBe('prueba');
    expect(vigente?.limiteDiarioConsultas).toBe(20);
    expect(AVISO_USO_NO_COMERCIAL_GEE).toContain('uso no comercial');

    expect(puedeVerSeccionConfiguracion('coordinador', 'satelite')).toBe(true);
    expect(puedeEditarConfiguracion('coordinador')).toBe(false);
    expect(puedeVerSeccionConfiguracion('tecnico', 'satelite')).toBe(false);

    const invalidLimite = validarNuevaVigenciaSatelite(config.satelite ?? [], {
      vigenciaDesde: '2026-07-01',
      habilitado: true,
      tipoCuenta: 'prueba',
      limiteDiarioConsultas: 501,
    });
    expect(invalidLimite.valido).toBe(false);

    const invalidSolape = validarNuevaVigenciaSatelite(config.satelite ?? [], {
      vigenciaDesde: vigente!.vigenciaDesde,
      habilitado: true,
      tipoCuenta: 'prueba',
      limiteDiarioConsultas: 25,
    });
    expect(invalidSolape.valido).toBe(false);
  });
});

describe('Endpoint /api/satelite/ndvi y cliente sin llamadas reales a Earth Engine', () => {
  const leerArchivoValido = () =>
    JSON.stringify({
      client_email: 'ndvi-worker@proyecto-prueba.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nTEST_KEY_SIMULADA\n-----END PRIVATE KEY-----\n',
    });

  it('responde "Análisis satelital deshabilitado" sin llamar a Earth Engine si el interruptor está apagado o faltan credenciales', async () => {
    const ejecutorSpy = vi.fn();

    const respApagado = await procesarSolicitudNdvi(
      {
        parcelaId: RUTA_PRUEBA.id,
        geometria: POLIGONO_PRUEBA,
        fechaInicio: '2026-05-01',
        fechaFin: '2026-06-01',
        habilitado: false,
      },
      {
        env: {
          EE_PROJECT_ID: 'proyecto-prueba',
          EE_SERVICE_ACCOUNT_FILE: '/opt/secrets/ee-key.json',
        },
        leerArchivo: leerArchivoValido,
        ejecutorGee: ejecutorSpy,
        hoyIso: () => '2026-06-15',
      }
    );
    expect(respApagado.status).toBe(403);
    expect(respApagado.body).toEqual({ ok: false, error: MENSAJE_SATELITE_DESHABILITADO });
    expect(ejecutorSpy).not.toHaveBeenCalled();

    const respSinEnv = await procesarSolicitudNdvi(
      {
        parcelaId: RUTA_PRUEBA.id,
        geometria: POLIGONO_PRUEBA,
        fechaInicio: '2026-05-01',
        fechaFin: '2026-06-01',
        habilitado: true,
      },
      {
        env: {},
        ejecutorGee: ejecutorSpy,
        hoyIso: () => '2026-06-15',
      }
    );
    expect(respSinEnv.status).toBe(503);
    expect(respSinEnv.body).toEqual({ ok: false, error: MENSAJE_SATELITE_DESHABILITADO });
    expect(ejecutorSpy).not.toHaveBeenCalled();

    // Rechaza archivo ubicado dentro del repositorio
    const credsDentroRepo = resolverCredencialesEarthEngine({
      env: {
        EE_PROJECT_ID: 'proyecto-prueba',
        EE_SERVICE_ACCOUNT_FILE: '/workspace/repo/secrets/key.json',
      },
      repoRootDir: '/workspace/repo',
      leerArchivo: leerArchivoValido,
    });
    expect(credsDentroRepo).toBeNull();
  });

  it('simula respuesta de Earth Engine, respeta miniatura bajo demanda y aplica límite diario 429', async () => {
    const ejecutorMock = vi.fn(async ({ incluirMiniatura }: { incluirMiniatura: boolean }) => ({
      ndviPromedio: 0.624,
      ndviMinimo: 0.21,
      ndviMaximo: 0.84,
      fechaImagen: '2026-06-10',
      porcentajeNubes: 7.4,
      escenasEvaluadas: 3,
      ...(incluirMiniatura ? { miniaturaDataUrl: 'data:image/png;base64,ZmFrZQ==' } : {}),
    }));

    const contador = { fecha: '2026-06-15', count: 0 };
    const deps = {
      env: {
        EE_PROJECT_ID: 'proyecto-prueba',
        EE_SERVICE_ACCOUNT_FILE: '/etc/sirius-keys/ee-sa.json',
      },
      repoRootDir: '/app/sirius',
      leerArchivo: leerArchivoValido,
      ejecutorGee: ejecutorMock,
      hoyIso: () => '2026-06-15',
      contador,
    };

    const sinThumb = await procesarSolicitudNdvi(
      {
        parcelaId: RUTA_PRUEBA.id,
        geometria: POLIGONO_PRUEBA,
        fechaInicio: '2026-05-01',
        fechaFin: '2026-06-12',
        habilitado: true,
        limiteDiario: 2,
        incluirMiniatura: false,
      },
      deps
    );
    expect(sinThumb.status).toBe(200);
    expect(sinThumb.body.ok).toBe(true);
    if (sinThumb.body.ok) {
      expect(sinThumb.body.ndviPromedio).toBe(0.624);
      expect(sinThumb.body.miniaturaDataUrl).toBeUndefined();
      expect(sinThumb.body.consultasHoy).toBe(1);
    }

    const conThumb = await procesarSolicitudNdvi(
      {
        parcelaId: RUTA_PRUEBA.id,
        geometria: POLIGONO_PRUEBA,
        fechaInicio: '2026-05-01',
        fechaFin: '2026-06-12',
        habilitado: true,
        limiteDiario: 2,
        incluirMiniatura: true,
      },
      deps
    );
    expect(conThumb.status).toBe(200);
    if (conThumb.body.ok) {
      expect(conThumb.body.miniaturaDataUrl).toBe('data:image/png;base64,ZmFrZQ==');
      expect(conThumb.body.consultasHoy).toBe(2);
    }

    // Tercera consulta en el mismo día alcanza límite 2 -> 429 en español
    const limite429 = await procesarSolicitudNdvi(
      {
        parcelaId: RUTA_PRUEBA.id,
        geometria: POLIGONO_PRUEBA,
        fechaInicio: '2026-05-01',
        fechaFin: '2026-06-12',
        habilitado: true,
        limiteDiario: 2,
      },
      deps
    );
    expect(limite429.status).toBe(429);
    expect('error' in limite429.body && limite429.body.error).toContain('límite diario');
    expect(ejecutorMock).toHaveBeenCalledTimes(2);
  });

  it('solicitarCalculoNdviServidor arma AnalisisSatelitalParcela completo con respuesta simulada', async () => {
    const configActiva: ConfiguracionSateliteVersion = {
      version: 3,
      vigenciaDesde: '2026-06-01',
      habilitado: true,
      tipoCuenta: 'prueba',
      limiteDiarioConsultas: 20,
    };

    const fetchSimulado = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          parcelaId: RUTA_PRUEBA.id,
          ndviPromedio: 0.44,
          ndviMinimo: 0.18,
          ndviMaximo: 0.71,
          fechaImagen: '2026-06-12',
          porcentajeNubes: 11.2,
          consultasHoy: 1,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const res = await solicitarCalculoNdviServidor({
      sessionToken: 'aia-session-test',
      ruta: RUTA_PRUEBA,
      fechaInicio: '2026-05-15',
      fechaFin: '2026-06-15',
      sateliteConfig: configActiva,
      hoyIso: '2026-06-16',
      fetchFn: fetchSimulado,
    });

    expect(fetchSimulado).toHaveBeenCalledTimes(1);
    expect(res.analisis.parcelaId).toBe(RUTA_PRUEBA.id);
    expect(res.analisis.fechaCalculoIso).toBe('2026-06-16');
    expect(res.analisis.fechaInicio).toBe('2026-05-15');
    expect(res.analisis.fechaFin).toBe('2026-06-15');
    expect(res.analisis.configVersion).toBe(3);
    expect(res.analisis.clasificacion).toBe('vegetacion_escasa');
    expect(res.consultasHoy).toBe(1);
  });

  // Prueba de integración real marcada como skip por defecto.
  // Para ejecutarla localmente, define EE_PROJECT_ID y EE_SERVICE_ACCOUNT_FILE fuera del repositorio y quita .skip.
  it.skip('integración real con Google Earth Engine (requiere credenciales de prueba fuera del repo)', async () => {
    const creds = resolverCredencialesEarthEngine();
    if (!creds) {
      throw new Error('Define EE_PROJECT_ID y EE_SERVICE_ACCOUNT_FILE para ejecutar la prueba real.');
    }
    const resultado = await ejecutarNdviConEarthEngine({
      credenciales: creds,
      coordinates: POLIGONO_PRUEBA.coordinates,
      fechaInicio: '2026-04-01',
      fechaFin: '2026-06-01',
      incluirMiniatura: false,
    });
    expect(Number.isFinite(resultado.ndviPromedio)).toBe(true);
  });
});
