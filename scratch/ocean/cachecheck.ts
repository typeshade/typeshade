import { BASE_FILES, MAP_FILES, CACHE_VERSION, expectedBytes, mismatches, normalizeDir, sha256Hex, type Manifest } from './cache.ts';
import { bilinear, buildPyramid, levelOffset, pyramidLayout } from './mapmath.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); if (!ok) failed++; };

const manifest = (): Manifest => {
  const m: Manifest = {
    version: CACHE_VERSION, commit: 'abc', createdAt: 'x', adapter: 'a', userAgent: 'u', endianness: 'little', params: {}, ocean: { wind: 10, windAngle: 0.6 }, terrain: {},
    scene: { time: 10, t: 10, dt: 0.25, wetT: 12, sunElevation: 0.5, sunAzimuth: 2.9, chlorophyll: 0.2, exposure: 4, open: 0 },
    sizes: { terrainN: 512, cascadeN: 256, cascades: 3, foamN: 1024, sky: [256, 128] },
    map: { size: 64, texel: 0.5, origin: [0, 0], levels: 3, atlas: [56, 32], centre: [0, 0] },
    light: { key: 'k', sun: [1, 1, 1], sky: [1, 1, 1], transmittance: [1, 1, 1] }, probe: null, timings: null, files: {},
  };
  const sizes = expectedBytes(m);
  for (const name of [...BASE_FILES, ...MAP_FILES]) m.files[name] = { bytes: sizes[name]!, sha256: 'a'.repeat(64), dims: [], layout: '' };
  return m;
};
const need = { terrainN: 512, cascadeN: 256, cascades: 3, foamN: 1024, sky: [256, 128] as [number, number], map: true, open: 0, sunElevation: 0.5, sunAzimuth: 2.9 };
const none = new URLSearchParams('');

check('a matching manifest has no mismatch', mismatches(manifest(), need, none).length === 0, mismatches(manifest(), need, none).join(' | '));
{ const m = manifest(); m.version = 99; check('wrong version is refused', mismatches(m, need, none).some((s) => s.startsWith('version'))); }
{ const m = manifest(); m.sizes.cascadeN = 512; check('wrong cascade resolution is refused', mismatches(m, need, none).some((s) => s.startsWith('cascadeN'))); }
{ const m = manifest(); m.files['foam.f32']!.bytes += 4; check('wrong file size is refused', mismatches(m, need, none).some((s) => s.includes('foam.f32'))); }
{ const m = manifest(); m.files['sky.f32']!.sha256 = 'zz'; check('bad hash text is refused', mismatches(m, need, none).some((s) => s.includes('sha256'))); }
{ const m = manifest(); m.map = null; check('missing map is refused when needed', mismatches(m, need, none).some((s) => s.startsWith('map'))); check('missing map is fine when not needed', mismatches(m, { ...need, map: false }, none).length === 0); }
check('a contradicting wind is refused', mismatches(manifest(), need, new URLSearchParams('wind=12')).some((s) => s.includes('wind=12')));
check('an equal wind is accepted', mismatches(manifest(), need, new URLSearchParams('wind=10&t=10')).length === 0);
check('another sun is refused', mismatches(manifest(), { ...need, sunElevation: 0.6 }, none).length > 0);
check('open mismatch is refused', mismatches(manifest(), { ...need, open: 1 }, none).length > 0);
check('normalizeDir', normalizeDir('cache/scene-A/') === 'scene-A' && normalizeDir('scene-B') === 'scene-B');
check('sha256 of abc', (await sha256Hex(new TextEncoder().encode('abc'))) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

const size = 64, levels = 3;
let seed = 12345;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const heights = Float64Array.from({ length: size * size }, (_, i) => Math.sin((i % size) * 0.37) + Math.cos(Math.floor(i / size) * 0.21) + rnd() * 0.5);
const layout = pyramidLayout(size, levels);
const pyr = buildPyramid(heights, size, levels);
check('pyramid layout', layout.width === 56 && layout.height === 32 && levelOffset(size, 1) === 0 && levelOffset(size, 2) === 32 && levelOffset(size, 3) === 48);
let worst = Infinity;
for (let n = 0; n < 4000; n++) {
  const level = 1 + Math.floor(rnd() * levels), span = 2 ** level;
  const ux = 1 + rnd() * (size - 2), uy = 1 + rnd() * (size - 2);
  const i = Math.floor(ux / span), j = Math.floor(uy / span);
  const at = (j * layout.width + levelOffset(size, level) + i) * 2;
  const h = bilinear(heights, size, ux, uy);
  worst = Math.min(worst, h - pyr[at]!, pyr[at + 1]! - h);
}
check('every bilinear sample lies inside the min/max of its cell (4000 points, 3 levels)', worst >= -1e-12, `smallest margin ${worst.toExponential(2)}`);

function leap(o: number[], d: number[], t: number, fromWater: boolean, texel = 1, eps = 0.02): number {
  const px = o[0]! + d[0]! * t, py = o[1]! + d[1]! * t, pz = o[2]! + d[2]! * t;
  const ux = px / texel, uz = pz / texel;
  if (!(ux >= 1 && uz >= 1 && ux < size - 1 && uz < size - 1)) return 0;
  const rx = d[0]! / texel, rz = d[2]! / texel;
  const along = (u: number, r: number, cell: number, span: number) => (Math.abs(r) > 1e-9 ? ((cell + (r >= 0 ? 1 : 0)) * span - u) / r : 1e9);
  let best = 0;
  for (let k = 1; k <= levels; k++) {
    const span = 2 ** k, ci = Math.floor(ux / span), cj = Math.floor(uz / span);
    const exit = Math.min(along(ux, rx, ci, span), along(uz, rz, cj, span));
    const end = py + d[1]! * exit;
    const at = (cj * layout.width + levelOffset(size, k) + ci) * 2;
    const clear = fromWater ? Math.max(py, end) < pyr[at]! - eps : Math.min(py, end) > pyr[at + 1]! + eps;
    if (!clear) break;
    best = exit + 0.001 * texel;
  }
  return best;
}
let leaps = 0, violations = 0, positive = 0;
for (let n = 0; n < 3000; n++) {
  const fromWater = rnd() < 0.3;
  const o = [2 + rnd() * 60, (fromWater ? -1 : 1) * (0.2 + rnd() * 2.5), 2 + rnd() * 60];
  const a = rnd() * 2 * Math.PI, e = (rnd() - 0.5) * 0.6;
  const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
  const s0 = o[1]! - bilinear(heights, size, o[0]!, o[2]!);
  if (fromWater ? s0 >= 0 : s0 <= 0) continue;
  const advance = leap(o, d, 0, fromWater);
  leaps++;
  if (advance > 0) positive++;
  for (let s = 0; s <= 200; s++) {
    const t = (advance * s) / 200;
    const x = o[0]! + d[0]! * t, z = o[2]! + d[2]! * t;
    if (!(x >= 1 && z >= 1 && x < size - 1 && z < size - 1)) break;
    const gap = o[1]! + d[1]! * t - bilinear(heights, size, x, z);
    if (fromWater ? gap >= 0 : gap <= 0) { violations++; break; }
  }
}
check('a leap never crosses the bilinear height field (CPU port of leapOver, 3000 random rays)', violations === 0, `${leaps} rays, ${positive} leaped, ${violations} violations`);
console.log(failed === 0 ? 'ALL PASS' : `${failed} FAILED`);
process.exitCode = failed === 0 ? 0 : 1;
