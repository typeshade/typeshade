// Validation C1 to C5: GPU read-backs against f64 references. Runs in the page (mode=validate).
import { array, createDevice } from 'typeshade/runtime';
import { createSim } from './sim.ts';
import probeModule from './src/probe.shade.ts';
import { DEFAULTS, GRAVITY, K_EDGES, N, PATCH, bandMoments, omegaOf, significantHeight, type OceanSettings } from './settings.ts';
import { WATER_INDEX, coxMunk, opticsFor } from './physics.ts';

const plane = N * N;

function fieldStats(spec: Float32Array, windAngle: number) {
  const out = { height: 0, up: 0, cross: 0 };
  const cw = Math.cos(windAngle), sw = Math.sin(windAngle);
  for (let c = 0; c < 3; c++) {
    let h2 = 0, up = 0, cross = 0;
    for (let i = 0; i < plane; i++) {
      const h = spec[((c * 4 + 0) * plane + i) * 2]!;
      const sx = spec[((c * 4 + 1) * plane + i) * 2 + 1]!;
      const sz = spec[((c * 4 + 2) * plane + i) * 2]!;
      h2 += h * h;
      up += (sx * cw + sz * sw) ** 2;
      cross += (-sx * sw + sz * cw) ** 2;
    }
    out.height += h2 / plane; out.up += up / plane; out.cross += cross / plane;
  }
  return out;
}

function exactFresnel(cosI: number, n: number) {
  const sinT = Math.sqrt(1 - cosI * cosI) / n, cosT = Math.sqrt(1 - sinT * sinT);
  const rs = (cosI - n * cosT) / (cosI + n * cosT), rp = (n * cosI - cosT) / (n * cosI + cosT);
  return 0.5 * (rs * rs + rp * rp);
}

export async function validate(log: (line: string) => void) {
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
  const sim = await createSim(device);
  const result: Record<string, unknown> = {};

  for (const wind of [8, 12, 18]) {
    const s: OceanSettings = { ...DEFAULTS, wind };
    await sim.bake(s);
    const mean = { height: 0, up: 0, cross: 0 };
    const times = [3.1, 9.7, 17.3, 26.9];
    for (const t of times) {
      await sim.step(s, t, 0.25);
      const f = fieldStats(Float32Array.from(await sim.spec.read()), s.windAngle);
      mean.height += f.height / times.length; mean.up += f.up / times.length; mean.cross += f.cross / times.length;
    }
    const band = bandMoments(s, 0.5 * (2 * Math.PI) / PATCH[0], K_EDGES[3]);
    const cm = coxMunk(wind);
    const row = {
      wind,
      hsMeasured: 4 * Math.sqrt(mean.height),
      hsSpectrum: 4 * Math.sqrt(band.m0),
      hsPiersonMoskowitz: (0.22 * wind * wind) / GRAVITY,
      mssMeasured: mean.up + mean.cross,
      mssSpectrumBand: band.mss,
      mssCoxMunk: cm.total,
      mssUpwind: mean.up, mssCrosswind: mean.cross,
      coxMunkUpwind: cm.upwind, coxMunkCrosswind: cm.crosswind,
    };
    result[`sea${wind}`] = row;
    log(JSON.stringify(row));
  }

  const phase: Record<string, unknown> = {};
  for (const [name, depth] of [['deep', 200], ['shallow', 2]] as const) {
    const bin = 8, amplitude = 0.25;
    const s: OceanSettings = { ...DEFAULTS, depth, single: [128 + bin, 128, amplitude, 1] };
    await sim.bake(s);
    const k = (bin * 2 * Math.PI) / PATCH[0];
    const angle = async (t: number) => {
      await sim.step(s, t, 0.25);
      const spec = Float32Array.from(await sim.spec.read());
      let c = 0, q = 0, peak = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const h = spec[(y * N + x) * 2]! * ((x + y) & 1 ? -1 : 1);
        const a = (k * x * PATCH[0]) / N;
        c += h * Math.cos(a); q += h * Math.sin(a); peak = Math.max(peak, Math.abs(h));
      }
      return { phase: Math.atan2(q, c), peak };
    };
    const t0 = 1, t1 = 1.5;
    const a = await angle(t0), b = await angle(t1);
    let d = b.phase - a.phase;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const measured = Math.abs(d) / (t1 - t0) / k;
    const expected = omegaOf(k, depth) / k;
    phase[name] = { depth, k, wavelength: (2 * Math.PI) / k, kh: k * depth, measured, expected, relativeError: measured / expected - 1, direction: Math.sign(d), amplitudeRead: a.peak, amplitudeSet: amplitude };
    log(JSON.stringify(phase[name]));
  }
  result.phaseSpeed = phase;

  const program = device.load(probeModule);
  const probe = await program.compute('opticsProbe');
  const angles = [0, 45, 80], depths = [1, 5, 20];
  const rows = [0, 1, 2].map((i) => [Math.cos((angles[i]! * Math.PI) / 180), depths[i]!, 0, 0]);
  while (rows.length < 8) rows.push([1, 0, 0, 0]);
  const probeIn = array(Float32Array.from(rows.flat())), probeOut = array(64, 'f32');
  const O = opticsFor(0.2, DEFAULTS);
  const f = device.frame();
  f.dispatch(probe, { O, probeIn, probeOut } as never, [1, 1, 1]);
  await f.submit();
  const got = Float32Array.from(await probeOut.read());
  result.fresnel = angles.map((deg, i) => {
    const c = Math.cos((deg * Math.PI) / 180), f0 = ((WATER_INDEX - 1) / (WATER_INDEX + 1)) ** 2;
    return { deg, gpuExact: got[i * 8]!, f64Exact: exactFresnel(c, WATER_INDEX), gpuSchlick: got[i * 8 + 1]!, f64Schlick: f0 + (1 - f0) * (1 - c) ** 5 };
  });
  result.attenuation = { perMetre: O.attenuation, bandsNm: [680, 550, 440], chlorophyll: 0.2 };
  result.transmittance = depths.map((z, i) => ({
    depth: z,
    gpu: [got[i * 8 + 4]!, got[i * 8 + 5]!, got[i * 8 + 6]!],
    f64: O.attenuation.map((kd) => Math.exp(-kd * z)),
    pureWater: [0.46543, 0.05746, 0.00885].map((kw) => Math.exp(-kw * z)),
  }));
  log(JSON.stringify(result.fresnel));
  log(JSON.stringify(result.transmittance));
  return result;
}
