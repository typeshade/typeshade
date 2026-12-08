export const N = 256;
export const CASCADE_COUNT = 3;

export interface OceanSettings {
  wind: number;
  windAngle: number;
  fetch: number;
  choppy: number;
  foamBias: number;
  foamGain: number;
  foamDecay: number;
  hs?: number;
}

export const DEFAULTS: OceanSettings = {
  wind: 10,
  windAngle: 0.6,
  fetch: 100000,
  choppy: 1.2,
  foamBias: 0.55,
  foamGain: 1.5,
  foamDecay: 0.8,
};

export const PATCH = [400, 100, 15] as const;
export const K_EDGES = [0, 1.5, 6, 45] as const;

export function paramsFor(s: OceanSettings, time: number, dt: number) {
  return {
    time,
    dt,
    wind: s.wind,
    windAngle: s.windAngle,
    fetch: s.fetch,
    foamDecay: s.foamDecay,
    foamBias: s.foamBias,
    foamGain: s.foamGain,
    cascades: PATCH.map((length, c) => ({
      length,
      kLow: K_EDGES[c]!,
      kHigh: K_EDGES[c + 1]!,
      choppy: s.choppy * (c === 0 ? 1 : c === 1 ? 0.8 : 0.5),
    })),
  };
}


export const TERRAIN_N = 512;

export interface TerrainSettings {
  cell: number;
  seed: number;
  dt: number;
  rain: number;
  pipeArea: number;
  gravity: number;
  capacity: number;
  dissolve: number;
  deposit: number;
  evaporation: number;
  minSin: number;
  maxErodeDepth: number;
  talus: number;
  thermalRate: number;
  deanA: number;
  closureDepth: number;
  foreshoreSlope: number;
  bermHeight: number;
  beachWidth: number;
  ridgeH: number;
  ridgeOffset: number;
  ridgeGain: number;
  lacunarity: number;
  islandRadius: number;
  peak: number;
  shelfDepth: number;
  iterations: number;
  settleIterations: number;
  sandTalus: number;
}

export const TERRAIN: TerrainSettings = {
  cell: 4,
  seed: 7,
  dt: 0.2,
  rain: 0.004,
  pipeArea: 8,
  gravity: 9.81,
  capacity: 0.15,
  dissolve: 0.5,
  deposit: 0.5,
  evaporation: 0.02,
  minSin: 0.05,
  maxErodeDepth: 10,
  talus: 0.84,
  thermalRate: 0.3,
  deanA: 0.125,
  closureDepth: 7,
  foreshoreSlope: 0.04,
  bermHeight: 1.8,
  beachWidth: 90,
  ridgeH: 0.9,
  ridgeOffset: 1,
  ridgeGain: 2,
  lacunarity: 2,
  islandRadius: 720,
  peak: 150,
  shelfDepth: 45,
  iterations: 1200,
  settleIterations: 12,
  sandTalus: 0.675,
};

export const MATERIALS = {
  sand: [0.46, 0.40, 0.30],
  wetFactor: 0.5,
  rock: [0.19, 0.17, 0.15],
  rockSlope: 0.78,
  grass: [0.13, 0.30, 0.07],
  grassLine: 3.5,
  soil: [0.2, 0.17, 0.12],
};

const G = 9.81;
/** Sea state of a JONSWAP spectrum in deep water, from the two JONSWAP fits. */
export function seaState(s: OceanSettings) {
  const x = (G * s.fetch) / (s.wind * s.wind);
  const peakFrequency = (3.5 * G) / s.wind * x ** -0.33;
  const alpha = 0.076 * x ** -0.22;
  return { peakFrequency, peakPeriod: 1 / peakFrequency, alpha };
}

/** Setup and swash of Stockdon et al. 2006, from H0, L0 and the foreshore slope. */
export function shoreFor(s: OceanSettings) {
  const { peakPeriod } = seaState(s);
  const h0 = s.hs ?? 1;
  const l0 = (G * peakPeriod * peakPeriod) / (2 * Math.PI);
  const beta = TERRAIN.foreshoreSlope;
  const root = Math.sqrt(h0 * l0);
  const setup = 0.35 * beta * root;
  const swash = Math.sqrt(h0 * l0 * (0.563 * beta * beta + 0.004));
  const breakerDepth = h0 / 0.78;
  return {
    setup,
    swash,
    swashPeriod: Math.max(peakPeriod, 4) * 2,
    surfWidth: (breakerDepth / TERRAIN.deanA) ** 1.5,
    deanA: TERRAIN.deanA,
    filmRate: swash / 6,
    dampRate: swash / 600,
  };
}
