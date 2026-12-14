import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { execSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const res = join(here, 'results-realgpu');
const raw = join(res, 'raw');
const tags = (process.argv[2] ?? 'A,B,C,D').split(',');
const MODE = process.env.GF === '2' ? 'df' : process.env.GF === '1' ? 'gf' : 'full';
const SFX = MODE === 'full' ? '' : `-${MODE}`;
const NAME = process.env.NAME ?? 'error-table';
const BLOCK = Number(process.env.BLOCK ?? 8);
const T_MAX = Number(process.env.TMAX ?? 8000);
const LOST_MAX = Number(process.env.LOSTMAX ?? 0.005);
const TAU_EDGES = [0, 0.25, 0.5, 1, 2, 4, 8, Infinity];
const DIST_EDGES = [0, 50, 100, 200, 400, 800, 1600, Infinity];
const VARIANTS: Record<string, string> = { p0: 'foam off, analytic sun on (primary)', p1: 'foam off, analytic sun off', p2: 'foam on, analytic sun on (full present)', s0: 'foam off, analytic sun on, Cox-Munk sub-grid slope added (runs of section 16)', n0: 'foam off, analytic sun on, no sub-grid slope', v0: 'p0 plus the slope change inside a pixel', pr: 'foam off, sparkle off, deep reflectance rescaled by refcheck-d ratio', pg: 'foam off, sparkle off, water mesh 768x432 (finer than the default)' };
const CH = ['R', 'G', 'B'];

const f32 = (f: string) => { const b = readFileSync(f); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };

function tone(rgb: number[], exposure: number, white: number[]) {
  return rgb.map((v, c) => {
    const x = (v / white[c]!) * exposure;
    const t = Math.min(Math.max((x * (x * 2.51 + 0.03)) / (x * (x * 2.43 + 0.59) + 0.14), 0), 1);
    return 255 * (t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055);
  });
}

function crc32(buf: Uint8Array) {
  let c, crc = ~0;
  for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]!) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return ~crc >>> 0;
}
function png(w: number, h: number, rgb: Uint8Array) {
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { rows[y * (w * 3 + 1)] = 0; Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(rows, y * (w * 3 + 1) + 1); }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

interface Rec { scene: number; dist: number; tauR: number[]; tauA: number[]; err: Record<string, number[]>; noise: number[] }
interface Stat { n: number; meanSigned: number; meanAbs: number; p50: number; p95: number; max: number }
function stat(v: number[]): Stat | null {
  if (v.length === 0) return null;
  const a = Float64Array.from(v, Math.abs).sort();
  let s = 0, m = 0;
  for (const x of v) s += x;
  for (const x of a) m += x;
  return { n: v.length, meanSigned: s / v.length, meanAbs: m / v.length, p50: a[Math.floor(0.5 * a.length)]!, p95: a[Math.min(a.length - 1, Math.floor(0.95 * a.length))]!, max: a[a.length - 1]! };
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const round = (s: Stat | null) => s && { n: s.n, meanSigned: r3(s.meanSigned), meanAbs: r3(s.meanAbs), p50: r3(s.p50), p95: r3(s.p95), max: r3(s.max) };
const pct = (v: number[], p: number) => { const a = Float64Array.from(v).sort(); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))]! : NaN; };

const scenes: any[] = [];
const pixelRecs: Rec[] = [], blockRecs: Rec[] = [];
const sceneStats: any[] = [];
const commit = execSync('git rev-parse --short=9 HEAD', { cwd: here }).toString().trim();
const dirty = execSync('git status --short scratch/ocean', { cwd: here }).toString().trim() !== '';
let header: any = null;

