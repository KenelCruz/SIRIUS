import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  clasificarCodigoWmo,
  determinarFuenteClimaPorFecha,
  evaluarClimaParaServicios,
  formatearDireccionViento,
  type DatosClimaDiario,
} from '../clima';
import {
  procesarSolicitudClima,
  reiniciarCacheClimaParaPruebas,
} from '../../server/climaService';

function crearClimaBase(overrides: Partial<DatosClimaDiario> = {}): DatosClimaDiario {
  return {
    lat: 18.4861,
    lon: -69.9312,
    fechaSolicitadaIso: '2026-12-12',
    fechaEfectivaIso: '2026-12-12',
    fuente: 'pronostico',
    zonaHoraria: 'America/Santo_Domingo',
    codigoWmo: 1,
    descripcionClima: 'Mayormente despejado',
    categoriaClima: 'despejado',
    temperaturaMaxC: 30,
    temperaturaMinC: 22,
    precipitacionMm: 0.2,
    probabilidadLluviaPct: 10,
    vientoMaxKmh: 14,
    rafagasMaxKmh: 20,
    direccionVientoDeg: 45,
    irradianciaMediaWm2: 520,
    nubosidadPct: 25,
    uvMax: 7,
    ventanasHorarias: [
      {
        horaInicio: '08:00',
        horaFin: '09:00',
        temperaturaC: 25,
        vientoKmh: 10,
        rafagasKmh: 15,
        precipitacionMm: 0,
        probabilidadLluviaPct: 5,
        nubosidadPct: 15,
        codigoWmo: 0,
      },
      {
        horaInicio: '09:00',
        horaFin: '10:00',
        temperaturaC: 27,
        vientoKmh: 11,
        rafagasKmh: 16,
        precipitacionMm: 0,
        probabilidadLluviaPct: 5,
        nubosidadPct: 20,
        codigoWmo: 1,
      },
      {
        horaInicio: '14:00',
        horaFin: '15:00',
        temperaturaC: 30,
        vientoKmh: 28,
        rafagasKmh: 38,
        precipitacionMm: 1.4,
        probabilidadLluviaPct: 45,
        nubosidadPct: 65,
        codigoWmo: 61,
      },
    ],
    ...overrides,
  };
}

