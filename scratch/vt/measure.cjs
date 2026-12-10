const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('port', '8090'));
const latency = opt('latency', '0');
const bandwidth = opt('bandwidth', '0');
const query = opt('query', '');
const shot = opt('shot', '');
const json = opt('json', '');
(async () => {
  const server = spawn('node', [__dirname + '/serve.mjs', '--port', String(port), '--latency', latency, '--bandwidth', bandwidth], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
  await page.goto(`http://localhost:${port}/?${query}`);
  await page.waitForFunction(() => window.vtDone === true, null, { timeout: 600000 });
  if (shot) {
    await page.waitForFunction(() => window.vtShotReady === true, null, { timeout: 600000 });
    await page.screenshot({ path: shot });
  }
  const res = await page.evaluate(() => window.vtResults);
  if (json) fs.writeFileSync(json, JSON.stringify(res, null, 1));
  const { timeline, ...rest } = res || { error: 'none' };
  console.log(JSON.stringify(rest));
  await browser.close();
  server.kill();
})();