tags.forEach((spec, si) => {
  const [tag, refTag = tag] = spec.split('@') as [string, string?];
  const meta = JSON.parse(readFileSync(join(raw, `${refTag}-stats.json`), 'utf8')).stats;
  const { W, H, exposure, O } = meta;
  const white = O.white as number[];
  const refA = f32(join(raw, `${refTag}-refA${SFX}.f32`)), refB = f32(join(raw, `${refTag}-refB${SFX}.f32`));
  const aux = f32(join(raw, `${refTag}-aux.f32`)), lost = f32(join(raw, `${refTag}-lost.f32`));
  const pres: Record<string, Float32Array> = {};
  for (const v of Object.keys(VARIANTS)) if (existsSync(join(raw, `${tag}-${v}.f32`))) pres[v] = f32(join(raw, `${tag}-${v}.f32`));
  if (!header) header = { adapter: meta.adapter, userAgent: meta.userAgent, exposure, white, optics: O, wind: meta.wind, time: meta.time, sun: { elevation: meta.st.sunElevation, azimuth: meta.st.sunAzimuth }, chlorophyll: meta.st.chlorophyll, grid: meta.grid, rule: meta.rule, cap: meta.cap, rescale: meta.rescale };
  const n = W * H;
  const att = O.attenuation as number[], bb = O.backscatter as number[], sc = O.scattering as number[];
  const cRule = att.map((a, c) => Math.max(a - bb[c]!, 1e-4) + sc[c]!);
  const meanRef = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) meanRef[i] = 0.5 * (refA[i]! + refB[i]!);
  const counts = { total: n, notWater: 0, beyondTMax: 0, refractedLost: 0, lostRays: 0, valid: 0 };
  const mask = new Uint8Array(n);
  const dists: number[] = [], depths: number[] = [];
  const pathKinds = { bed: 0, deep: 0, surface: 0 };
  const tauR = new Float64Array(n * 3), tauA = new Float64Array(n * 3), dist = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const kind = aux[i * 8]!, t = aux[i * 8 + 1]!, rk = aux[i * 8 + 2]!, path = aux[i * 8 + 3]!;
    if (kind !== 1) { counts.notWater++; continue; }
    if (t > T_MAX) { counts.beyondTMax++; continue; }
    if (rk === 3 || rk < 0) { counts.refractedLost++; continue; }
    if (lost[i * 2]! + lost[i * 2 + 1]! > LOST_MAX) { counts.lostRays++; continue; }
    mask[i] = 1; counts.valid++;
    dist[i] = t;
    const p = rk === 0 ? Infinity : path;
    if (rk === 2) pathKinds.bed++; else if (rk === 0) pathKinds.deep++; else pathKinds.surface++;
    for (let c = 0; c < 3; c++) { tauR[i * 3 + c] = cRule[c]! * p; tauA[i * 3 + c] = att[c]! * p; }
    dists.push(t);
    depths.push(aux[i * 8 + 4]! - aux[i * 8 + 5]!);
  }
  const rgbAt = (img: Float32Array, i: number) => [img[i * 3]!, img[i * 3 + 1]!, img[i * 3 + 2]!];
  const errOf = (a: number[], b: number[]) => tone(a, exposure, white).map((v, c) => v - tone(b, exposure, white)[c]!);
  const pixelErr: Record<string, number[][]> = {};
  const noisePix: number[][] = [[], [], []];
  const vnames = Object.keys(pres);
  for (const v of vnames) pixelErr[v] = [[], [], []];
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    const r = rgbAt(meanRef, i);
    const nz = errOf(rgbAt(refA, i), rgbAt(refB, i));
    const rec: Rec = { scene: si, dist: dist[i]!, tauR: [0, 1, 2].map((c) => tauR[i * 3 + c]!), tauA: [0, 1, 2].map((c) => tauA[i * 3 + c]!), err: {}, noise: nz };
    for (const v of vnames) { const e = errOf(rgbAt(pres[v]!, i), r); rec.err[v] = e; for (let c = 0; c < 3; c++) pixelErr[v]![c]!.push(e[c]!); }
    for (let c = 0; c < 3; c++) noisePix[c]!.push(nz[c]!);
    pixelRecs.push(rec);
  }
  const blockErr: Record<string, number[][]> = {};
  const noiseBlk: number[][] = [[], [], []];
  for (const v of vnames) blockErr[v] = [[], [], []];
  let blocks = 0;
  for (let by = 0; by + BLOCK <= H; by += BLOCK) for (let bx = 0; bx + BLOCK <= W; bx += BLOCK) {
    let ok = true;
    for (let y = 0; y < BLOCK && ok; y++) for (let x = 0; x < BLOCK; x++) if (!mask[(by + y) * W + bx + x]) { ok = false; break; }
    if (!ok) continue;
    blocks++;
    const mean = (img: Float32Array) => { const m = [0, 0, 0]; for (let y = 0; y < BLOCK; y++) for (let x = 0; x < BLOCK; x++) for (let c = 0; c < 3; c++) m[c]! += img[((by + y) * W + bx + x) * 3 + c]!; return m.map((s) => s / (BLOCK * BLOCK)); };
    const avg = (get: (i: number, c: number) => number) => { const m = [0, 0, 0]; for (let y = 0; y < BLOCK; y++) for (let x = 0; x < BLOCK; x++) for (let c = 0; c < 3; c++) m[c]! += Math.min(get((by + y) * W + bx + x, c), 1e4); return m.map((s) => s / (BLOCK * BLOCK)); };
    const ref = mean(meanRef);
    const nz = errOf(mean(refA), mean(refB));
    const rec: Rec = { scene: si, dist: avg((i) => dist[i]!)[0]!, tauR: avg((i, c) => tauR[i * 3 + c]!), tauA: avg((i, c) => tauA[i * 3 + c]!), err: {}, noise: nz };
    for (const v of vnames) { const e = errOf(mean(pres[v]!), ref); rec.err[v] = e; for (let c = 0; c < 3; c++) blockErr[v]![c]!.push(e[c]!); }
    for (let c = 0; c < 3; c++) noiseBlk[c]!.push(nz[c]!);
    blockRecs.push(rec);
  }
  const summary: any = { pixelNoise: CH.map((_, c) => round(stat(noisePix[c]!))), blockNoise: CH.map((_, c) => round(stat(noiseBlk[c]!))), variants: {} };
  for (const v of vnames) summary.variants[v] = { pixel: CH.map((_, c) => round(stat(pixelErr[v]![c]!))), block: CH.map((_, c) => round(stat(blockErr[v]![c]!))) };
  sceneStats.push({ tag, refTag, summary });
  scenes.push({
    tag, W, H, sppPerSeed: meta.sppPerSeed, seeds: meta.seeds, params: meta.params, camera: meta.camera, counts, blocks, blockSize: BLOCK, pathKinds,
    distance: { min: r3(Math.min(...dists)), p5: r3(pct(dists, 0.05)), median: r3(pct(dists, 0.5)), p95: r3(pct(dists, 0.95)), max: r3(Math.max(...dists)) },
    verticalDepth: { min: r3(Math.min(...depths)), p5: r3(pct(depths, 0.05)), median: r3(pct(depths, 0.5)), p95: r3(pct(depths, 0.95)), max: r3(Math.max(...depths)) },
    refMs: meta.refMs,
  });
  const toPng = (f: (i: number) => number[]) => { const d = new Uint8Array(n * 3); for (let i = 0; i < n; i++) { const c = f(i); for (let k = 0; k < 3; k++) d[i * 3 + k] = Math.max(0, Math.min(255, Math.round(c[k]!))); } return d; };
  writeFileSync(join(res, `errmap-${tag}-reference${SFX}.png`), png(W, H, toPng((i) => tone(rgbAt(meanRef, i), exposure, white))));
  if (pres.p0) {
    writeFileSync(join(res, `errmap-${tag}-present${SFX}.png`), png(W, H, toPng((i) => tone(rgbAt(pres.p0!, i), exposure, white))));
    const GAIN = 8;
    writeFileSync(join(res, `errmap-${tag}-diff${SFX}.png`), png(W, H, toPng((i) => mask[i] ? errOf(rgbAt(pres.p0!, i), rgbAt(meanRef, i)).map((e) => 128 + GAIN * e) : [90, 0, 90])));
  }
});