describe('Clima operativo según coordenadas KMZ/KML, fecha y servicio', () => {
  beforeEach(() => {
    reiniciarCacheClimaParaPruebas();
  });

  it('clasifica correctamente códigos WMO en categorías y descripciones en español', () => {
    expect(clasificarCodigoWmo(0)).toEqual({
      codigo: 0,
      descripcion: 'Cielo despejado',
      categoria: 'despejado',
    });
    expect(clasificarCodigoWmo(63).categoria).toBe('lluvia');
    expect(clasificarCodigoWmo(95)).toEqual({
      codigo: 95,
      descripcion: 'Tormenta eléctrica',
      categoria: 'tormenta',
    });
  });

  it('convierte grados de dirección del viento en puntos cardinales en español', () => {
    expect(formatearDireccionViento(0)).toBe('N');
    expect(formatearDireccionViento(45)).toBe('NE');
    expect(formatearDireccionViento(90)).toBe('E');
    expect(formatearDireccionViento(225)).toBe('SO');
    expect(formatearDireccionViento(null)).toBe('N/D');
  });

  it('determina fuente pronóstico, histórico reciente, archivo antiguo y referencia estacional (>15 días)', () => {
    const hoy = '2026-12-10';

    const rHoy = determinarFuenteClimaPorFecha('2026-12-10', hoy);
    expect(rHoy.fuente).toBe('pronostico');
    expect(rHoy.fechaConsultaApiIso).toBe('2026-12-10');

    const rCerca = determinarFuenteClimaPorFecha('2026-12-20', hoy);
    expect(rCerca.fuente).toBe('pronostico');

    const rPasadoReciente = determinarFuenteClimaPorFecha('2026-12-08', hoy);
    expect(rPasadoReciente.fuente).toBe('archivo_historico');
    expect(rPasadoReciente.usarPastDaysForecast).toBe(true);

    const rPasadoLejano = determinarFuenteClimaPorFecha('2026-06-15', hoy);
    expect(rPasadoLejano.fuente).toBe('archivo_historico');
    expect(rPasadoLejano.usarPastDaysForecast).toBe(false);

    const rFuturoLejano = determinarFuenteClimaPorFecha('2027-03-10', hoy);
    expect(rFuturoLejano.fuente).toBe('referencia_estacional');
    expect(rFuturoLejano.fechaConsultaApiIso).toBe('2026-03-10');
  });

  it('diferencia umbrales e índices de viabilidad por servicio ante viento fuerte', () => {
    const climaVientoAlto = crearClimaBase({
      vientoMaxKmh: 36,
      rafagasMaxKmh: 48,
      precipitacionMm: 0,
      probabilidadLluviaPct: 10,
    });

    const resumen = evaluarClimaParaServicios(climaVientoAlto, [
      { codigo: 'drone_lidar', nombre: 'Dron & LiDAR' },
      { codigo: 'rtk', nombre: 'RTK' },
      { codigo: 'deslinde', nombre: 'Deslinde' },
    ]);

    const dron = resumen.evaluacionesPorServicio.find((s) => s.servicioCodigo === 'drone_lidar');
    const rtk = resumen.evaluacionesPorServicio.find((s) => s.servicioCodigo === 'rtk');
    const deslinde = resumen.evaluacionesPorServicio.find((s) => s.servicioCodigo === 'deslinde');

    expect(dron?.nivel).toBe('desfavorable');
    expect(dron?.indiceViabilidadPct).toBeLessThanOrEqual(42);
    expect(rtk?.nivel).toBe('optimo');
    expect(rtk?.indiceViabilidadPct).toBeGreaterThanOrEqual(76);
    expect(deslinde?.nivel).toBe('optimo');
    expect(deslinde?.indiceViabilidadPct).toBeGreaterThanOrEqual(76);
    expect(resumen.nivelGeneral).toBe('desfavorable');
    expect(resumen.indiceGeneralPct).toBeLessThan(rtk!.indiceViabilidadPct);
    expect(resumen.mejorVentanaDiurna).toBe('08:00 – 10:00');
  });

  it('marca desfavorable para brigadas de campo y GNSS ante tormenta eléctrica', () => {
    const climaTormenta = crearClimaBase({
      codigoWmo: 95,
      descripcionClima: 'Tormenta eléctrica',
      categoriaClima: 'tormenta',
      precipitacionMm: 22,
      probabilidadLluviaPct: 85,
    });

    const resumen = evaluarClimaParaServicios(climaTormenta, [
      { codigo: 'rtk', nombre: 'RTK' },
      { codigo: 'deslinde', nombre: 'Deslinde' },
      { codigo: 'ingenieria', nombre: 'Ingeniería' },
    ]);

    expect(resumen.nivelGeneral).toBe('desfavorable');
    expect(resumen.indiceGeneralPct).toBeLessThanOrEqual(42);
    expect(resumen.evaluacionesPorServicio.every((e) => e.nivel === 'desfavorable')).toBe(true);
  });

  it('enruta hacia Open-Meteo y normaliza pronóstico extendido, dirección de viento e irradiancia', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const parsedUrl = new URL(url);
      const targetDate = parsedUrl.searchParams.get('start_date') || '2026-12-10';
      return {
        ok: true,
        status: 200,
        json: async () => ({
          timezone: 'America/Santo_Domingo',
          daily: {
            time: [targetDate, '2026-12-13', '2026-12-14'],
            weather_code: [2, 0, 61],
            temperature_2m_max: [29.4, 30.1, 27.5],
            temperature_2m_min: [21.8, 22.0, 21.2],
            precipitation_sum: [1.5, 0.0, 8.4],
            precipitation_probability_max: [35, 10, 75],
            wind_speed_10m_max: [18.2, 12.0, 26.5],
            wind_gusts_10m_max: [27.5, 19.0, 39.0],
            wind_direction_10m_dominant: [65, 45, 110],
            shortwave_radiation_sum: [18.5, 22.0, 11.2],
            cloud_cover_mean: [48, 20, 80],
            uv_index_max: [8.1, 9.0, 5.2],
            sunrise: [`${targetDate}T07:02`, '2026-12-13T07:02', '2026-12-14T07:03'],
            sunset: [`${targetDate}T18:04`, '2026-12-13T18:04', '2026-12-14T18:05'],
          },
          hourly: {
            time: [`${targetDate}T08:00`, `${targetDate}T09:00`],
            temperature_2m: [24.2, 26.0],
            precipitation: [0, 0.1],
            precipitation_probability: [10, 15],
            cloud_cover: [20, 30],
            wind_speed_10m: [11, 13],
            wind_gusts_10m: [16, 19],
            weather_code: [1, 2],
          },
        }),
      } as unknown as Response;
    });

    // 1. Pronóstico para fecha cercana + 14 días disponibles
    const resPronostico = await procesarSolicitudClima(
      { lat: 18.4861, lon: -69.9312, fecha: '2026-12-12' },
      { fetchFn: fetchMock as unknown as typeof fetch, hoyIso: () => '2026-12-10', ahoraMs: () => 1_000 }
    );
    expect(resPronostico.status).toBe(200);
    expect(resPronostico.body.ok).toBe(true);
    if (resPronostico.body.ok) {
      expect(resPronostico.body.clima.fuente).toBe('pronostico');
      expect(resPronostico.body.clima.vientoMaxKmh).toBe(18.2);
      expect(resPronostico.body.clima.direccionVientoDeg).toBe(65);
      expect(resPronostico.body.clima.irradianciaMediaWm2).toBeGreaterThan(400);
      expect(resPronostico.body.clima.pronosticoExtendido).toHaveLength(3);
      expect(resPronostico.body.clima.pronosticoExtendido?.[2]?.categoriaClima).toBe('lluvia');
    }
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.open-meteo.com/v1/forecast');

    // Misma consulta dentro de TTL debe responder desde caché sin llamar fetch de nuevo
    const resCached = await procesarSolicitudClima(
      { lat: 18.4861, lon: -69.9312, fecha: '2026-12-12' },
      { fetchFn: fetchMock as unknown as typeof fetch, hoyIso: () => '2026-12-10', ahoraMs: () => 5_000 }
    );
    expect(resCached.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 2. Referencia estacional para fecha > 15 días en el futuro
    const resEstacional = await procesarSolicitudClima(
      { lat: 19.4517, lon: -70.697, fecha: '2027-04-15' },
      { fetchFn: fetchMock as unknown as typeof fetch, hoyIso: () => '2026-12-10', ahoraMs: () => 5_000 }
    );
    expect(resEstacional.status).toBe(200);
    expect(resEstacional.body.ok).toBe(true);
    if (resEstacional.body.ok) {
      expect(resEstacional.body.clima.fuente).toBe('referencia_estacional');
      expect(resEstacional.body.clima.fechaEfectivaIso).toBe('2026-04-15');
    }
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('archive-api.open-meteo.com/v1/archive');

    // 3. Validación de entrada inválida
    const resBad = await procesarSolicitudClima(
      { lat: 200, lon: -69.9, fecha: '2026-12-10' },
      { fetchFn: fetchMock as unknown as typeof fetch, hoyIso: () => '2026-12-10' }
    );
    expect(resBad.status).toBe(400);
  });
});
