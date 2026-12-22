import { defineConfig } from 'vite';
import { typeshade } from 'typeshade/vite';

export default defineConfig({
  plugins: [typeshade()],
  build: { outDir: 'dist-plain', rollupOptions: { input: 'plain.html' } },
});
