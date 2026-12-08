export const N = 256;
export const CASCADE_COUNT = 3;

export interface OceanSettings {
  /** U10, m/s. */
  wind: number;
  /** Direction the waves travel to, rad from +x. */
  windAngle: number;
  /** m. */
  fetch: number;
  /** Water depth of the wave field, m. */
  depth: number;
  choppy: number;
  foamThreshold: number;
  foamGain: number;
  /** Set to [x, y, amplitude, 1] to keep one spectral component only (validation). */
  single?: [number, number, number, number];
}

export const DEFAULTS: OceanSettings = {
  wind: 10,
  windAngle: 0.6,
  fetch: 100000,
  depth: 200,
  choppy: 1,
  foamThreshold: 0.61,
  foamGain: 20,
};

export const GRAVITY = 9.81;
/** Patch lengths in m; no one is a multiple of another. */
export const PATCH = [397, 97, 17] as const;
export const K_EDGES = [0, 1.2, 6, 44] as const;
export const FOAM_N = 1024;
/** JONSWAP peak enhancement (Hasselmann et al. 1973, Eq. 2.4.5). */
export const PEAK_ENHANCEMENT = 3.3;
/** Whitecap foam time scale, s (Monahan and O'Muircheartaigh 1980, as Albert et al. 2016 report it). */
export const FOAM_PERSISTENCE = 3.53;
/** Time scale of the dense, active stage, s. Artistic: no published figure per stage was found. */
export const FOAM_ACTIVE = 0.6;

export function paramsFor(s: OceanSettings, time: number, dt: number) {
  return {
    time,
    dt,
    wind: s.wind,
    windAngle: s.windAngle,
    fetch: s.fetch,
    depth: s.depth,
    peakEnhancement: PEAK_ENHANCEMENT,
    foamThreshold: s.foamThreshold,
    foamGain: s.foamGain,
    activeDecay: FOAM_ACTIVE,
    residualDecay: FOAM_PERSISTENCE,
    foamSize: PATCH[0],
    single: s.single ?? [0, 0, 0, 0],
    cascades: PATCH.map((length, c) => ({ length, kLow: K_EDGES[c]!, kHigh: K_EDGES[c + 1]!, choppy: s.choppy })),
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

/**
 * Albedos. Broadband values of a published table (Wikipedia, "Albedo", sample albedos: desert sand
 * 0.40, green grass 0.25, bare soil 0.17); the wet factor 0.5 is the ratio of the wet and dry sand
 * of Angstrom as Lekner and Dorf 1988 cite it. Grass reflects mostly in the near infrared, so its
 * visible bands are set lower than 0.25. The split into three bands and the rock value are artistic.
 */
export const MATERIALS = {
  sand: [0.46, 0.40, 0.30],
  wetFactor: 0.5,
  rock: [0.2, 0.18, 0.16],
  rockSlope: 0.78,
  grass: [0.075, 0.11, 0.045],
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
  const h0 = significantHeight(s);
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

export const omegaOf = (k: number, depth: number) => Math.sqrt(G * k * Math.tanh(Math.min(k * depth, 20)));
export function groupSpeed(k: number, depth: number) {
  const kh = Math.min(k * depth, 20), t = Math.tanh(kh);
  return (G * (t + kh * (1 - t * t))) / (2 * omegaOf(k, depth));
}
/** TMA depth factor of Kitaigorodskii et al. 1975, in its wavenumber form. */
export function depthFactor(k: number, depth: number) {
  const kh = Math.min(k * depth, 20), t = Math.tanh(kh);
  return (t * t) / (1 + (2 * kh) / Math.sinh(2 * kh));
}
/** Donelan, Hamilton and Hui 1985 with the extension of Banner 1990; r = omega / omega_p. */
export function spreading(r: number, theta: number) {
  const high = 10 ** (-0.4 + 0.8393 * Math.exp(-0.567 * Math.log(r * r)));
  const beta = r < 0.95 ? 2.61 * r ** 1.3 : r < 1.6 ? 2.28 * r ** -1.3 : high;
  const w = theta - 2 * Math.PI * Math.floor(theta / (2 * Math.PI) + 0.5);
  const c = Math.cosh(Math.min(beta * Math.abs(w), 30));
  return beta / (2 * Math.tanh(beta * Math.PI) * c * c);
}
/** Omnidirectional wavenumber spectrum S(k) in m^3: JONSWAP times the depth factor, as a density in k. */
export function spectrumK(s: OceanSettings, k: number) {
  const w = omegaOf(k, s.depth), u = s.wind;
  const alpha = 0.076 * ((u * u) / (s.fetch * G)) ** 0.22;
  const wp = 22 * ((G * G) / (u * s.fetch)) ** (1 / 3);
  const sigma = w <= wp ? 0.07 : 0.09;
  const r = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
  const sw = ((alpha * G * G) / w ** 5) * Math.exp(-1.25 * (wp / w) ** 4) * PEAK_ENHANCEMENT ** r * depthFactor(k, s.depth);
  return { density: sw * groupSpeed(k, s.depth), omega: w, peak: wp };
}
/** Moments of the modelled band [kLow, kHigh]: variance m0 (m^2) and mean square slope. */
export function bandMoments(s: OceanSettings, kLow = 2 * Math.PI / PATCH[0], kHigh: number = K_EDGES[3]) {
  let m0 = 0, mss = 0;
  const steps = 40000, l0 = Math.log(kLow), l1 = Math.log(kHigh);
  for (let i = 0; i < steps; i++) {
    const k = Math.exp(l0 + ((i + 0.5) * (l1 - l0)) / steps);
    const dk = k * ((l1 - l0) / steps);
    const d = spectrumK(s, k).density;
    m0 += d * dk;
    mss += d * k * k * dk;
  }
  return { m0, mss };
}
export function significantHeight(s: OceanSettings) {
  return 4 * Math.sqrt(bandMoments(s).m0);
}
