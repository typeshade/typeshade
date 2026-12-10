import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const dist = join(here, 'dist');
const shots = join(here, 'shots');
mkdirSync(shots, { recursive: true });
const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.txt': 'text/plain',
};
const host = (body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body>${body}</body></html>`;

const server = createServer((req, res) => {
  const p = decodeURIComponent((req.url ?? '/').split('?')[0]!);
  const f = join(dist, p === '/' ? 'index.html' : p);
  if (!existsSync(f)) {
    res.writeHead(404).end();
    return;
  }
  const raw = readFileSync(f);
  const body = p === '/' ? Buffer.from(host(raw.toString())) : raw;
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(body);
});
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as { port: number }).port;

const [
  ,
  ,
  name = 'desktop',
  width = '1280',
  height = '800',
  query = '',
  webgpu = '1',
  scheme = 'dark',
  wait = '1',
] = process.argv;
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ?? '/opt/pw-browsers/headless_shell_as_downloaded/chrome-headless-shell',
  args:
    webgpu === '1' && process.env.EXTRA
      ? [
          ...process.env.EXTRA.split(' '),
          '--enable-unsafe-webgpu',
          '--enable-unsafe-swiftshader',
          '--use-angle=swiftshader',
          '--use-vulkan=swiftshader',
          '--enable-features=Vulkan',
        ]
      : webgpu === '1'
        ? [
            '--enable-unsafe-webgpu',
            '--enable-unsafe-swiftshader',
            '--use-angle=swiftshader',
            '--use-vulkan=swiftshader',
            '--enable-features=Vulkan',
          ]
        : ['--disable-gpu', '--disable-features=Vulkan,WebGPU'],
});
try {
  const ctx = await browser.newContext({
    viewport: { width: Number(width), height: Number(height) },
    deviceScaleFactor: 1,
    colorScheme: scheme as 'dark' | 'light',
    hasTouch: name.startsWith('phone'),
    isMobile: name.startsWith('phone'),
  });
  const page = await ctx.newPage();
  const logs: string[] = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  const net: string[] = [];
  const t0 = Date.now();
  page.on('response', (r) => {
    const url = r.url().replace(/^http:\/\/localhost:\d+/, '');
    void r
      .body()
      .then((b) => net.push(`${((Date.now() - t0) / 1000).toFixed(1)}s\t${b.length}\t${url}`));
  });
  page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()}`));
  await page.goto(`http://localhost:${port}/?${query}`);
  if (webgpu === '1' && wait === '1')
    await page
      .waitForFunction(
        () => ((window as unknown as { __demo?: { frames?: number } }).__demo?.frames ?? 0) >= 2,
        null,
        { timeout: Number(process.env.TIMEOUT_MS ?? 280000) },
      )
      .catch(() => logs.push('[shoot] timeout waiting for 2 frames'));
  else await page.waitForTimeout(2500);
  await page.waitForTimeout(500);
  if (process.env.SCROLL)
    await page.evaluate(
      (sel) => document.querySelector(sel)?.scrollIntoView({ block: 'start' }),
      process.env.SCROLL,
    );
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shots, `${name}.png`), fullPage: false });
  if (process.env.FULL === '1')
    await page.screenshot({ path: join(shots, `${name}-full.png`), fullPage: true });
  const info = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    readout: document.getElementById('readout')?.textContent,
    notice: document.getElementById('notice')?.textContent,
    status: document.getElementById('status')?.textContent,
    frames: (window as unknown as { __demo?: { frames?: number } }).__demo?.frames,
    hasWebGPU: 'gpu' in navigator,
  }));
  console.log(JSON.stringify(info));
  for (const l of logs) console.log(l);
  if (process.env.NET === '1') for (const l of net) console.log(`[net] ${l}`);
} finally {
  await browser.close();
  server.close();
}
