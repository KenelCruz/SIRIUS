import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  construirUrlTileUpstream,
  inferirBiomaEntorno,
  procesarSolicitudEntornoDiorama,
  procesarSolicitudTileDiorama,
  reiniciarCachesDioramaParaPruebas,
  validarParametrosEntorno,
} from '../../server/dioramaEntornoService';
import type { DioramaEntornoMapa } from '../../types/diorama';
import type { KmzFeature } from '../../types/geodesy';
import {
  elegirZoomParaSpan,
  latLonToTileFraction,
} from '../../services/dioramaEntornoService';
import { computeGroundUv } from '../../utils/dioramaMeshes';
import { latLonToUtm19N } from '../../utils/geodesy';
import { buildKml3dSceneModel, clasificarParteKmz } from '../../utils/kml3dGeometry';

describe('clasificarParteKmz y entorno 3D', () => {
  it('clasifica semanticamente poligonos, vias, cuerpos de agua, vegetacion, linderos y puntos de control', () => {
    const p = latLonToUtm19N(18.48, -69.93, 22);

    const bldg: KmzFeature = {
      id: 'f1',
      name: 'Edificio Administrativo',
      geometryType: 'Polygon',
      points: [p, p, p],
      areaM2: 400,
      perimeterM: 80,
      attributes: { pisos: '3' },
    };
    expect(clasificarParteKmz(bldg).role).toBe('edificacion');
    expect(clasificarParteKmz(bldg).extrudeHeightM).toBeCloseTo(9.6, 1);

    const river: KmzFeature = {
      id: 'f2',
      name: 'Arroyo Seco',
      geometryType: 'LineString',
      points: [p, p],
      areaM2: 0,
      perimeterM: 120,
    };
    expect(clasificarParteKmz(river).role).toBe('agua');

    const fence: KmzFeature = {
      id: 'f3',
      name: 'Cerca Lindero Norte',
      geometryType: 'LineString',
      points: [p, p],
      areaM2: 0,
      perimeterM: 90,
    };
    expect(clasificarParteKmz(fence).role).toBe('lindero');

    const road: KmzFeature = {
      id: 'f4',
      name: 'Calle de Acceso',
      geometryType: 'LineString',
      points: [p, p],
      areaM2: 0,
      perimeterM: 140,
    };
    expect(clasificarParteKmz(road).role).toBe('via');

    const green: KmzFeature = {
      id: 'f5',
      name: 'Bosque Protector',
      geometryType: 'Polygon',
      points: [p, p, p],
      areaM2: 1200,
      perimeterM: 140,
    };
    expect(clasificarParteKmz(green).role).toBe('vegetacion');

    const pole: KmzFeature = {
      id: 'f6',
      name: 'Poste Electrico P-04',
      geometryType: 'Point',
      points: [p],
      areaM2: 0,
      perimeterM: 0,
    };
    expect(clasificarParteKmz(pole).role).toBe('lindero');

    const ctrl: KmzFeature = {
      id: 'f7',
      name: 'PG-01 Base GNSS',
      geometryType: 'Point',
      points: [p],
      areaM2: 0,
      perimeterM: 0,
    };
    expect(clasificarParteKmz(ctrl).role).toBe('control');
  });

  it('proyecta edificios, vias, agua y relieve DEM del mapa y alinea UVs Norte/Sur', () => {
    const p1 = latLonToUtm19N(18.481, -69.931, 30);
    const p2 = latLonToUtm19N(18.481, -69.929, 32);
    const p3 = latLonToUtm19N(18.479, -69.929, 36);
    const p4 = latLonToUtm19N(18.479, -69.931, 31);
    const centroid = latLonToUtm19N(18.48, -69.93, 32.25);

    const parcel: KmzFeature = {
      id: 'kmz-parcel',
      name: 'Parcela Urbana 12',
      geometryType: 'Polygon',
      points: [p1, p2, p3, p4, p1],
      areaM2: 45000,
      perimeterM: 860,
    };

    const kmzBldg: KmzFeature = {
      id: 'kmz-bldg',
      name: 'Nave Principal',
      geometryType: 'Polygon',
      points: [
        latLonToUtm19N(18.4803, -69.9303, 32),
        latLonToUtm19N(18.4803, -69.9298, 32),
        latLonToUtm19N(18.4799, -69.9298, 32),
        latLonToUtm19N(18.4799, -69.9303, 32),
      ],
      areaM2: 2000,
      perimeterM: 180,
      attributes: { altura: '8' },
    };

    const entorno: DioramaEntornoMapa = {
      center: { lat: 18.48, lon: -69.93 },
      spanM: 450,
      province: 'Distrito Nacional',
      dcPrefix: '01',
      biome: 'urbano',
      elevationGrid: {
        minLat: 18.476,
        maxLat: 18.484,
        minLon: -69.935,
        maxLon: -69.925,
        rows: 2,
        cols: 2,
        valuesM: [45, 50, 28, 30],
      },
      buildings: [
        // Building inside KMZ building footprint (should be deduplicated)
        {
          id: 'osm-dup',
          kind: 'warehouse',
          levels: 2,
          points: [
            { lat: 18.4802, lon: -69.9302 },
            { lat: 18.4802, lon: -69.9299 },
            { lat: 18.48, lon: -69.9299 },
            { lat: 18.48, lon: -69.9302 },
          ],
        },
        // Neighboring building outside KMZ building footprint (should remain)
        {
          id: 'osm-nbr',
          kind: 'residential',
          levels: 3,
          points: [
            { lat: 18.4822, lon: -69.9302 },
            { lat: 18.4822, lon: -69.9297 },
            { lat: 18.4819, lon: -69.9297 },
            { lat: 18.4819, lon: -69.9302 },
          ],
        },
      ],
      roads: [
        {
          id: 'osm-road-1',
          name: 'Av. Winston Churchill',
          highway: 'primary',
          points: [
            { lat: 18.4825, lon: -69.932 },
            { lat: 18.478, lon: -69.932 },
          ],
        },
      ],
      waters: [
        {
          id: 'osm-water-1',
          name: 'Caño Norte',
          kind: 'line',
          points: [
            { lat: 18.482, lon: -69.933 },
            { lat: 18.482, lon: -69.928 },
          ],
        },
      ],
      greenZones: [
        {
          id: 'osm-park-1',
          kind: 'park',
          points: [
            { lat: 18.4785, lon: -69.9285 },
            { lat: 18.4785, lon: -69.9278 },
            { lat: 18.478, lon: -69.9278 },
          ],
        },
      ],
      sources: {
        hasOsm: true,
        hasDem: true,
        osmFeatureCount: 5,
        fetchedAt: new Date().toISOString(),
      },
    };

    const model = buildKml3dSceneModel([parcel, kmzBldg], centroid, null, entorno);

    expect(model.biome).toBe('urbano');
    expect(model.provinceName).toBe('Distrito Nacional');
    expect(model.surroundingBuildings.map((b) => b.id)).toEqual(['osm-nbr']);
    expect(model.surroundingRoads).toHaveLength(1);
    expect(model.surroundingWaters).toHaveLength(1);
    expect(model.surroundingGreenZones).toHaveLength(1);

    // Exact KMZ vertex anchor preserved
    for (const v of model.primaryVertices) {
      expect(model.heightAt(v.x, v.z)).toBeCloseTo(v.y, 4);
    }

    // UV mapping alignment: North (minZ) -> v=1, South (maxZ) -> v=0
    const [, vNorth] = computeGroundUv(0, model.groundExtent.minZ, model.groundExtent);
    const [, vSouth] = computeGroundUv(0, model.groundExtent.maxZ, model.groundExtent);
    expect(vNorth).toBeCloseTo(1, 5);
    expect(vSouth).toBeCloseTo(0, 5);
  });

  it('alinea cada vertice KML con el pixel exacto del tile Web Mercator aun con centroide sesgado', () => {
    // 10 vertices clustered in NW + 2 far vertices in SE -> biased centroid vs bbox center
    const nwCluster = Array.from({ length: 10 }, (_, idx) =>
      latLonToUtm19N(19.512 - idx * 0.00008, -70.562 + (idx % 2) * 0.00012, 180)
    );
    const seA = latLonToUtm19N(19.506, -70.556, 172);
    const seB = latLonToUtm19N(19.5062, -70.5558, 173);
    const corridorPts = [...nwCluster, seA, seB, nwCluster[0]];
    const biasedCentroid = latLonToUtm19N(19.5112, -70.5612, 179);

    const corridorFeat: KmzFeature = {
      id: 'corridor-es',
      name: 'Corredor Vial Espaillat',
      geometryType: 'Polygon',
      points: corridorPts,
      areaM2: 32000,
      perimeterM: 1850,
    };

    const model = buildKml3dSceneModel([corridorFeat], biasedCentroid);
    const zoom = 18;
    const nw = latLonToTileFraction(model.groundExtent.maxLat, model.groundExtent.minLon, zoom);
    const se = latLonToTileFraction(model.groundExtent.minLat, model.groundExtent.maxLon, zoom);

    for (const v of model.primaryVertices) {
      const [uScene, vScene] = computeGroundUv(v.x, v.z, model.groundExtent);
      const tf = latLonToTileFraction(v.point.lat, v.point.lon, zoom);
      const uTile = (tf.x - nw.x) / (se.x - nw.x);
      const vTile = (se.y - tf.y) / (se.y - nw.y);
      expect(uScene).toBeCloseTo(uTile, 5);
      expect(vScene).toBeCloseTo(vTile, 5);
    }
  });
});

