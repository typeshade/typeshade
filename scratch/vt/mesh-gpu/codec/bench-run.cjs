// node codec/bench-run.cjs <name> <asset> <scene> <codec> [workers]  -> results/codec/bench-<name>.json
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const [name, asset, scene, codec, workers = '2,4'] = process.argv.slice(2);
const root = path.join(__dirname, '..');
(async () => {
  const server = cp.spawn('node', [path.join(root, 'serve.mjs'), '--port', '8124', '--latency', '0', '--asset', asset, '--scene', scene], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 1500));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(`http://localhost:8124/bench.html?codec=${codec}&workers=${workers}`);
    await page.waitForFunction(() => window.benchResult, null, { timeout: 300000 });
    const r = await page.evaluate(() => window.benchResult);
    r.chrome = browser.version();
    fs.mkdirSync(path.join(root, 'results', 'codec'), { recursive: true });
    fs.writeFileSync(path.join(root, 'results', 'codec', `bench-${name}.json`), JSON.stringify(r, null, 1));
    console.log(JSON.stringify(r).slice(0, 1800));
  } finally {
    await browser.close();
    server.kill();
  }
})();
