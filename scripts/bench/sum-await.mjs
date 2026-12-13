// Scratch benchmark: what `await sum(xs)` costs, by n and tier. bun run build first.
//   bun scripts/bench/sum-await.mjs [software|hardware]
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { typeshade } from '../../src/vite.js';
import { inPage } from '../../journeys/_bench.mjs';

const hardware = process.argv[2] === 'hardware';
const work = mkdtempSync(join(tmpdir(), 'ts-sum-'));
let code;
try {
  const copy = join(work, 'sum.shade.ts');
  cpSync(new URL('./sum.shade.ts', import.meta.url).pathname, copy);
  const out = await typeshade({ fuse: true }).transform(readFileSync(copy, 'utf8'), copy);
  code = typeof out === 'string' ? out : out.code;
} finally { rmSync(work, { recursive: true, force: true }); }

async function measure({ tier, sizes }) {
  const { configure, array } = await import('typeshade/runtime');
  const { sum } = await import('/sum.shade.ts');
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };
  let sink = 0;
  const time = async (fn, reps) => {
    for (let i = 0; i < 3; i++) sink += await fn();
    const t = [];
    for (let i = 0; i < reps; i++) { const t0 = performance.now(); sink += await fn(); t.push(performance.now() - t0); }
    return +med(t).toFixed(3);
  };
  const info = {};
  if (tier !== 'js') configure({ prefer: [tier] });
  const rows = {};
  for (const n of sizes) {
    const reps = n >= 1e8 ? 5 : 10;
    const xs = new Float32Array(n);
    for (let i = 0; i < n; i++) xs[i] = (i % 7) - 3;
    const r = {};
    r.reps = reps;
    r.js = await time(() => { let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i]; return s; }, reps);
    if (tier !== 'js') {
      try {
        r.plain = await time(() => sum(xs), reps);
        const buf = array(xs);
        r.residentEnqueueOnly = await time(async () => { await sum(buf); return 0; }, reps);
        r.resident = await time(async () => (await (await sum(buf)).read())[0], reps);
        r.plainType = typeof (await sum(xs));
        r.sample = (await (await sum(buf)).read())[0];
      } catch (e) { r.error = String(e.message ?? e).slice(0, 160); }
    }
    rows[n] = r;
  }
  if (tier !== 'js') {
    try {
      const tiny = new Float32Array(1).fill(1);
      const tb = array(tiny);
      info.tiny_plain = await time(async () => await sum(tiny), 50);
      info.tiny_resident = await time(async () => (await (await sum(tb)).read())[0], 50);
      info.tiny_enqueue = await time(async () => { await sum(tb); return 0; }, 50);
    } catch (e) { info.tinyError = String(e.message ?? e).slice(0, 160); }
    try {
      const gpu = navigator.gpu;
      if (gpu) {
        const a = await gpu.requestAdapter();
        info.adapter = a ? Object.fromEntries(['vendor','architecture','device','description'].map((k) => [k, a.info[k]])) : null;
        info.maxStorage = a?.limits.maxStorageBufferBindingSize;
        const d = await a.requestDevice();
        const t = [];
        for (let i = 0; i < 50; i++) { const t0 = performance.now(); d.queue.submit([]); await d.queue.onSubmittedWorkDone(); t.push(performance.now() - t0); }
        info.emptySubmitWait = +med(t.slice(5)).toFixed(3);
      }
    } catch (e) { info.adapterError = String(e.message ?? e).slice(0, 160); }
  }
  info.userAgent = navigator.userAgent;
  return { rows, info, sink: sink > 0 };
}

const sizes = (process.env.SIZES ?? '1e3,1e5,1e6,1e7').split(',').map(Number);
for (const tier of (process.env.TIERS ?? 'js,webgpu,cpu').split(',')) {
  try {
    const r = await inPage({ modules: { '/sum.shade.ts': code }, measure, options: { tier, sizes }, hardware });
    console.log(JSON.stringify({ tier, ...r }, null, 1));
  } catch (e) { console.log(JSON.stringify({ tier, fail: String(e.message).slice(0, 300) })); }
}
