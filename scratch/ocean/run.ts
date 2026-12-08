import { build } from 'vite';
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const here = new URL('.', import.meta.url).pathname;
const [, , mode = 'layer1', ...rest] = process.argv;
const shot = rest.find((a) => a.startsWith('shot='))?.slice(5);
const dsf = Number(rest.find((a) => a.startsWith('dsf='))?.slice(4) ?? 1);
const qs = rest.filter((a) => !a.startsWith('shot=') && !a.startsWith('dsf='));
await build({ configFile: join(here, 'vite.config.mjs') });
const dist = join(here, 'dist');
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => {
  const p = (req.url ?? '/').split('?')[0]!;
  const f = join(dist, p === '/' ? 'index.html' : p);
  if (!existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--enable-features=Vulkan'],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: dsf });
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://localhost:${port}/?mode=${mode}&${qs.join('&')}`);
  await page.waitForFunction(() => (window as any).__out?.done, null, { timeout: 280000 });
  const out = await page.evaluate(() => (window as any).__out);
  for (const [name, url] of Object.entries(out.pngs ?? {})) writeFileSync(join(here, name), Buffer.from(String(url).split(',')[1]!, 'base64'));
  delete out.pngs;
  if (shot && out.png) { writeFileSync(join(here, shot), Buffer.from(String(out.png).split(',')[1]!, 'base64')); delete out.png; }
  else if (shot) await page.screenshot({ path: join(here, shot) });
  mkdirSync(join(here, 'out'), { recursive: true });
  writeFileSync(join(here, 'out', `${mode}.json`), JSON.stringify(out));
  console.log(JSON.stringify(out, (k, v) => (typeof v === 'string' && v.length > 1500 ? `<${v.length} chars>` : v)).slice(0, 4000));
} finally {
  await browser.close();
  server.close();
}
