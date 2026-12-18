export type DioramaBiome = 'costero' | 'montana' | 'urbano' | 'rural';

export type KmzPartRole =
  | 'parcela'
  | 'edificacion'
  | 'via'
  | 'agua'
  | 'vegetacion'
  | 'lindero'
  | 'control';

export type DioramaTileLayer = 'satelite' | 'osm' | 'topo';

export interface LatLonCoord {
  lat: number;
  lon: number;
}

export interface EntornoEdificacionOsm {
  id: string;
  name?: string;
  kind: string;
  levels: number;
  points: LatLonCoord[];
}

export interface EntornoViaOsm {
  id: string;
  name?: string;
  highway: string;
  points: LatLonCoord[];
}

export interface EntornoAguaOsm {
  id: string;
  name?: string;
  kind: 'line' | 'polygon';
  points: LatLonCoord[];
}

export interface EntornoZonaVerdeOsm {
  id: string;
  name?: string;
  kind: string;
  points: LatLonCoord[];
}

export interface EntornoElevationGrid {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  rows: number;
  cols: number;
  valuesM: number[];
}

export interface DioramaEntornoMapa {
  center: LatLonCoord;
  spanM: number;
  province: string;
  dcPrefix: string;
  biome: DioramaBiome;
  elevationGrid: EntornoElevationGrid | null;
  buildings: EntornoEdificacionOsm[];
  roads: EntornoViaOsm[];
  waters: EntornoAguaOsm[];
  greenZones: EntornoZonaVerdeOsm[];
  sources: {
    hasOsm: boolean;
    hasDem: boolean;
    osmFeatureCount: number;
    fetchedAt: string;
  };
}
