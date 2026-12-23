import { describe, expect, it } from 'bun:test';
import { configureVite } from './vite-config.js';

const CONFIG = `import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [],
});
`;

describe('configureVite', () => {
  it('adds the plugin to a static plugin list', () => {
    const edited = configureVite('/w/vite.config.ts', CONFIG);
    expect(edited).toContain("from 'typeshade/vite'");
    expect(edited).toMatch(/plugins: \[\s*typeshade\(\)/);
  });

  it('refuses a configuration with a syntax error and names the file', () => {
    expect(() => configureVite('/w/vite.config.ts', 'export default {')).toThrow(
      '/w/vite.config.ts: fix its syntax before running typeshade init.',
    );
  });
});
