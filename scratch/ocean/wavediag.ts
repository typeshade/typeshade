// Diagnostics of the wave shape: direction, cascades, choppiness. Runs in the page (mode=wavediag).
import { createDevice } from 'typeshade/runtime';
import { createSim } from './sim.ts';
import { DEFAULTS, GRAVITY, K_EDGES, N, PATCH, bandMoments, omegaOf, spreading, type OceanSettings } from './settings.ts';

const plane = N * N;
const sign = (x: number, y: number) => ((x + y) & 1 ? -1 : 1);

function png(width: number, height: number, paint: (x: number, y: number) => [number, number, number]) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const img = new ImageData(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) img.data.set([...paint(x, y), 255], (y * width + x) * 4);
  const g = c.getContext('2d')!;
  g.putImageData(img, 0, 0);
  return { c, g };
}

export async function waveDiag(wind: number, log: (l: string) => void) {
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
  const sim = await createSim(device);
  const s: OceanSettings = { ...DEFAULTS, wind, windAngle: 0 };
  await sim.bake(s);
  const h0 = Float32Array.from(await sim.h0.read());
  await sim.step(s, 7.3, 0.25);
  const spec = Float32Array.from(await sim.spec.read());
  const field = (c: number, f: number, part: 0 | 1) => (x: number, y: number) => spec[((c * 4 + f) * plane + y * N + x) * 2 + part]! * sign(x, y);
  const out: Record<string, unknown> = { wind };

  // 1. direction: energy of each cascade with and against the wind (wind along +x).
  const direction = [0, 1, 2].map((c) => {
    let along = 0, against = 0, cross = 0;
    for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) {
      const i = ((c * N + y) * N + x) * 4;
      const e = h0[i]! ** 2 + h0[i + 1]! ** 2;
      const kx = x - 128, ky = y - 128;
      if (kx > 0) along += e; else against += e;
      if (Math.abs(ky) > Math.abs(kx)) cross += e;
    }
    return { cascade: c, against: against / (along + against), beyond45deg: cross / (along + against) };
  });
  out.direction = direction;

  // 2. cascades: k range and share of m0, measured and from the spectrum.
  const variance = [0, 1, 2].map((c) => { let v = 0; const h = field(c, 0, 0); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) v += h(x, y) ** 2; return v / plane; });
  const total = variance.reduce((a, b) => a + b, 0);
  out.cascades = [0, 1, 2].map((c) => {
    const lo = Math.max(K_EDGES[c]!, 0.5 * (2 * Math.PI) / PATCH[c]!), hi = K_EDGES[c + 1]!;
    return { cascade: c, patch: PATCH[c], kLow: K_EDGES[c], kHigh: hi, nyquist: (Math.PI * N) / PATCH[c]!, shareMeasured: variance[c]! / total, shareSpectrum: bandMoments(s, lo, hi).m0 / bandMoments(s, 0.5 * (2 * Math.PI) / PATCH[0], K_EDGES[3]).m0 };
  });

  // 4. choppiness: the surface of cascade 0 at its displaced positions, binned on the grid.
  const shown = await sim.disp.readFloats();
  const height = (x: number, y: number) => shown[(y * N + x) * 4 + 1]!, dx = (x: number, y: number) => shown[(y * N + x) * 4]!, dz = (x: number, y: number) => shown[(y * N + x) * 4 + 2]!;
  const sum = new Float64Array(plane), count = new Float64Array(plane);
  const cell = PATCH[0] / N;
  let m2 = 0, m3 = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const h = height(x, y);
    m2 += h * h; m3 += h * h * h;
    const px = ((Math.round(x + dx(x, y) / cell) % N) + N) % N, py = ((Math.round(y + dz(x, y) / cell) % N) + N) % N;
    sum[py * N + px]! += h; count[py * N + px]!++;
  }
  const lagrangianSkew = m3 / plane / (m2 / plane) ** 1.5;
  // Elevation at fixed positions: each row is the polyline (x + dx, h), read at uniform x.
  const eta: number[] = [];
  for (let y = 0; y < N; y++) {
    let j = 0;
    for (let u = 2 * cell; u < (N - 3) * cell; u += cell / 4) {
      while (j < N - 2 && (j + 1) * cell + dx(j + 1, y) < u) j++;
      const xa = j * cell + dx(j, y), xb = (j + 1) * cell + dx(j + 1, y);
      if (u < xa || xb <= xa) continue;
      const t = (u - xa) / (xb - xa);
      eta.push(height(j, y) * (1 - t) + height(j + 1, y) * t);
    }
  }
  const n = eta.length;
  let mean = 0; for (const v of eta) mean += v / n;
  let e2 = 0, e3 = 0;
  for (const v of eta) { e2 += (v - mean) ** 2; e3 += (v - mean) ** 3; }
  out.skewness = { atParticleLabels: lagrangianSkew, atFixedPositions: e3 / n / (e2 / n) ** 1.5, samples: n };
  let crest = 0, trough = 0, cn = 0, tn = 0;
  for (let y = 0; y < N; y++) for (let x = 1; x < N - 1; x++) {
    const a = height(x - 1, y), b = height(x, y), c2 = height(x + 1, y);
    const xa = (x - 1) * cell + dx(x - 1, y), xb = x * cell + dx(x, y), xc = (x + 1) * cell + dx(x + 1, y);
    if (b > a && b > c2) { crest += xc - xa; cn++; }
    if (b < a && b < c2) { trough += xc - xa; tn++; }
  }
  out.spacing = { atCrests: crest / cn / (2 * cell), atTroughs: trough / tn / (2 * cell) };

  // 7. slopes: the slope field against a central difference of the height field (cascade 0).
  const slopeX = field(0, 1, 1);
  let ss = 0, sd = 0, dd = 0;
  for (let y = 0; y < N; y++) for (let x = 1; x < N - 1; x++) {
    const d = (height(x + 1, y) - height(x - 1, y)) / (2 * cell), v = slopeX(x, y);
    ss += v * v; sd += v * d; dd += d * d;
  }
  out.slopeCheck = { correlation: sd / Math.sqrt(ss * dd), ratio: Math.sqrt(dd / ss) };

  // 8. directional spread per band of r = omega / omega_p: measured from h0, against the formula.
  const wp = 22 * ((GRAVITY * GRAVITY) / (wind * s.fetch)) ** (1 / 3);
  const edges = [0.56, 0.95, 1.6, 2.5, 4, 6, 10, 20, 60];
  const bins = edges.slice(0, -1).map(() => ({ e: 0, e2: 0, against: 0, rMean: 0 }));
  for (let c = 0; c < 3; c++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const kx = (x - 128) * 2 * Math.PI / PATCH[c]!, ky = (y - 128) * 2 * Math.PI / PATCH[c]!;
    const k = Math.hypot(kx, ky);
    if (k < K_EDGES[c]! || k >= K_EDGES[c + 1]! || k < 1e-5) continue;
    const i = ((c * N + y) * N + x) * 4, e = h0[i]! ** 2 + h0[i + 1]! ** 2;
    const r = omegaOf(k, s.depth) / wp, b = edges.findIndex((v, j) => r >= v && r < edges[j + 1]!);
    if (b < 0 || b >= bins.length) continue;
    const th = Math.atan2(ky, kx);
    bins[b]!.e += e; bins[b]!.e2 += e * th * th; bins[b]!.rMean += e * r; if (Math.abs(th) > Math.PI / 2) bins[b]!.against += e;
  }
  out.spreadBands = bins.map((b, j) => {
    const rm = b.rMean / b.e;
    let m2 = 0, m0 = 0, ag = 0;
    for (let t = -Math.PI; t < Math.PI; t += 0.002) { const d = spreading(rm, t); m0 += d; m2 += d * t * t; if (Math.abs(t) > Math.PI / 2) ag += d; }
    return { rLow: edges[j], rHigh: edges[j + 1], r: rm, rmsMeasured: Math.sqrt(b.e2 / b.e), rmsFormula: Math.sqrt(m2 / m0), againstMeasured: b.against / b.e, againstFormula: ag / m0 };
  });

  // 9. moments over six times: elevation at fixed positions (cascade 0), slopes at fixed world points (three cascades).
  const moments = (v: number[]) => { const n = v.length; let m = 0; for (const a of v) m += a / n; let a2 = 0, a3 = 0, a4 = 0; for (const a of v) { const d = a - m; a2 += d * d; a3 += d ** 3; a4 += d ** 4; } a2 /= n; return { sd: Math.sqrt(a2), skew: a3 / n / a2 ** 1.5, exKurt: a4 / n / (a2 * a2) - 3 }; };
  const bil = (c: number, f: number, part: 0 | 1, u: number, v: number) => {
    const g = field(c, f, part), fx = ((u / PATCH[c]! % 1) + 1) % 1 * N, fy = ((v / PATCH[c]! % 1) + 1) % 1 * N;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, x1 = (x0 + 1) % N, y1 = (y0 + 1) % N;
    return (g(x0, y0) * (1 - tx) + g(x1, y0) * tx) * (1 - ty) + (g(x0, y1) * (1 - tx) + g(x1, y1) * tx) * ty;
  };
  const etaAll: number[] = [], sxAll: number[] = [], szAll: number[] = [];
  const perTime: unknown[] = [];
  for (let k = 0; k < 6; k++) {
    const T = 7.3 + 37 * k;
    await sim.step(s, T, 0.25);
    const sp2 = Float32Array.from(await sim.spec.read());
    spec.set(sp2);
    const dsp = await sim.disp.readFloats();
    const hh = (x: number, y: number) => dsp[(y * N + x) * 4 + 1]!, ddx = (x: number, y: number) => dsp[(y * N + x) * 4]!;
    const eta2: number[] = [];
    for (let y = 0; y < N; y++) { let j = 0; for (let u = 2 * cell; u < (N - 3) * cell; u += cell / 4) { while (j < N - 2 && (j + 1) * cell + ddx(j + 1, y) < u) j++; const xa = j * cell + ddx(j, y), xb = (j + 1) * cell + ddx(j + 1, y); if (u < xa || xb <= xa) continue; const t = (u - xa) / (xb - xa); eta2.push(hh(j, y) * (1 - t) + hh(j + 1, y) * t); } }
    let seed = 12345 + k; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const sx: number[] = [], sz: number[] = [];
    for (let i = 0; i < 40000; i++) { const u = rnd() * PATCH[0]!, v = rnd() * PATCH[0]!; let a = 0, b = 0; for (let c = 0; c < 3; c++) { a += bil(c, 1, 1, u, v); b += bil(c, 2, 0, u, v); } sx.push(a); sz.push(b); }
    perTime.push({ T, elevation: moments(eta2), slopeAlong: moments(sx), slopeAcross: moments(sz) });
    etaAll.push(...eta2.filter((_, i) => i % 7 === 0)); sxAll.push(...sx); szAll.push(...sz);
  }
  out.moments = { perTime, elevation: moments(etaAll), slopeAlong: moments(sxAll), slopeAcross: moments(szAll) };

  // pictures: top-down height of cascade 0, its 2D spectrum, one cross-section along the wind.
  let peak = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) peak = Math.max(peak, Math.abs(height(x, y)));
  const top = png(512, 512, (X, Y) => { const v = height(X >> 1, Y >> 1) / peak; const g = 128 + 120 * v; return [g * 0.55, g * 0.8, g]; });
  top.g.strokeStyle = '#f40'; top.g.lineWidth = 3; top.g.beginPath(); top.g.moveTo(30, 30); top.g.lineTo(130, 30); top.g.lineTo(115, 22); top.g.moveTo(130, 30); top.g.lineTo(115, 38); top.g.stroke();
  top.g.fillStyle = '#fff'; top.g.font = '14px sans-serif'; top.g.fillText(`wind, U10 = ${wind} m/s; patch ${PATCH[0]} m; height +-${peak.toFixed(2)} m`, 30, 56);
  let emax = 0; const energy = new Float64Array(plane);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; energy[y * N + x] = h0[i]! ** 2 + h0[i + 1]! ** 2; emax = Math.max(emax, energy[y * N + x]!); }
  const zoom = 4, span = 512 / zoom;
  const sp = png(512, 512, (X, Y) => { const x = 128 - span / 2 + Math.floor(X / zoom), y = 128 - span / 2 + Math.floor(Y / zoom); const v = Math.max(0, 1 + Math.log10(energy[y * N + x]! / emax + 1e-9) / 4); return [255 * v, 255 * v * v, 60 * v]; });
  sp.g.strokeStyle = '#4af'; sp.g.beginPath(); sp.g.moveTo(256, 0); sp.g.lineTo(256, 512); sp.g.moveTo(0, 256); sp.g.lineTo(512, 256); sp.g.stroke();
  sp.g.fillStyle = '#fff'; sp.g.font = '14px sans-serif'; sp.g.fillText(`|h0(k)|^2 of cascade 0, log scale over 4 decades; +kx (wind) to the right; +-${(span / 2 * 2 * Math.PI / PATCH[0]).toFixed(2)} rad/m`, 10, 20);
  const W = 1024, H = 320, row = 100, metres = 160, scale = W / metres, vertical = 3;
  const cs = png(W, H, () => [16, 24, 36]);
  cs.g.strokeStyle = '#345'; cs.g.beginPath(); cs.g.moveTo(0, H / 2); cs.g.lineTo(W, H / 2); cs.g.stroke();
  const draw = (colour: string, shifted: boolean) => { cs.g.strokeStyle = colour; cs.g.lineWidth = 2; cs.g.beginPath(); for (let x = 0; x * cell < metres; x++) { const px = (x * cell + (shifted ? dx(x, row) : 0)) * scale, py = H / 2 - height(x, row) * scale * vertical; if (x === 0) cs.g.moveTo(px, py); else cs.g.lineTo(px, py); } cs.g.stroke(); };
  draw('#888', false); draw('#6cf', true);
  cs.g.fillStyle = '#fff'; cs.g.font = '14px sans-serif'; cs.g.fillText(`cross-section along the wind, cascade 0, ${metres} m, height x${vertical}; grey: without horizontal displacement; blue: with it (wind to the right)`, 10, 20);
  log(JSON.stringify(out));
  return { out, top: top.c.toDataURL('image/png'), spectrum: sp.c.toDataURL('image/png'), section: cs.c.toDataURL('image/png') };
}
