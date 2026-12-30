// One run on the real GPU: node harness.cjs --name <n> --query "mode=lod&k=16&thr=2" [--srv "--latency 0"] [--w 1920 --h 1080] [--shot stills/x.png]
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const instrument = require('./instrument.cjs');

const argv = process.argv.slice(2);
const opt = (n, d) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 ? argv[i + 1] : d;
};
const name = opt('name', 'run');
const query = opt('query', '');
const srvArgs = opt('srv', '--latency 0').split(/\s+/).filter(Boolean);
const width = Number(opt('w', '1920'));
const height = Number(opt('h', '1080'));
const shot = opt('shot', '');
const port = Number(opt('port', '8123'));
const limit = Number(opt('limit', '10'));
const timeoutMs = Number(opt('timeout', '900')) * 1000;
const outDir = path.join(__dirname, opt('outdir', 'results'));
fs.mkdirSync(outDir, { recursive: true });
const gz = argv.includes('--gz');
const out = path.join(outDir, `${name}.json${gz ? '.gz' : ''}`);
const https = srvArgs.includes('h2');

const smi = () =>
  new Promise((resolve) =>
    cp.execFile('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], (e, stdout) => resolve(e ? null : Number(String(stdout).trim().split('\n')[0]))),
  );

(async () => {
  const record = { name, query, srvArgs, width, height, startedAt: new Date().toISOString(), smi: {}, stop: null };
  const server = cp.spawn('node', [path.join(__dirname, 'serve.mjs'), '--port', String(port), ...srvArgs], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 700));
  record.smi.before = await smi();
  const samples = [];
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      const v = await smi();
      if (v !== null) samples.push(v);
      await new Promise((r) => setTimeout(r, 400));
    }
  })();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgpu-developer-features', '--force_high_performance_gpu'] });
  record.chrome = browser.version();
  const finish = async (code) => {
    sampling = false;
    await sampler;
    await browser.close().catch(() => {});
    server.kill();
    await new Promise((r) => setTimeout(r, 1500));
    record.smi.after = await smi();
    record.smi.peak = samples.length ? Math.max(...samples) : null;
    record.smi.samples = samples.length;
    fs.writeFileSync(out, gz ? require('node:zlib').gzipSync(JSON.stringify(record)) : JSON.stringify(record));
    process.exit(code);
  };
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text().slice(0, 300));
    });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.exposeFunction('__gpuStop', async (info) => {
      console.error(`[harness] STOP: GPU submission over ${limit} ms: ${JSON.stringify(info)}`);
      record.stop = info;
      await finish(info.ms > 25 ? 4 : 3);
    });
    await page.addInitScript(instrument, limit);
    const t0 = Date.now();
    await page.goto(`${https ? 'https' : 'http'}://localhost:${port}/?${query}`, { waitUntil: 'commit' });
    let loadedSmi = false;
    for (;;) {
      const state = await page.evaluate(() => ({ phase: window.__phase, done: window.vtDone })).catch(() => null);
      if (state) {
        if (!loadedSmi && (state.phase === 'loaded' || state.phase === 'running')) {
          loadedSmi = true;
          record.smi.afterLoad = await smi();
        }
        if (state.phase === 'still' && shot) {
          await page.waitForTimeout(500);
          const tmp = path.join(outDir, `${name}.still.png`);
          await page.screenshot({ path: tmp });
          record.shot = tmp;
          await page.evaluate(() => (window.__stillDone = true));
        }
        if (state.phase === 'still' && !shot) await page.evaluate(() => (window.__stillDone = true));
        if (state.done) break;
      }
      if (Date.now() - t0 > timeoutMs) {
        record.timeout = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    record.results = await page.evaluate(() => window.vtResults);
    record.mem = await page.evaluate(() => window.__mem);
    record.gpuState = await page.evaluate(() => window.__gpuState);
    record.adapter = await page.evaluate(() => window.__adapterInfo);
    record.submissionsAll = await page.evaluate(() => {
      const ms = window.__gpuLog.map((e) => e.ms);
      return { count: ms.length, max: ms.length ? Math.max(...ms) : null, over5: ms.filter((m) => m > 5).length, total: window.__gpuLog.length };
    });
    record.protocols = await page.evaluate(() => {
      const c = {};
      for (const e of performance.getEntriesByType('resource')) c[e.nextHopProtocol] = (c[e.nextHopProtocol] || 0) + 1;
      return c;
    });
    record.server = await page.evaluate(async () => {
      const log = await (await fetch('/__log')).json();
      return { requests: log.length, bytes: log.reduce((a, e) => a + e.bytes, 0), aborted: log.filter((e) => e.aborted).length, log };
    });
    record.finishedAt = new Date().toISOString();
    await finish(record.results && !record.results.error ? 0 : 1);
  } catch (e) {
    record.error = String(e && e.stack ? e.stack : e);
    console.error(record.error);
    await finish(1);
  }
})();
