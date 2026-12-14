import { build } from 'vite';
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, mkdirSync, createReadStream, appendFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const [, , requested = 'layer1', ...rest0] = process.argv;
const pixelMode = requested === 'pixels';
const refSub = /^refcheck-([a-e])$/.exec(requested);
const mode = pixelMode ? 'render' : refSub ? 'refcheck' : requested;
const rest = refSub ? [...rest0, `sub=${refSub[1]}`] : pixelMode ? [...rest0, 'w=320', 'h=180', 't=2', 'wind=12', 'iterations=10', 'beach=1', 'off=150', 'az=3.1416', 'el=0.05', 'hgt=3', 'pixels=1'] : rest0;
const shot = rest.find((a) => a.startsWith('shot='))?.slice(5);
const dsf = Number(rest.find((a) => a.startsWith('dsf='))?.slice(4) ?? 1);
const qs = rest.filter((a) => !a.startsWith('shot=') && !a.startsWith('dsf='));
if (!process.env.REALGPU) qs.push('software=1');
const dist = join(here, process.env.DIST ?? 'dist');
await build({ configFile: join(here, 'vite.config.mjs'), build: { outDir: dist, emptyOutDir: true } });
const cacheRoot = join(here, 'cache');
if (requested === 'prepare') qs.push(`commit=${execSync('git rev-parse HEAD', { cwd: here }).toString().trim()}`);
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => {
  const p = decodeURIComponent((req.url ?? '/').split('?')[0]!);
  if (p.startsWith('/cache/')) {
    const f = join(cacheRoot, p.slice('/cache/'.length));
    if (!f.startsWith(cacheRoot) || !existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    createReadStream(f).pipe(res);
    return;
  }
  const f = join(dist, p === '/' ? 'index.html' : p);
  if (!existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: process.env.REALGPU
    ? ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-features=Vulkan', '--disable-gpu-sandbox']
    : ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-vulkan=swiftshader', '--enable-features=Vulkan'],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: dsf });
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://localhost:${port}/?mode=${mode}&${qs.join('&')}`);
  await page.waitForFunction(() => (window as any).__out?.done, null, { timeout: Number(process.env.TIMEOUT_MS ?? 280000) });
  const out = await page.evaluate(() => (window as any).__out);
  if (out.blobs) {
    const dest = join(cacheRoot, String(out.cacheDir));
    mkdirSync(dest, { recursive: true });
    const piece = 3 * 1024 * 1024;
    for (const [name, bytes] of Object.entries(out.blobs as Record<string, number>)) {
      const file = join(dest, name);
      rmSync(file, { force: true });
      for (let offset = 0; offset < bytes; offset += piece) {
        const b64 = await page.evaluate(([n, o, l]) => (window as any).__chunk(n, o, l), [name, offset, Math.min(piece, bytes - offset)] as [string, number, number]);
        appendFileSync(file, Buffer.from(b64, 'base64'));
      }
    }
    const manifest = JSON.parse(readFileSync(join(dest, 'manifest.json'), 'utf8'));
    let bad = 0;
    for (const [name, entry] of Object.entries(manifest.files as Record<string, { sha256: string }>)) {
      const got = createHash('sha256').update(readFileSync(join(dest, name))).digest('hex');
      if (got !== entry.sha256) { bad++; console.log(`cache file ${name}: sha256 on disk ${got} differs from the page's ${entry.sha256}`); }
    }
    console.log(`cache ${out.cacheDir}: ${Object.keys(out.blobs).length} files written, ${bad === 0 ? 'every sha256 verified on disk' : bad + ' MISMATCH'}`);
    if (bad > 0) process.exitCode = 1;
  }
  for (const [name, url] of Object.entries(out.pngs ?? {})) writeFileSync(join(here, name), Buffer.from(String(url).split(',')[1]!, 'base64'));
  delete out.pngs;
  const resultsDir = join(here, 'results-realgpu');
  mkdirSync(join(resultsDir, 'raw'), { recursive: true });
  for (const [name, data] of Object.entries(out.files ?? {})) writeFileSync(join(resultsDir, name), Buffer.from(String(data), 'base64'));
  delete out.files;
  if (out.report) {
    for (const line of out.report) console.log(line);
    writeFileSync(join(resultsDir, `${requested}.txt`), out.report.join('\n') + '\n');
    if (out.fail) process.exitCode = 1;
  }
  if (shot && out.png) { writeFileSync(join(here, shot), Buffer.from(String(out.png).split(',')[1]!, 'base64')); delete out.png; }
  else if (shot) await page.screenshot({ path: join(here, shot) });
  mkdirSync(join(here, 'out'), { recursive: true });
  writeFileSync(join(here, 'out', `${mode}.json`), JSON.stringify(out));
  if (pixelMode) {
    const file = join(here, 'results', 'pixels.json');
    if (rest0.includes('update=1')) { writeFileSync(file, JSON.stringify(out.pixelPoints, null, 1) + '\n'); console.log('pixels: reference written'); }
    else {
      const reference = JSON.parse(readFileSync(file, 'utf8')) as { x: number; y: number; rgb: number[] }[];
      const tolerance = 3;
      let worst = 0;
      reference.forEach((r, i) => { const got = out.pixelPoints[i].rgb as number[]; const d = Math.max(...r.rgb.map((v, c) => Math.abs(v - got[c]!))); worst = Math.max(worst, d); console.log(`pixel ${i} (${r.x},${r.y}) reference ${r.rgb} got ${got} max difference ${d}${d > tolerance ? '  FAIL' : ''}`); });
      console.log(`pixels: worst difference ${worst} of 255, tolerance ${tolerance}: ${worst > tolerance ? 'FAIL' : 'ok'}`);
      process.exitCode = worst > tolerance ? 1 : 0;
    }
  }
  console.log(JSON.stringify(out, (k, v) => (typeof v === 'string' && v.length > 1500 ? `<${v.length} chars>` : v)).slice(0, 4000));
} finally {
  await browser.close();
  server.close();
}
