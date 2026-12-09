import { buildWorld, refDefaults, sunCone, fresnelExact, runProbe, runWaveProbe, reduceRadiance, surfaceBound, type Ctx, type World } from './ptcommon.ts';
import { opticsFor } from './physics.ts';

const N = 1.33;
const PI = Math.PI;
const phaseHG = (c: number, g: number) => (1 - g * g) / (4 * PI * (1 + g * g - 2 * g * c) ** 1.5);
const phaseW = (c: number) => (3 / (16 * PI)) * (1 + c * c);
const TT = { alpha: 0.99483, forward: 0.93496, back: -0.39491 };
const phaseTT = (c: number) => TT.alpha * phaseHG(c, TT.forward) + (1 - TT.alpha) * phaseHG(c, TT.back);
const backTT = (a: number, g1: number, g2: number) => { const hg = (g: number) => 0.5 * (1 - ((1 - g * g) / (2 * g)) * (1 / (1 - g) - 1 / Math.sqrt(1 + g * g))); return a * hg(g1) + (1 - a) * hg(g2); };
const norm = (v: number[]) => { const l = Math.hypot(...v); return v.map((x) => x / l); };

interface Case { name: string; expected: number[]; got: number[]; sem?: number[]; tol: number; }

export async function refcheck(ctx: Ctx) {
  const { params, out } = ctx;
  const sub = params.get('sub') ?? 'all';
  const cam: any = { azimuth: 0, elevation: 0.3, radius: 10, height: 1 };
  const st = { sunElevation: 0.5, sunAzimuth: 2.9, exposure: 1, chlorophyll: 0.2 };
  const w = await buildWorld(ctx, 32, 32, st, cam);
  const report: string[] = [];
  let fail = false;
  const line = (s: string) => { report.push(s); console.log(s); };
  const verdict = (c: Case) => {
    let ok = true;
    for (let i = 0; i < 3; i++) {
      const rel = c.got[i]! / c.expected[i]! - 1;
      const z = c.sem ? (c.got[i]! - c.expected[i]!) / c.sem[i]! : 0;
      const pass = Math.abs(rel) < c.tol;
      ok = ok && pass;
      line(`  ${['R', 'G', 'B'][i]}: expected ${c.expected[i]!.toExponential(6)} got ${c.got[i]!.toExponential(6)}${c.sem ? ` (sem ${c.sem[i]!.toExponential(2)}, z ${z.toFixed(2)})` : ''} rel ${(rel * 100).toFixed(4)}% tolerance ${(c.tol * 100).toFixed(2)}% ${pass ? 'PASS' : 'FAIL'}`);
    }
    if (!ok) fail = true;
    line(`${c.name}: ${ok ? 'PASS' : 'FAIL'}`);
  };
  const setSun = async (el: number) => {
    w.st.sunElevation = el;
    await w.scene.lightFor(w.st);
    const V = w.view(cam);
    const A = (await import('./physics.ts')).atmosphereFor(w.scene.sunOf(w.st));
    return { V, A };
  };
  const bindingsFor = async (el: number, Oover: any, Rover: any, open = false) => {
    const { V, A } = await setSun(el);
    const O = { ...w.O, ...Oover };
    const R = { ...refDefaults(32, 32, V), bound: surfaceBound(V, open) + 1, phaseMode: Number(params.get('phase') ?? 1), ...Rover };
    return { b: { ...w.shared, V, A, O, R } as Record<string, unknown>, V, O, R };
  };
  line(`refcheck sub=${sub} sun elevation start ${st.sunElevation}, chlorophyll 0.2, Chrome ${navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0]}`);

  const run = async (b: Record<string, unknown>, groups = 32, frames = 2, per = 2048) => reduceRadiance(await runWaveProbe(w, b, groups, frames * per), groups * 64);
  const tight = (V: any) => sunCone(V.sunDir[1], N) * Number(params.get('conescale') ?? 1);
  const flatTest = { flat: 1, open: 0, bed: 2, bedDepth: 3, aerialOn: 0, skyScale: 0, sunScale: 1, origin: [0, 6, 0], direction: norm([0.45, -0.55, 0.25]), seed: 11 };
  const dir = flatTest.direction;

  if (sub === 'a' || sub === 'all') {
    line('== refcheck-a: scattering off, flat surface, flat Lambertian bed at 3 m depth, sun only');
    const rho = [0.8, 0.5, 0.3];
    const no = { scattering: [0, 0, 0], particleScattering: [0, 0, 0], backscatter: [0, 0, 0] };
    const { b, V, O } = await bindingsFor(Number(params.get('el') ?? 0.5), no, { ...flatTest, rule: 0, bedColor: rho, maxOrders: 4, coneAngle: 0.01, coneMix: Number(params.get('conemix') ?? 0.5), extra: 1 });
    (b.R as any).coneAngle = tight(V);
    const sun = V.sunDir as number[];
    const cosTs = Math.sqrt(1 - (1 - sun[1]! ** 2) / N ** 2), cosTv = Math.sqrt(1 - (1 - dir[1]! ** 2) / N ** 2);
    const Fs = fresnelExact(sun[1]!, N), Fv = fresnelExact(-dir[1]!, N);
    const expected = [0, 1, 2].map((c) => ((1 - Fv) / (N * N)) * (rho[c]! / PI) * V.sunIrradiance[c] * sun[1]! * (1 - Fs) * Math.exp(-O.attenuation[c] * 3 * (1 / cosTs + 1 / cosTv)));
    const r = await run(b);
    line(`  sun y ${sun[1]!.toFixed(5)}, F_sun ${Fs.toFixed(6)}, F_view ${Fv.toFixed(6)}, 1/n^2 ${(1 / N ** 2).toFixed(6)}, a = Kd ${O.attenuation.map((v: number) => v.toFixed(4))}, samples ${r.count}, lost ${r.lost}, stuck ${r.stuck}`);
    line('  expected = (1-F_v)/n^2 * rho/pi * E_sun * sin(el) * (1-F_s) * exp(-Kd * D * (1/cos_ts + 1/cos_tv))');
    verdict({ name: 'refcheck-a (first bed bounce only, extra = 1)', expected, got: r.mean, sem: r.sem, tol: 0.01 });
    const full = { ...(b.R as object), extra: 0 };
    const rf = await run({ ...b, R: full });
    const series = [0, 1, 2].map((c) => {
      let k = 0;
      const steps = 20000;
      for (let i = 0; i < steps; i++) {
        const th = ((i + 0.5) / steps) * (PI / 2), cth = Math.cos(th);
        const sinT = N * Math.sin(th);
        const F = sinT >= 1 ? 1 : fresnelExact(Math.sqrt(1 - sinT * sinT), N);
        k += 2 * Math.sin(th) * cth * F * Math.exp((-2 * O.attenuation[c] * 3) / cth) * (PI / 2 / steps);
      }
      return { k, gain: 1 / (1 - rho[c]! * k) };
    });
    line(`  interreflection between the bed and the underside of the surface: K = ${series.map((s) => s.k.toFixed(5))}, 1/(1 - rho K) = ${series.map((s) => s.gain.toFixed(5))}`);
    verdict({ name: 'refcheck-a (unlimited bed bounces vs expected / (1 - rho K))', expected: expected.map((e, c) => e * series[c]!.gain), got: rf.mean, sem: rf.sem, tol: 0.01 });
  }

  if (sub === 'b' || sub === 'all') {
    line('== refcheck-b: flat surface, one scattering order, black bed at 3 m, sun only; tracer order 1 against the closed form inScatter and f64 quadrature');
    const base = opticsFor(0.2, w.ocean);
    const grey = params.get('grey') === '1';
    const g3 = (v: number[]) => (grey ? [v[1]!, v[1]!, v[1]!] : v);
    const Obeam = { attenuation: g3(base.attenuation.map((k: number, i: number) => k + base.scattering[i]!)), scattering: g3(base.scattering), particleScattering: g3(base.particleScattering), backscatter: g3(base.backscatter) };
    const { b, V, O } = await bindingsFor(Number(params.get('el') ?? 0.5), Obeam, { ...flatTest, rule: 1, bedScale: 0, bedColor: [1, 1, 1], maxOrders: 1, coneMix: Number(params.get('conemix') ?? 0.5) });
    (b.R as any).coneAngle = tight(V);
    const sun = V.sunDir as number[];
    const cosTs = Math.sqrt(1 - (1 - sun[1]! ** 2) / N ** 2), cosTv = Math.sqrt(1 - (1 - dir[1]! ** 2) / N ** 2);
    const sunIn = [-sun[0]! / N, -cosTs, -sun[2]! / N], viewIn = [dir[0]! / N, -cosTv, dir[2]! / N];
    const cosScatter = -(sunIn[0]! * viewIn[0]! + sunIn[1]! * viewIn[1]! + sunIn[2]! * viewIn[2]!) * -1 * -1;
    const cs = sunIn[0]! * -viewIn[0]! + sunIn[1]! * -viewIn[1]! + sunIn[2]! * -viewIn[2]!;
    const Fs = fresnelExact(sun[1]!, N), Fv = fresnelExact(-dir[1]!, N);
    const path = 3 / cosTv;
    const closed: number[] = [], quad: number[] = [];
    for (let c = 0; c < 3; c++) {
      const bt = O.scattering[c], bp = O.particleScattering[c], k = O.attenuation[c];
      const towards = (bt - bp) * phaseW(cs) + bp * (params.get('phase') === '0' ? phaseHG(cs, O.particleG) : phaseTT(cs));
      const beam = V.sunIrradiance[c] * (1 - Fs) * (sun[1]! / cosTs);
      const rate = k * (1 + cosTv / cosTs);
      const leave = (1 - Fv) / (N * N);
      closed.push(leave * beam * towards * (1 - Math.exp(-rate * path)) / rate);
      const steps = 20000, h = path / steps;
      let s = 0;
      for (let i = 0; i <= steps; i++) s += (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2) * Math.exp(-rate * i * h);
      quad.push(leave * beam * towards * (s * h) / 3);
    }
    void cosScatter;
    const r = await run(b, 32, 4, 2048);
    line(`  scattering angle cosine ${cs.toFixed(5)}, path to bed ${path.toFixed(4)} m, c = Kd + b = ${O.attenuation.map((v: number) => v.toFixed(4))}, b = ${O.scattering.map((v: number) => v.toFixed(4))}, samples ${r.count}, lost ${r.lost}, stuck ${r.stuck}`);
    line(`  closed form inScatter (f64) ${closed.map((v) => v.toExponential(6))}`);
    line(`  f64 quadrature (Simpson, 20000 steps) ${quad.map((v) => v.toExponential(6))}; closed/quadrature - 1: ${closed.map((v, i) => (v / quad[i]! - 1).toExponential(2))}`);
    line(`  tracer order 0 (should be 0): ${r.orders[0]!.map((v) => v.toExponential(2))}`);
    verdict({ name: 'refcheck-b (tracer order 1 vs quadrature)', expected: quad, got: r.orders[1]!, sem: r.sem, tol: 0.01 });
    verdict({ name: 'refcheck-b (closed form vs quadrature)', expected: quad, got: closed, tol: 1e-4 });
  }

  const tally = async (el: number, Oover: any, Rover: any, entry: string, open: boolean, photons: number, groups = 64, frames = 4) => {
    const { b, V, O, R } = await bindingsFor(el, Oover, Rover, open);
    void O; void R;
    const data = await runProbe(w, entry, b, groups, frames, photons, 3, 63);
    const sums = Array.from({ length: 3 }, () => new Array(12).fill(0) as number[]);
    for (let t = 0; t < groups * 63; t++) {
      const c = t % 3;
      for (let s = 0; s < 3; s++) for (let k = 0; k < 4; k++) sums[c]![s * 4 + k]! += data[(t * 3 + s) * 4 + k]!;
    }
    return { sums, V };
  };

  if (sub === 'c' || sub === 'all') {
    line('== refcheck-c: energy conservation through the surface (a = 0), photons from the sun direction, no bed');
    const zero = { attenuation: [0, 0, 0], scattering: [0, 0, 0], particleScattering: [0, 0, 0], backscatter: [0, 0, 0] };
    for (const wavy of [false, true]) {
      const { sums, V } = await tally(0.5, zero, { rule: 1, bed: 0, flat: wavy ? 0 : 1, open: wavy ? 1 : 0, maxOrders: 64, size: [200, 200] }, 'energyProbe', wavy, 512, 32, 4);
      const F = fresnelExact(V.sunDir[1], N);
      let ok = true;
      for (let c = 0; c < 3; c++) {
        const s = sums[c]!, n = s[10]!;
        const closure = (s[3]! + s[4]! + s[2]! + s[6]! + s[7]!) / n;
        const reflectedFirst = s[8]! / n, meanF = s[9]! / n;
        const sigma = Math.sqrt(meanF * (1 - meanF) / n);
        const pass = Math.abs(closure - 1) < 1e-9 && Math.abs(reflectedFirst - meanF) < 4 * sigma + 1e-6 && (s[6]! + s[7]!) / n < 1e-4;
        ok = ok && pass;
        line(`  ${wavy ? 'wavy (open sea, real FFT cascades)' : 'flat'} ch ${c}: photons ${n}, escaped to sky (reflected) ${(s[3]! / n).toFixed(6)}, buried (transmitted) ${(s[4]! / n).toFixed(6)}, reflected + transmitted = ${closure.toFixed(9)}, lost ${s[6]}, capped ${s[5]}; first hit reflected ${reflectedFirst.toFixed(6)} vs mean Fresnel ${meanF.toFixed(6)} (sigma ${sigma.toExponential(2)})${wavy ? '' : ` vs exact F(sun) ${F.toFixed(6)}; escaped ${(s[3]! / n).toFixed(6)}`} ${pass ? 'PASS' : 'FAIL'}`);
      }
      if (!ok) fail = true;
    }
    const base = opticsFor(0.2, w.ocean);
    const conservative = { attenuation: base.scattering, particleScattering: base.particleScattering, scattering: base.scattering, backscatter: base.backscatter };
    for (const cap of [100, 1000]) {
      const { sums } = await tally(0.5, conservative, { rule: 1, bed: 0, flat: 1, open: 0, maxOrders: cap, size: [200, 200] }, 'energyProbe', false, 128, 32, 2);
      for (let c = 0; c < 3; c++) {
        const s = sums[c]!, n = s[10]!;
        line(`  a = 0, b = ${base.scattering[c]!.toFixed(4)} (semi-infinite, flat), event cap ${cap}, ch ${c}: photons ${n}, escaped ${(s[3]! / n).toFixed(6)}, capped (still inside) ${(s[5]! / n).toFixed(6)}, absorbed ${s[2]}, sum ${((s[3]! + s[5]! + s[2]! + s[4]! + s[6]!) / n).toFixed(6)}, mean scatters ${(s[7]! / n).toFixed(2)}`);
      }
    }
    line(`refcheck-c: ${fail ? 'FAIL' : 'PASS'}`);
  }

  if (sub === 'd' || sub === 'all') {
    line('== refcheck-d: deep homogeneous water, flat surface, no bed, sun only: R(0-) = Eu/Ed against f bb/a (a = Kd - bb, the definition of deepReflectance)');
    for (const chl of [0.02, 0.2, 1]) {
      for (const [zenithDeg, el] of [[0, PI / 2], [30, PI / 2 - (30 * PI) / 180]] as const) {
        const O = opticsFor(chl, w.ocean);
        const { sums } = await tally(el, O, { rule: 0, bed: 0, flat: 1, open: 0, size: [100, 100], phaseMode: Number(params.get('phase') ?? 1) }, 'fluxProbe', false, 512, 63, 8);
        for (let c = 0; c < 3; c++) {
          const s = sums[c]!, n = s[10]!;
          const Ed = n + s[1]!;
          const R = s[0]! / Ed;
          const a = O.attenuation[c]! - O.backscatter[c]!;
          const f = (R * a) / O.backscatter[c]!;
          const sigmaR = Math.sqrt(R * (1 - R) / Ed);
          line(`  chl ${chl} zenith ${zenithDeg} deg band ${['680', '550', '440'][c]} nm: photons ${n}, Eu/Ed = ${R.toFixed(6)} (sigma ${sigmaR.toExponential(2)}), a = ${a.toFixed(5)}, b = ${O.scattering[c]!.toFixed(5)}, bb = ${O.backscatter[c]!.toFixed(5)}, bb/a = ${(O.backscatter[c]! / a).toFixed(5)}, present R = 0.33 bb/a = ${(0.33 * O.backscatter[c]! / a).toFixed(6)}, f = R a / bb = ${f.toFixed(4)}, capped ${s[5]}`);
          const mu0 = Math.sqrt(1 - ((1 - Math.cos((zenithDeg * PI) / 180) ** 2) / N ** 2));
          const kirk = 0.975 - 0.629 * mu0;
          const ratio = O.scattering[c]! / a;
          const inRange = ratio >= 1 && ratio <= 12;
          const pass = Math.abs(f / kirk - 1) < 0.15;
          if (inRange && !pass) fail = true;
          const gg = O.particleG, hgBack = params.get('phase') === '0' ? 0.5 * (1 - ((1 - gg * gg) / (2 * gg)) * (1 / (1 - gg) - 1 / Math.sqrt(1 + gg * gg))) : backTT(TT.alpha, TT.forward, TT.back);
          const bbImplied = 0.5 * (O.scattering[c]! - O.particleScattering[c]!) + hgBack * O.particleScattering[c]!;
          line(`  [backscatter implied by the sampled phase functions: molecular 0.5 b_m + particle backscatter fraction (${params.get('phase') === '0' ? 'HG g ' + gg : 'two-term HG'}) ${hgBack.toFixed(5)} * b_p = ${bbImplied.toFixed(5)} against O.backscatter ${O.backscatter[c]!.toFixed(5)}; R a / bb_implied = ${((R * a) / bbImplied).toFixed(4)}]`);
          line(`  [Kirk 1984 Eq. 16: f = 0.975 - 0.629 mu0 = ${kirk.toFixed(4)}; b/a = ${ratio.toFixed(2)} (fit range 1 to 12: ${inRange}); f / f_Kirk - 1 = ${(f / kirk - 1).toFixed(4)}; tolerance 15%: ${inRange ? (pass ? 'PASS' : 'FAIL') : 'outside the range of the published fit, not judged'}]`);
        }
      }
    }
    line('  sources: Kirk 1984 (Limnol. Oceanogr. 29:350-356, Eq. 16, Petzold phase function, b/a 1 to 12, flat surface, Monte Carlo); Gordon, Brown, Jacobs 1975 constant 0.32 for zenith sun, 0.37 overcast (as Kirk 1984 quotes it); Kirk 1981a 0.328; Prieur 1976 0.33; the present code uses 0.33 (Morel and Maritorena 2001 Eq. 7)');
  }

  if (sub === 'e' || sub === 'all') {
    line('== refcheck-e: accuracy of the inverse map x -> g (surface point x = g + D(g)), residual |g + a D(g) - x| after 2 Newton steps, 262144 random points, open sea');
    const { b } = await bindingsFor(0.5, {}, { open: 1, size: [300, 300] }, true);
    const data = await runProbe(w, 'inverseProbe', b, 64, 4, 1024, 1, 64);
    let worst = 0, sum = 0, count = 0;
    for (let t = 0; t < 64 * 64; t++) { worst = Math.max(worst, data[t * 4]!); sum += data[t * 4 + 1]!; count += data[t * 4 + 2]!; }
    line(`  mean residual ${(sum / count).toExponential(3)} m, worst ${worst.toExponential(3)} m over ${count} points`);
    line(`  choppy displacement scale: Hs ${w.V.hs.toFixed(3)} m`);
  }

  out.report = report;
  out.fail = fail;
  out.done = true;
}
