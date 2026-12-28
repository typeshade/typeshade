import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const text = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const plugin = JSON.parse(text('../package.json')) as {
  exports: Record<string, string>;
  files: string[];
  dependencies: Record<string, string>;
};
const root = JSON.parse(text('../../../package.json')) as { dependencies: Record<string, string> };

describe('the manifest of @typeshade/prettier-plugin', () => {
  it('names the built entry, and ships no TypeScript source', () => {
    expect(plugin.exports).toEqual({ '.': './dist/index.js' });
    expect(plugin.files).toEqual(['dist', 'LICENSE', 'NOTICE']);
  });

  it('depends on the TypeScript version that the compiler pins', () => {
    expect(plugin.dependencies['typescript']).toBe(root.dependencies['typescript']!);
  });

  it('carries the licence texts of the repository', () => {
    for (const file of ['LICENSE', 'NOTICE']) {
      expect([file, text(`../${file}`)]).toEqual([file, text(`../../../${file}`)]);
    }
  });
});
