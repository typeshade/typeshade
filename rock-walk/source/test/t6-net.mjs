// Run the built index.html end to end in jsdom, with Dawn standing in for the browser's WebGPU and a local fetch stub.
import fs from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { create, globals } from 'webgpu';
import sharp from 'sharp';
const gpu = create([]);
const html = fs.readFileSync((process.env.ROOT || '/home/user/work/site/out/') + 'index.html', 'utf8');
const ROOT = process.env.ROOT, CW = +(process.env.CW || 195), CH = +(process.env.CH || 422), LAT = +(process.env.LAT || 80), BW = +(process.env.BW || 6e6), OUT = process.env.OUT || '/tmp/t6.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reqs = []; const T0 = performance.now();
// network stand-in: fixed round trip LAT ms plus transfer at BW bytes/s per request; HTTP/2-like (no per-host cap)
const stub = async (url, opts = {}) => {
  const rel = url.replace('mem://', ''), path = ROOT + rel; const r = { url: rel, frame: frames, t0: performance.now() - T0, t1: 0, bytes: 0, aborted: false };
  reqs.push(r);
  if (!fs.existsSync(path)) { r.t1 = r.t0; return new Response('nf', { status: 404 }); }
  let buf = fs.readFileSync(path); const h = opts.headers && (opts.headers.Range || opts.headers.range);
  let status = 200; if (h) { const m = /bytes=(\d+)-(\d+)/.exec(h); buf = buf.subarray(+m[1], Math.min(+m[2], buf.length - 1) + 1); status = 206; }
  const sig = opts.signal;
  await new Promise((res, rej) => { const id = setTimeout(res, LAT + buf.length / BW * 1000); if (sig) { if (sig.aborted) { clearTimeout(id); rej(new DOMException('aborted', 'AbortError')); } sig.addEventListener('abort', () => { clearTimeout(id); rej(new DOMException('aborted', 'AbortError')); }); } })
    .catch((e) => { r.aborted = true; r.t1 = performance.now() - T0; throw e; });
  r.t1 = performance.now() - T0; r.bytes = buf.length;
  return new Response(buf, { status });
};
const stubs = { decodes: 0, withOpts: 0, copies: 0, closed: 0 };
const prof = { submits: 0, submitMs: 0, wt: 0, wtBytes: 0, wb: 0, wbBytes: 0, waitMs: 0, frames: 0 };
const pageErrors = []; let dev = null, tex = null, texW = 0, texH = 0, configured = 0, frames = 0;
const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { pageErrors.push('jsdom: ' + (e.detail && e.detail.message || e.message)); console.log('JSDOM ERROR', e.message, e.detail && e.detail.stack || ''); });
vc.on('error', (...a) => console.log('page console.error', ...a)); vc.on('log', (...a) => console.log('page log', ...a));
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://artifact.test/x/y/index.html' + (process.env.TEX ? '?tex=' + process.env.TEX : ''), virtualConsole: vc,
  beforeParse(w) {
    Object.assign(w, globals);
    // stand-ins for the two browser calls Dawn in Node lacks: image decode (libwebp through sharp) and the copy of a decoded image into a texture
    const requestAdapter = async (o) => { const a = await gpu.requestAdapter(o); const rd = a.requestDevice.bind(a);
      a.requestDevice = async (q) => { const dv = await rd(q); if (process.env.PROF) { const sub = dv.queue.submit.bind(dv.queue), wt = dv.queue.writeTexture.bind(dv.queue), wb = dv.queue.writeBuffer.bind(dv.queue); dv.queue.submit = (c) => { prof.submits++; const t = performance.now(); sub(c); prof.submitMs += performance.now() - t; }; dv.queue.writeTexture = (d, data, l, sz) => { prof.wt++; prof.wtBytes += (data.byteLength || 0); return wt(d, data, l, sz); }; dv.queue.writeBuffer = (b, o, data, ...r) => { prof.wb++; prof.wbBytes += (data.byteLength || 0); return wb(b, o, data, ...r); }; } dv.queue.copyExternalImageToTexture = (src, dst, size) => { const img = src.source, [sx, sy] = src.origin || [0, 0]; stubs.copies++;
        if (dst.texture.format === 'r8unorm') { const [w, h] = size, r = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r[y * w + x] = img.data[((sy + y) * img.w + sx + x) * 4]; dv.queue.writeTexture({ texture: dst.texture, origin: dst.origin }, r, { bytesPerRow: w }, size); return; }
        dv.queue.writeTexture({ texture: dst.texture, origin: dst.origin }, img.data, { offset: (sy * img.w + sx) * 4, bytesPerRow: img.w * 4 }, size); }; return dv; }; return a; };
    Object.defineProperty(w.navigator, 'gpu', { value: { requestAdapter, getPreferredCanvasFormat: () => 'bgra8unorm' } });
    w.createImageBitmap = async (blob, opts) => { stubs.decodes++; if (opts) stubs.withOpts++; const r = await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data: new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.length), w: r.info.width, h: r.info.height, close() { stubs.closed++; } }; };
    // software GPU: do not start a frame before the last one has been drawn
    const raf0 = w.requestAnimationFrame.bind(w); w.requestAnimationFrame = (cb) => raf0((t) => { if (dev) { const t1 = performance.now(); dev.queue.onSubmittedWorkDone().then(() => { prof.waitMs += performance.now() - t1; prof.frames++; if (process.env.PROF && prof.frames % 10 === 0) { console.log('PROF', JSON.stringify(prof)); } cb(w.performance.now()); }); } else cb(t); });
    w.fetch = (u, o) => { const abs = new URL(String(u), 'https://artifact.test/x/y/index.html').href; if (!abs.startsWith('https://artifact.test/x/y/')) throw new Error('fetch outside the page folder: ' + u); if (process.env.BREAK) return Promise.resolve(new Response('no', { status: 404 })); return stub(abs.replace('https://artifact.test/x/y/', 'mem://'), o); };
    w.DecompressionStream = DecompressionStream; w.Response = Response; w.Blob = Blob; w.TextDecoder = TextDecoder; w.Intl = Intl;
    w.matchMedia = () => ({ matches: false });
    Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientWidth', { get() { return CW; } });
    Object.defineProperty(w.HTMLCanvasElement.prototype, 'clientHeight', { get() { return CH; } });
    w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: CW, height: CH });
    w.HTMLCanvasElement.prototype.setPointerCapture = () => {};
    w.devicePixelRatio = 2;
    w.HTMLCanvasElement.prototype.getContext = function (type) {
      if (type !== 'webgpu') return null; const canvas = this;
      return { configure(c) { dev = c.device; configured++; },
        getCurrentTexture() { frames++;
          if (!tex || texW !== canvas.width || texH !== canvas.height) { if (tex) tex.destroy(); texW = canvas.width; texH = canvas.height;
            tex = dev.createTexture({ size: [texW, texH], format: 'bgra8unorm', usage: globals.GPUTextureUsage.RENDER_ATTACHMENT | globals.GPUTextureUsage.COPY_SRC }); }
          return tex; } };
    };
  } });

