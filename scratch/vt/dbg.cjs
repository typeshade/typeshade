const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
(async () => {
  const server = spawn('node', [__dirname + '/serve.mjs', '--port', '8097'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('console', (m) => console.log('[page]', m.type(), m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto('http://localhost:8097/?' + (process.argv[2] || 'mode=pose&pose=close'));
  await new Promise((r) => setTimeout(r, 20000));
  console.log(await page.evaluate(() => JSON.stringify({ st: window.vtState && window.vtState(), done: window.vtDone, still: window.vtStillReady, shot: window.vtShotReady, errs: window.vtErrors })));
  await browser.close(); server.kill();
})();
