import { defineConfig } from 'vite';
import { typeshade } from 'typeshade/vite';

export default defineConfig({
  plugins: [typeshade()],
  build: {
    lib: {
      entry: { plain: 'src/plain.ts' },
      formats: ['es'],
      fileName: (_f, name) => `${name}.js`,
    },
    outDir: 'out-plain',
  },
});