describe('servidor dioramaEntornoService', () => {
  beforeEach(() => {
    reiniciarCachesDioramaParaPruebas();
  });

  it('valida parametros de entorno y URLs de tiles permitidas', () => {
    expect(validarParametrosEntorno({ lat: 99, lon: -69.9, spanM: 200 }).ok).toBe(false);
    expect(validarParametrosEntorno({ lat: 18.5, lon: -200, spanM: 200 }).ok).toBe(false);
    const valid = validarParametrosEntorno({ lat: '18.48', lon: '-69.93', spanM: '5000' });
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.spanM).toBe(2800);

    expect(construirUrlTileUpstream({ layer: 'evil', z: 15, x: 1, y: 1 }).ok).toBe(false);
    expect(construirUrlTileUpstream({ layer: 'satelite', z: 22, x: 1, y: 1 }).ok).toBe(false);
    expect(construirUrlTileUpstream({ layer: 'osm', z: 2, x: 99, y: 1 }).ok).toBe(false);

    const okSat = construirUrlTileUpstream({ layer: 'satelite', z: 16, x: 20030, y: 29450 });
    expect(okSat.ok).toBe(true);
    if (okSat.ok) {
      expect(okSat.url).toContain('World_Imagery/MapServer/tile/16/29450/20030');
    }
  });

  it('consulta Open-Meteo DEM y Overpass OSM, infiere bioma y cachea la respuesta', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('open-meteo.com')) {
        return new Response(
          JSON.stringify({ elevation: new Array(36).fill(620) }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          elements: [
            {
              type: 'way',
              id: 101,
              tags: { building: 'house', 'building:levels': '2' },
              geometry: [
                { lat: 19.12, lon: -70.63 },
                { lat: 19.1201, lon: -70.63 },
                { lat: 19.1201, lon: -70.6299 },
              ],
            },
            {
              type: 'way',
              id: 102,
              tags: { highway: 'secondary', name: 'Carretera Jarabacoa' },
              geometry: [
                { lat: 19.121, lon: -70.631 },
                { lat: 19.119, lon: -70.629 },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const first = await procesarSolicitudEntornoDiorama(
      { lat: '19.12', lon: '-70.63', spanM: '300' },
      { fetchFn: fetchMock as unknown as typeof fetch, ahoraMs: () => 10000 }
    );
    expect(first.status).toBe(200);
    const entorno = first.body.entorno as DioramaEntornoMapa;
    expect(entorno.biome).toBe('montana');
    expect(entorno.buildings).toHaveLength(1);
    expect(entorno.roads).toHaveLength(1);
    expect(entorno.sources.hasDem).toBe(true);
    expect(entorno.sources.hasOsm).toBe(true);

    // Second call hits 30-min cache (no extra fetches)
    const callsAfterFirst = fetchMock.mock.calls.length;
    const second = await procesarSolicitudEntornoDiorama(
      { lat: '19.12', lon: '-70.63', spanM: '300' },
      { fetchFn: fetchMock as unknown as typeof fetch, ahoraMs: () => 12000 }
    );
    expect(second.status).toBe(200);
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
  });

  it('degrada sin fallar cuando los servicios externos no responden y proxia tiles con cache', async () => {
    const failingFetch = vi.fn(async () => {
      throw new Error('network down');
    });

    const res = await procesarSolicitudEntornoDiorama(
      { lat: '18.58', lon: '-68.42', spanM: '250' },
      { fetchFn: failingFetch as unknown as typeof fetch, ahoraMs: () => 5000 }
    );
    expect(res.status).toBe(200);
    const entorno = res.body.entorno as DioramaEntornoMapa;
    expect(entorno.biome).toBe('costero');
    expect(entorno.sources.hasOsm).toBe(false);
    expect(entorno.sources.hasDem).toBe(false);

    expect(
      inferirBiomaEntorno({
        lat: 18.5,
        lon: -69.9,
        province: 'Distrito Nacional',
        avgElevM: 20,
        buildingsCount: 18,
        roadsCount: 8,
      })
    ).toBe('urbano');

    const tileFetch = vi.fn(async () => {
      return new Response(Uint8Array.from([137, 80, 78, 71]), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    });

    const tile1 = await procesarSolicitudTileDiorama(
      { layer: 'osm', z: '15', x: '999', y: '1400' },
      { fetchFn: tileFetch as unknown as typeof fetch, ahoraMs: () => 20000 }
    );
    expect(tile1.status).toBe(200);
    const tile2 = await procesarSolicitudTileDiorama(
      { layer: 'osm', z: '15', x: '999', y: '1400' },
      { fetchFn: tileFetch as unknown as typeof fetch, ahoraMs: () => 25000 }
    );
    expect(tile2.status).toBe(200);
    expect(tileFetch).toHaveBeenCalledTimes(1);
  });

  it('selecciona zoom nitido >= 17 para terrenos y resuelve ways/nodes de OSM 0.6 JSON', async () => {
    // 0.0055 deg (~600m) must pick zoom 17 or 18 (not zoom 13 blurry!)
    expect(elegirZoomParaSpan(0.0055, 0.0055)).toBeGreaterThanOrEqual(17);
    expect(elegirZoomParaSpan(0.0022, 0.0022)).toBe(18);

    const osm06Fetch = vi.fn(async (url: string) => {
      if (url.includes('open-meteo.com')) {
        return new Response(
          JSON.stringify({ elevation: new Array(36).fill(18) }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          elements: [
            { type: 'node', id: 1, lat: 18.481, lon: -69.931 },
            { type: 'node', id: 2, lat: 18.481, lon: -69.9308 },
            { type: 'node', id: 3, lat: 18.4808, lon: -69.9308 },
            { type: 'way', id: 500, nodes: [1, 2, 3, 1], tags: { building: 'apartments', 'building:levels': '4' } },
            { type: 'way', id: 501, nodes: [1, 2], tags: { highway: 'primary', name: 'Av. 27 de Febrero' } },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const res = await procesarSolicitudEntornoDiorama(
      { lat: '18.481', lon: '-69.931', spanM: '300' },
      { fetchFn: osm06Fetch as unknown as typeof fetch, ahoraMs: () => 50000 }
    );
    expect(res.status).toBe(200);
    const entorno = res.body.entorno as DioramaEntornoMapa;
    expect(entorno.sources.hasOsm).toBe(true);
    expect(entorno.buildings).toHaveLength(1);
    expect(entorno.buildings[0].levels).toBe(4);
    expect(entorno.roads).toHaveLength(1);
    expect(entorno.roads[0].name).toBe('Av. 27 de Febrero');
  });
});