function binTable(recs: Rec[], variant: string, key: 'tauR' | 'tauA' | 'dist', edges: number[], withNoise: boolean) {
  const out: any = {};
  CH.forEach((ch, c) => {
    out[ch] = edges.slice(0, -1).map((lo, b) => {
      const hi = edges[b + 1]!;
      const sel = recs.filter((r) => { const v = key === 'dist' ? r.dist : r[key][c]!; return v >= lo && v < hi; });
      const e = sel.map((r) => r.err[variant]![c]!);
      const row: any = { lo, hi: hi === Infinity ? 'inf' : hi, stat: round(stat(e)) };
      if (withNoise) row.noise = round(stat(sel.map((r) => r.noise[c]!)));
      return row;
    });
  });
  return out;
}

const tables: any = {};
for (const v of Object.keys(VARIANTS)) {
  if (!pixelRecs.some((r) => r.err[v])) continue;
  const mk = (recsP: Rec[], recsB: Rec[], noise: boolean) => ({
    tauRule: { block: binTable(recsB, v, 'tauR', TAU_EDGES, noise), pixel: binTable(recsP, v, 'tauR', TAU_EDGES, noise) },
    tauAttenuation: { block: binTable(recsB, v, 'tauA', TAU_EDGES, noise), pixel: binTable(recsP, v, 'tauA', TAU_EDGES, noise) },
    distance: { block: binTable(recsB, v, 'dist', DIST_EDGES, noise), pixel: binTable(recsP, v, 'dist', DIST_EDGES, noise) },
  });
  tables[v] = { pooled: mk(pixelRecs, blockRecs, true), perScene: Object.fromEntries(tags.map((t, si) => [t.split('@')[0], mk(pixelRecs.filter((r) => r.scene === si), blockRecs.filter((r) => r.scene === si), true)])) };
}

