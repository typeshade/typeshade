// Preload for the committed scripts on the Windows desktop: node -r ./results-realgpu/desktop.cjs <script>
// 1. chromium.launch uses the installed Chrome on the real GPU instead of SwiftShader.
// 2. measure.cjs gets a patched copy of serve.mjs (Windows paths and Windows timer resolution).
// 3. With VT_GPU=1 the page records GPU timestamps per submission and stops above VT_LIMIT_MS (10).
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const vt = path.resolve(__dirname, '..');
const local = path.join(__dirname, 'local');
const limit = Number(process.env.VT_LIMIT_MS || '10');
const instrumented = process.env.VT_GPU === '1';
let server = null;

function patchServer() {
  const edits = [
    // normalize() turns "/" into "\" on Windows, so the index and /assets/ routes never match.
    ["const clean = normalize(decodeURIComponent(path.split('?')[0]))", "const clean = normalize(decodeURIComponent(path.split('?')[0])).replaceAll('\\\\', '/')"],
    ["new URL('.', import.meta.url).pathname", JSON.stringify(vt.replaceAll('\\', '/') + '/')],
    ["new URL('./tools/cert/', import.meta.url).pathname", JSON.stringify(pathToFileURL(path.join(vt, 'tools/cert/')).pathname.slice(1))],
    // On Linux every file under out/ gets latency. join() gives backslashes on Windows.
    ["file.includes('/out/')", "file.replaceAll('\\\\', '/').includes('/out/')"],
    // setTimeout ticks at 15.6 ms on Windows, which would cap the paced bandwidth near 1 MB/s.
    [
      'const sleep = (ms) => new Promise((r) => setTimeout(r, ms));',
      'const sleep = (ms) => new Promise((done) => { const end = performance.now() + ms; const spin = () => (performance.now() >= end ? done() : setImmediate(spin)); if (ms > 20) setTimeout(spin, ms - 17); else spin(); });',
    ],
  ];
  let code = fs.readFileSync(path.join(vt, 'serve.mjs'), 'utf8');
  for (const [from, to] of edits) {
    if (!code.includes(from)) throw new Error(`serve.mjs changed, cannot patch: ${from}`);
    code = code.replace(from, () => to);
  }
  fs.mkdirSync(local, { recursive: true });
  const out = path.join(local, 'serve-patched.mjs');
  fs.writeFileSync(out, code);
  return out;
}

const spawn = cp.spawn;
cp.spawn = (cmd, argv, opts) => {
  if (argv?.[0]?.endsWith('serve.mjs')) {
    server = spawn(cmd, [patchServer(), ...argv.slice(1)], opts);
    return server;
  }
  return spawn(cmd, argv, opts);
};

function instrument(limitMs) {
  const stats = { adapter: null, bc: null, timestamps: false, gpuMs: [], wallMs: [], frameMs: [] };
  let stopped = false;
  const requestDevice = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = function (desc = {}) {
    const i = this.info;
    stats.adapter = { vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description };
    stats.bc = this.features.has('texture-compression-bc');
    stats.timestamps = this.features.has('timestamp-query');
    const features = [...(desc.requiredFeatures || [])];
    if (stats.timestamps) features.push('timestamp-query');
    return requestDevice.call(this, { ...desc, requiredFeatures: features });
  };

  const pool = [];
  const tagged = new WeakMap();
  const createCommandEncoder = GPUDevice.prototype.createCommandEncoder;
  GPUDevice.prototype.createCommandEncoder = function (desc) {
    const encoder = createCommandEncoder.call(this, desc);
    if (!stats.timestamps) return encoder;
    const slot = pool.pop() || {
      set: this.createQuerySet({ type: 'timestamp', count: 8 }),
      resolve: this.createBuffer({ size: 64, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
      read: this.createBuffer({ size: 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    };
    let n = 0;
    for (const name of ['beginRenderPass', 'beginComputePass']) {
      const begin = encoder[name].bind(encoder);
      encoder[name] = (d = {}) => {
        const i = n;
        n += 2;
        return begin({ ...d, timestampWrites: { querySet: slot.set, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 } });
      };
    }
    const finish = encoder.finish.bind(encoder);
    encoder.finish = (d) => {
      if (n) {
        encoder.resolveQuerySet(slot.set, 0, n, slot.resolve, 0);
        encoder.copyBufferToBuffer(slot.resolve, 0, slot.read, 0, n * 8);
      }
      const buffer = finish(d);
      tagged.set(buffer, { slot, n });
      return buffer;
    };
    return encoder;
  };

  const submit = GPUQueue.prototype.submit;
  GPUQueue.prototype.submit = function (buffers) {
    const at = performance.now();
    submit.call(this, buffers);
    for (const buffer of buffers) {
      const tag = tagged.get(buffer);
      if (!tag) continue;
      if (!tag.n) {
        pool.push(tag.slot);
        continue;
      }
      this.onSubmittedWorkDone().then(() => stats.wallMs.push(performance.now() - at));
      tag.slot.read.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigUint64Array(tag.slot.read.getMappedRange(0, tag.n * 8));
        let first = t[0];
        let last = t[1];
        for (let i = 0; i < tag.n; i += 2) {
          if (t[i] < first) first = t[i];
          if (t[i + 1] > last) last = t[i + 1];
        }
        const ms = Number(last - first) / 1e6;
        tag.slot.read.unmap();
        pool.push(tag.slot);
        stats.gpuMs.push(ms);
        if (ms > limitMs && !stopped) {
          stopped = true;
          window.__gpuStop({ ms, submission: stats.gpuMs.length, adapter: stats.adapter });
        }
      });
    }
  };

  const raf = window.requestAnimationFrame.bind(window);
  let previous = null;
  window.requestAnimationFrame = (callback) =>
    raf((now) => {
      if (now !== previous) {
        if (previous !== null) stats.frameMs.push(now - previous);
        previous = now;
      }
      callback(now);
    });

  const summary = (values) => {
    const s = [...values].sort((a, b) => a - b);
    const at = (p) => (s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(4) : null);
    return { n: s.length, median: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
  };
  let results;
  Object.defineProperty(window, 'vtResults', {
    get: () => results,
    set: (v) => {
      v.gpu = {
        adapter: stats.adapter,
        bc: stats.bc,
        timestamps: stats.timestamps,
        submissionMs: summary(stats.gpuMs),
        submitToDoneMs: summary(stats.wallMs),
        frameMs: summary(stats.frameMs),
      };
      results = v;
    },
  });
}

const launch = chromium.launch.bind(chromium);
chromium.launch = async (options = {}) => {
  const drop = /swiftshader|--enable-features=|--no-sandbox/;
  const args = (options.args || []).filter((a) => !drop.test(a));
  args.push('--enable-webgpu-developer-features', '--force_high_performance_gpu');
  const browser = await launch({ ...options, channel: 'chrome', args });
  console.log(`[desktop] Chrome ${browser.version()}`);
  if (!instrumented) return browser;
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (o) => {
    const page = await newPage(o);
    await page.exposeFunction('__gpuStop', async (info) => {
      console.error(`[desktop] STOP: GPU submission over ${limit} ms: ${JSON.stringify(info)}`);
      await browser.close().catch(() => {});
      server?.kill();
      process.exit(info.ms > 25 ? 4 : 3);
    });
    await page.addInitScript(instrument, limit);
    return page;
  };
  return browser;
};
