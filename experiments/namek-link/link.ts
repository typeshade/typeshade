import { readFileSync, writeFileSync } from 'node:fs';
import { withBlankPage } from './browser.js';
import { linkInPage } from './links-page.js';

const variants = Object.entries(
  JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as Record<string, { vertex: string; fragment: string }>,
);
const exe = process.env.TYPESHADE_CHROMIUM;
const args = ['--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'swiftshader'), '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--disable-gpu-shader-disk-cache', '--disable-gpu-program-cache'];
const rows: Record<string, number[]> = {};
for (const order of [variants, [...variants].reverse()])
  for (const [name, text] of order) {
    const r = await withBlankPage(
      { args, ...(exe === undefined ? { channel: 'chromium' } : { executablePath: exe }) },
      (page) => page.evaluate(linkInPage, text),
    );
    if (r.error !== undefined) throw new Error(`${name}: ${r.error}`);
    (rows[name] ??= []).push(Math.round(r.ms));
    console.log(r.renderer.slice(0, 60), name, Math.round(r.ms));
  }
writeFileSync(process.argv[3]!, JSON.stringify(rows, null, 1));
console.log(JSON.stringify(rows));
process.exit(0);