const verdict = (row: any) => {
  const m = row.stat?.meanAbs, nz = row.noise?.meanAbs;
  if (m === undefined || row.stat.n < 8) return 'few';
  const floor = nz / 2;
  if (m <= 1) return 'within';
  if (m - floor <= 1) return 'noise-limited';
  return `over by ${r3(m - floor - 1)}`;
};
for (const v of Object.keys(tables)) for (const key of ['tauRule', 'tauAttenuation', 'distance']) for (const ch of CH) for (const row of tables[v].pooled[key].block[ch]) row.verdict = verdict(row);

const doc = {
  title: 'Error map of the present analytic path against the reference path tracer',
  header: { ...header, commit, dirtyAtAnalysis: dirty, branch: 'claude/scratch-ocean-measurement', units: 'absolute 8-bit sRGB units (0..255) after display(radiance, exposure): ACES fit and sRGB curve; error = present - reference (signed), abs for meanAbs, p95, max', blockSize: BLOCK, blockRule: 'block of BLOCK x BLOCK pixels, all pixels water-valid; mean taken in linear light, then display', tMax: T_MAX, lostMax: LOST_MAX, tauEdges: TAU_EDGES.map((x) => (x === Infinity ? 'inf' : x)), distEdges: DIST_EDGES.map((x) => (x === Infinity ? 'inf' : x)), variants: VARIANTS, verdictRule: 'within: block meanAbs <= 1; noise-limited: meanAbs - noiseMeanAbs(A vs B)/2 <= 1; else over by meanAbs - noise/2 - 1', rowKeys: 'stat = present vs mean of two reference seeds; noise = reference seed A vs seed B (same bin, same units)' },
  scenes, sceneStats, tables,
};
writeFileSync(join(res, `${NAME}${SFX}.json`), JSON.stringify(doc));