const w = dom.window, d = w.document, $ = (id) => d.getElementById(id);
// sample requests in flight every 2 ms from the stub's own log (what a network tab would show)
const samples = []; let frameTimes = [], lastF = 0;
const iv = setInterval(() => { const t = performance.now() - T0; let n = 0; for (const r of reqs) if (r.t0 <= t && (!r.t1 || r.t1 > t)) n++; samples.push([t, n]); }, 2);
async function settle(maxMs = +(process.env.SETTLE || 90000)) {
  const t0 = Date.now();
  for (;;) { await sleep(20); const a = w.__app; if (a && a.world && a.lastStats && !a.world.busy && a.lastStats.wanted === 0 && a.lastStats.fallback === 0 && !a.dirty && !(a.tex && (a.tex.learning || a.tex.stats.missing > 0 && !a.tex.stats.full))) break; if (Date.now() - t0 > maxMs) { const a = w.__app, T = a && a.tex; console.log('UNSETTLED', JSON.stringify({ busy: a && a.world && a.world.busy, dirty: a && a.dirty, wanted: a && a.lastStats && a.lastStats.wanted, fallback: a && a.lastStats && a.lastStats.fallback, learning: T && T.learning, quiet: T && T.quiet, fbGen: T && T.fbGen, missing: T && T.stats.missing, full: T && T.stats.full, disabled: T && T.disabled, ready: T && T.ready.length, decoding: T && T.decoding, frame: T && T.frame })); return false; } }
  return true;
}
const phases = [];
const go = (v) => { const sel = d.getElementById('g-view'); if (sel) { sel.value = v; sel.dispatchEvent(new w.Event('change', { bubbles: true })); } else d.querySelector(`[data-view="${v}"]`).click(); };
async function phase(name, act) {
  const ta = performance.now() - T0, f0 = frames, r0 = reqs.length; if (act) act();
  const ok = await settle(); const tb = performance.now() - T0;
  const rs = reqs.slice(r0), ss = samples.filter((s) => s[0] >= ta && s[0] <= tb);
  // time-weighted in-flight count over the span where at least one request was open
  const busy = ss.filter((s) => s[1] > 0), hist = {};
  for (const s of busy) hist[s[1]] = (hist[s[1]] || 0) + 1;
  const busyMs = busy.length * 2, mean = busy.reduce((a, s) => a + s[1], 0) / Math.max(1, busy.length);
  const lastEnd = rs.reduce((m, r) => Math.max(m, r.t1), ta);
  const p = { phase: name, settled: ok, spanMs: Math.round(tb - ta), netSpanMs: Math.round(lastEnd - ta), requests: rs.length, aborted: rs.filter((r) => r.aborted).length, bytesMB: +(rs.reduce((a, r) => a + r.bytes, 0) / 1e6).toFixed(2),
    meanInFlight: +mean.toFixed(2), peakInFlight: busy.reduce((m, s) => Math.max(m, s[1]), 0), shareOneInFlight: +((hist[1] || 0) / Math.max(1, busy.length) * 100).toFixed(0), idleGapMs: Math.round((ss.length - busy.length) * 2),
    framesToLastRequest: rs.length ? rs[rs.length - 1].frame - f0 : 0, frames: frames - f0, msPerFrame: +((tb - ta) / Math.max(1, frames - f0)).toFixed(1), hist };
  phases.push(p); console.log(JSON.stringify(p));
}
await phase('start');
if (process.env.QUICK) { console.log('PROF', JSON.stringify(prof)); process.exit(0); }
for (const v of ['shelf', 'boulder', 'surface']) await phase('view ' + v, () => go(v));
// quick moves: a new view every 250 ms before the last one has loaded (what dragging around does)
await phase('quick moves', async () => {});
phases.pop();
{ const ta = performance.now() - T0, r0 = reqs.length, a = w.__app;
  for (const v of ['all', 'shelf', 'boulder', 'all', 'surface']) { go(v); await sleep(250); }
  await phase('after quick moves'); const rs = reqs.slice(r0);
  console.log(JSON.stringify({ quickMoves: { requests: rs.length, abortedInStub: rs.filter((r) => r.aborted).length, storeCancelled: a.store.stats.cancelled, refetched: a.store.stats.refetched, unusedMB: a.store.unusedBytes !== undefined ? +(a.store.unusedBytes / 1e6).toFixed(2) : null, totalMB: +(a.store.stats.bytes / 1e6).toFixed(2), peakActive: a.store.stats.peakActive } })); }
clearInterval(iv);
fs.writeFileSync(OUT, JSON.stringify({ ROOT, CW, CH, LAT, BW, phases, reqs }, null, 0));
d.getElementById('stats').click(); await sleep(400); console.log('STATS PANEL\n' + [...d.querySelectorAll('#s-rows tr')].map((tr) => tr.textContent.length < 200 ? [...tr.children].map((x) => x.textContent).join(': ') : '').join('\n'));
console.log('page errors:', pageErrors.length, pageErrors.slice(0, 3).join(' | '), '| error box:', $('err').hidden ? 'hidden' : $('err').textContent);
process.exit(0);
