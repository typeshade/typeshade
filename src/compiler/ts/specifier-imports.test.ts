import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';

describe('the specifier rule stays free of the file system', () => {
  it('imports no node: module, so the language service runs in a browser worker', () => {
    const source = readFileSync(new URL('./specifier.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/from\s+['"]node:/);
  });
});
