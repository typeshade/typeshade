import { fileURLToPath } from 'node:url';
import { typeshade } from '../../src/vite.ts';

const src = (p) => fileURLToPath(new URL(`../../src/${p}`, import.meta.url));

export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [typeshade()],
  resolve: {
    alias: [
      { find: /^typeshade\/runtime\/internal$/, replacement: src('runtime-internal.ts') },
      { find: /^typeshade\/runtime$/, replacement: src('runtime.ts') },
    ],
  },
  build: { outDir: 'dist', emptyOutDir: true, target: 'esnext', minify: false },
  logLevel: 'warn',
};
