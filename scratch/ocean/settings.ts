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

