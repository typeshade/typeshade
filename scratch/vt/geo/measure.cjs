const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/usr/local/lib/node_modules_global/playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('port', '8091'));
const query = opt('query', '');
const json = opt('json', '');
const shotPrefix = opt('shotprefix', '');
const serverArgs = opt('srv', '').split(/\s+/).filter(Boolean);
(async () => {
  const server = spawn('node', [__dirname + '/../serve.mjs', '--root', __dirname, '--port', String(port), ...serverArgs], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(`http://localhost:${port}/${opt('page', '')}?${query}`);
    await page.waitForFunction(() => window.geoDone === true, null, { timeout: 1500000 });
    const res = await page.evaluate(() => window.geoResults);
    const shots = await page.evaluate(() => window.geoShots || []);
    if (shotPrefix) shots.forEach((d, i) => fs.writeFileSync(`${shotPrefix}-${i}.png`, Buffer.from(d.split(',')[1], 'base64')));
    const serverLog = await page.evaluate(async () => (await fetch('/__log')).json());
    if (res && !res.error) res.serverLog = serverLog.map(({ url, bytes, latency, arrived, doneAt, aborted }) => ({ url, bytes, latency, arrived, doneAt, aborted }));
    if (json) fs.writeFileSync(json, JSON.stringify(res, null, 1));
    const { timeline, requestLog, serverLog: _s, rows, ...rest } = res || { error: 'none' };
    console.log(JSON.stringify(rest));
  } finally {
    await browser.close();
    server.kill();
  }
})();
