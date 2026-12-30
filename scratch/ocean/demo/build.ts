import { build } from 'vite';
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { typeshade } from '../../../src/vite.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const dist = join(here, 'dist');
const tmp = join(here, '.build');
const src = (p: string) => fileURLToPath(new URL(`../../../src/${p}`, import.meta.url));

rmSync(tmp, { recursive: true, force: true });
await build({
  configFile: false,
  root: here,
  plugins: [typeshade()],
  resolve: {
    alias: [
      { find: /^typeshade\/runtime\/internal$/, replacement: src('runtime-internal.ts') },
      { find: /^typeshade\/runtime$/, replacement: src('runtime.ts') },
    ],
  },
  build: {
    outDir: tmp,
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: process.env.MAP === '1',
    rollupOptions: {
      input: { main: join(here, 'demo.ts') },
      preserveEntrySignatures: false,
      output: { entryFileNames: 'main.js', chunkFileNames: '[name].js' },
    },
  },
  logLevel: 'warn',
});

mkdirSync(dist, { recursive: true });
for (const f of readdirSync(dist))
  if (f.endsWith('.js') || f.endsWith('.map')) rmSync(join(dist, f));
for (const f of readdirSync(tmp))
  if (f.endsWith('.js') || f.endsWith('.map')) copyFileSync(join(tmp, f), join(dist, f));
const excerpt = JSON.parse(readFileSync(join(here, 'page', 'excerpt.json'), 'utf8')) as {
  ts: string;
  wgsl: string;
  stats: Record<string, number>;
};
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const format = (n: number) => n.toLocaleString('en-US');
let page = readFileSync(join(here, 'page', 'index.html'), 'utf8')
  .replace('<!--@ts-->', () => escape(excerpt.ts))
  .replace('<!--@wgsl-->', () => escape(excerpt.wgsl));
for (const [key, value] of Object.entries(excerpt.stats))
  page = page.replaceAll(`{{${key}}}`, typeof value === 'number' ? format(value) : String(value));
if (/<!--@|\{\{\w+\}\}/.test(page)) throw new Error('unreplaced placeholder in index.html');
writeFileSync(join(dist, 'index.html'), page);
copyFileSync(
  join(here, '..', 'results-realgpu', 'sheet-4c2-A-to-D.png'),
  join(dist, 'sheet-4c2-A-to-D.png'),
);
if (process.env.MAP !== '1') rmSync(tmp, { recursive: true, force: true });
for (const f of readdirSync(dist)) console.log(`${statSync(join(dist, f)).size}\t${f}`);
