// Constants of the optics and of the atmosphere, each with its source. `sources/*.md` has the
// citation, the page that was read and the status of each value. Bands: 680, 550, 440 nm.
import { GRAVITY, K_EDGES, PATCH, TERRAIN, bandMoments, groupSpeed, omegaOf, seaState, significantHeight, type OceanSettings } from './settings.ts';

export const BANDS_NM = [680, 550, 440] as const;
/** Refractive index of water (the brief asks for 1.33; the Ocean Optics Web Book fit gives 1.334 at 550 nm). */
export const WATER_INDEX = 1.33;
/** Morel and Maritorena 2001, Table 2: Kd = Kw + chi Chl^e, 1/m, Chl in mg/m^3. */
const KW = [0.46543, 0.05746, 0.00885];
const CHI = [0.0505, 0.04111, 0.10963];
const EXPONENT = [0.693, 0.64927, 0.67175];
/** Morel 1974: scattering of pure sea water, 0.00288 1/m at 500 nm, power -4.32. */
const pureScattering = (nm: number) => 0.00288 * (500 / nm) ** 4.32;
/** Petzold average particle: backscatter fraction 0.0183; Henyey-Greenstein g 0.924 (Mobley, Sundman, Boss 2002). */
const PARTICLE_BACK = 0.0183;
const PARTICLE_G = 0.924;
/** Morel and Maritorena 2001, Eq. 7: R = f bb / a with f = 0.33. */
const REFLECTANCE_F = 0.33;
/** Foam reflectance. Moore, Voss, Gordon 1998 report 50% to 100% as used before them; 0.55 (Whitlock et al. 1982) was not read on a fetched page. */
export const FOAM_ALBEDO = 0.55;
/** Extraterrestrial solar irradiance, W m^-2 nm^-1 (ASTM G173 ETR, binned in Bruneton 2017 demo.cc). */
const SOLAR = [1.474, 1.8504, 1.91198];

/**
 * Suspended mineral particles, per g/m^3, at 680, 550 and 440 nm. Absorption 0.041 m^2/g at 443 nm
 * with the exponential slope 0.0123 /nm and scattering 0.5 m^2/g (Babin et al. 2003, J. Geophys.
 * Res. 108 C7 and Limnol. Oceanogr. 48); backscatter share 0.019. From memory; not read again.
 */
export const SEDIMENT = {
  absorption: BANDS_NM.map((nm) => 0.041 * Math.exp(-0.0123 * (nm - 443))),
  scattering: 0.5,
  backscatter: 0.5 * 0.019,
};

/** `sediment` is the mineral particles through the whole sea, g/m^3. */
export function opticsFor(chlorophyll: number, ocean: OceanSettings, sediment = 0) {
  const nu = chlorophyll < 2 ? 0.5 * (Math.log10(chlorophyll) - 0.3) : 0;
  const particle = BANDS_NM.map((nm) => 0.416 * chlorophyll ** 0.766 * (nm / 550) ** nu);
  const pure = BANDS_NM.map(pureScattering);
  const attenuation = BANDS_NM.map((_, i) => KW[i]! + CHI[i]! * chlorophyll ** EXPONENT[i]! + sediment * (SEDIMENT.absorption[i]! + SEDIMENT.backscatter));
  const resolved = bandMoments(ocean).mss;
  const wind = coxMunk(ocean.wind);
  return {
    attenuation,
    index: WATER_INDEX,
    scattering: pure.map((b, i) => b + particle[i]! + sediment * SEDIMENT.scattering),
    particleG: PARTICLE_G,
    backscatter: pure.map((b, i) => 0.5 * b + PARTICLE_BACK * particle[i]! + sediment * SEDIMENT.backscatter),
    subgridSlope: Math.max(coxMunk(ocean.wind).total - resolved, 0.002),
    particleScattering: particle.map((p) => p + sediment * SEDIMENT.scattering),
    foamAlbedo: FOAM_ALBEDO,
    white: SOLAR,
    reflectanceFactor: REFLECTANCE_F,
    upwindShare: wind.upwind / (wind.upwind + wind.crosswind),
  };
}

/** Cox and Munk 1954, clean surface; W is the wind at 12.5 m, 0.98 W = U10 (log profile). */
export function coxMunk(u10: number) {
  const w = u10 / 0.98;
  return { total: 0.003 + 0.00512 * w, upwind: 0.00316 * w, crosswind: 0.003 + 0.00192 * w };
}

/** Bruneton 2017 (demo.cc): Rayleigh, Mie, ozone, radii and sun radius. Lengths in m. */
export function atmosphereFor(sunDir: readonly number[]) {
  const sunRadius = 0.004675;
  return {
    rayleigh: [5.8e-6, 1.36e-5, 3.31e-5],
    rayleighHeight: 8000,
    ozone: [6.5e-10, 1.88e-9, 8.5e-11],
    mieHeight: 1200,
    solar: SOLAR,
    mieScattering: 4.0e-6,
    sunDir,
    mieExtinction: 4.44e-6,
    mieG: 0.8,
    bottom: 6360000,
    top: 6420000,
    sunCosRadius: Math.cos(sunRadius),
    sunSolidAngle: Math.PI * sunRadius * sunRadius,
    observer: 10,
    haze: 0,
    tile: [0, 0],
  };
}
export const SOLAR_IRRADIANCE = SOLAR;

/** Wavenumber of the angular frequency w at the depth h (Newton on the linear dispersion relation). */
export function wavenumber(w: number, h: number) {
  let k = (w * w) / GRAVITY;
  for (let i = 0; i < 40; i++) {
    const f = omegaOf(k, h) ** 2 - w * w;
    const d = 2 * omegaOf(k, h) * groupSpeed(k, h);
    k = Math.max(k - f / d, 1e-6);
  }
  return k;
}

/** Thornton and Guza 1983: Hrms = 0.42 h in the saturated surf zone, so Hs = sqrt(2) 0.42 h. */
export const SATURATION = Math.SQRT2 * 0.42;
export const SHOAL_DEPTH = 32;
/** Amplitude factor against the local depth: linear shoaling of the peak, limited by breaking. */
export function shoalTables(ocean: OceanSettings) {
  const wp = 2 * Math.PI * seaState(ocean).peakFrequency;
  const hs = significantHeight(ocean);
  const offshore = groupSpeed(wavenumber(wp, ocean.depth), ocean.depth);
  const shoal: number[] = [], breaking: number[] = [];
  for (let i = 0; i < 32; i++) {
    const h = Math.max((i / 31) ** 2 * SHOAL_DEPTH, 1e-3);
    const ks = Math.min(Math.sqrt(offshore / groupSpeed(wavenumber(wp, h), h)), 3);
    const limit = (SATURATION * h) / hs;
    shoal.push(i === 0 ? 0 : Math.min(ks, limit));
    breaking.push(Math.min(Math.max((ks / limit - 0.8) / 0.4, 0), 1));
  }
  return { shoal, breaking, shoalDepth: SHOAL_DEPTH, hs, peakOmega: wp };
}

export function cascadesFor(ocean: OceanSettings) {
  const kp = wavenumber(2 * Math.PI * seaState(ocean).peakFrequency, ocean.depth);
  return PATCH.map((length, c) => {
    const lo = Math.max(K_EDGES[c]!, (2 * Math.PI) / length), hi = K_EDGES[c + 1]!;
    return {
      length,
      shortWave: (2 * Math.PI) / hi,
      longWave: (2 * Math.PI) / (c === 0 ? kp : Math.sqrt(lo * hi)),
      variance: bandMoments(ocean, lo, hi).mss,
    };
  });
}
export { TERRAIN };