const f = (x: number | undefined, d = 2) => (x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(d));
const lines: string[] = [];
lines.push(MODE === 'gf' ? 'GLITTER-FREE variant: reference excludes paths whose last surface event is the specular reflection of the sun disc; present variants keep their sun term, except p1.' : MODE === 'df' ? 'DISC-FREE variant: reference excludes the sun disc seen after any surface event (reflection or refraction out of the water); the sun disc seen directly by the camera stays. Present p1 has neither.' : 'FULL variant: reference includes every sun disc path.');
lines.push('error-table: error of the present analytic path (scratch/ocean water.shade.ts fs) against the reference path tracer (pathtrace.shade.ts), 4 scenes');
lines.push(`commit ${commit}${dirty ? ' (+ uncommitted scratch changes at analysis time)' : ''}, branch claude/scratch-ocean-measurement, analysis ${new Date().toISOString().slice(0, 10)}`);
lines.push(`adapter: ${header.adapter}; ${header.userAgent.match(/HeadlessChrome\/[\d.]+/)?.[0] ?? header.userAgent}`);
lines.push(`wind ${header.wind} m/s, wave time ${header.time} s, sun elevation ${header.sun.elevation} rad azimuth ${header.sun.azimuth} rad, chlorophyll ${header.chlorophyll}, exposure ${header.exposure}, medium rule ${header.rule} (a = Kd - bb, c = a + b), present water mesh ${header.grid}`);
lines.push('units: 8-bit sRGB (0..255) after display(); signed = present - reference; mean|e|, p95|e|, max|e| are of the absolute error');
lines.push(`block variant: ${BLOCK}x${BLOCK} blocks, mean in linear light then display; reference = mean of two seeds; noise = seed A vs seed B in the same units (the noise of the two-seed mean is about half of it: inference)`);
lines.push(`water mask: camera ray (pixel centre) hits the water surface before the bed/land/sky, hit distance <= ${T_MAX} m, refracted ray not lost, reference lost+stuck fraction <= ${LOST_MAX}`);
lines.push(`tau_c = c_c x path; path = length of the refracted ray from the surface hit to the bed (cap ${header.cap} m, no bed within the cap = deep, tau = inf); table 'rule': c = (Kd - bb) + b (reference medium rule 0); table 'att': c = O.attenuation (present)`);
lines.push('');
lines.push('== scenes');
for (const s of scenes) lines.push(`${s.tag}: ${s.W}x${s.H}, ${s.sppPerSeed} spp x 2 seeds ${s.seeds}; camera ${s.camera.map((x: number) => f(x, 1))}; water-valid pixels ${s.counts.valid}/${s.counts.total} (not water ${s.counts.notWater}, beyond ${T_MAX} m ${s.counts.beyondTMax}, refracted lost ${s.counts.refractedLost}, lost rays ${s.counts.lostRays}); blocks ${s.blocks}; distance m min/p5/med/p95/max ${[s.distance.min, s.distance.p5, s.distance.median, s.distance.p95, s.distance.max].map((x: number) => f(x, 0)).join('/')}; vertical depth m ${[s.verticalDepth.min, s.verticalDepth.p5, s.verticalDepth.median, s.verticalDepth.p95, s.verticalDepth.max].map((x: number) => f(x, 2)).join('/')}; refracted ray ends: bed ${s.pathKinds.bed}, deep ${s.pathKinds.deep}, surface ${s.pathKinds.surface}`);
lines.push('');
const statLine = (label: string, st: any[]) => `  ${label.padEnd(26)}` + CH.map((ch, c) => `${ch} mean ${f(st[c]?.meanSigned)} | mean|e| ${f(st[c]?.meanAbs)} | p95 ${f(st[c]?.p95)} | max ${f(st[c]?.max)}`).join('   ');
for (const [v, label] of Object.entries(VARIANTS)) {
  if (!tables[v]) continue;
  lines.push(`== per-scene statistics, variant ${v}: ${label}`);
  for (const s of sceneStats) {
    lines.push(` scene ${s.tag}`);
    lines.push(statLine('pixel', s.summary.variants[v].pixel));
    lines.push(statLine(`block ${BLOCK}x${BLOCK}`, s.summary.variants[v].block));
    if (v === 'p0') { lines.push(statLine('noise A-B pixel', s.summary.pixelNoise)); lines.push(statLine(`noise A-B block ${BLOCK}x${BLOCK}`, s.summary.blockNoise)); }
  }
  lines.push('');
}
const printTable = (v: string, key: 'tauRule' | 'tauAttenuation' | 'distance', title: string, scope: any) => {
  lines.push(`== ${title}`);
  CH.forEach((ch) => {
    lines.push(` channel ${ch}: bin | blocks: n, signed, mean|e|, p95 | noise(A-B) block mean|e| | verdict | pixels: n, signed, mean|e|, p95`);
    const bl = scope[key].block[ch], px = scope[key].pixel[ch];
    bl.forEach((row: any, b: number) => {
      const p = px[b];
      lines.push(`  [${String(row.lo).padStart(4)},${String(row.hi).padStart(4)}) | ${String(row.stat?.n ?? 0).padStart(5)} ${f(row.stat?.meanSigned).padStart(6)} ${f(row.stat?.meanAbs).padStart(6)} ${f(row.stat?.p95).padStart(6)} | ${f(row.noise?.meanAbs).padStart(5)} | ${(row.verdict ?? '').padEnd(18)} | ${String(p.stat?.n ?? 0).padStart(6)} ${f(p.stat?.meanSigned).padStart(6)} ${f(p.stat?.meanAbs).padStart(6)} ${f(p.stat?.p95).padStart(6)}`);
    });
  });
  lines.push('');
};
for (const v of Object.keys(tables)) {
  const full = v === 'p0';
  printTable(v, 'tauRule', `variant ${v} (${VARIANTS[v]}), all scenes pooled, binned by tau = c(rule) x path`, tables[v].pooled);
  if (full) {
    printTable(v, 'tauAttenuation', `variant ${v}, all scenes pooled, binned by tau = O.attenuation x path`, tables[v].pooled);
    printTable(v, 'distance', `variant ${v}, all scenes pooled, binned by camera distance (m)`, tables[v].pooled);
    for (const t of tags.map((x) => x.split('@')[0]!)) {
      printTable(v, 'tauRule', `variant ${v}, scene ${t}, binned by tau = c(rule) x path`, tables[v].perScene[t]);
      printTable(v, 'distance', `variant ${v}, scene ${t}, binned by camera distance (m)`, tables[v].perScene[t]);
    }
  }
}
writeFileSync(join(res, `${NAME}${SFX}.txt`), lines.join('\n') + '\n');
console.log(lines.join('\n'));
