const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('port', '8090'));
const query = opt('query', '');
const shot = opt('shot', '');
const json = opt('json', '');
const serverArgs = opt('srv', '').split(/\s+/).filter(Boolean);
const legacy = ['latency', 'bandwidth'].flatMap((k) => (opt(k, '') !== '' ? ['--' + k, opt(k, '')] : []));
const protocol = serverArgs.includes('h2') ? 'h2' : 'h1';
(async () => {
  const server = spawn('node', [__dirname + '/serve.mjs', '--port', String(port), ...legacy, ...serverArgs], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--ignore-certificate-errors'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
  const origin = `${protocol === 'h2' ? 'https' : 'http'}://localhost:${port}`;
  await page.goto(`${origin}/?${query}`);
  await page.waitForFunction(() => window.vtDone === true, null, { timeout: 900000 });
  if (shot && !query.includes('shots=')) {
    await page.waitForFunction(() => window.vtShotReady === true, null, { timeout: 600000 });
    await page.screenshot({ path: shot });
  }
  const res = await page.evaluate(() => window.vtResults);
  const shots = await page.evaluate(() => window.vtShots || []);
  shots.forEach((d, i) => fs.writeFileSync(opt('shotprefix', 'out/shot') + '-' + i + '.png', Buffer.from(d.split(',')[1], 'base64')));
  const serverLog = await page.evaluate(async () => (await fetch('/__log')).json());
  if (res) res.serverLog = serverLog;
  if (json) fs.writeFileSync(json, JSON.stringify(res, null, 1));
  const { timeline, requestLog, serverLog: _s, config, ...rest } = res || { error: 'none' };
  console.log(JSON.stringify(rest));
  await browser.close();
  server.kill();
})();
