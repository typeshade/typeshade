import { build } from 'vite';
import { copyFileSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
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
    lib: {
      entry: join(here, 'demo.ts'),
      formats: ['iife'],
      name: 'TypeShadeOceanDemo',
      fileName: () => 'demo.js',
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  logLevel: 'warn',
});

mkdirSync(dist, { recursive: true });
copyFileSync(join(tmp, 'demo.js'), join(dist, 'demo.js'));
copyFileSync(join(here, 'page', 'index.html'), join(dist, 'index.html'));
copyFileSync(
  join(here, '..', 'results-realgpu', 'sheet-4c2-A-to-D.png'),
  join(dist, 'sheet-4c2-A-to-D.png'),
);
if (process.env.MAP !== '1') rmSync(tmp, { recursive: true, force: true });
for (const f of readdirSync(dist)) console.log(`${statSync(join(dist, f)).size}\t${f}`);
