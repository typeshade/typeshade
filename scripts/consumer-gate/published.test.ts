import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { SKIPPED_EXPORTS } from './entries.js';
import { PUBLISHED_COMPILER_OPTIONS, publishedSpecifiers, typesFor } from './published.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('the published consumer of the consumer gate', () => {
  it('imports each export of package.json but the types-only ones', () => {
    const exports = Object.keys(
      (
        JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
          exports: Record<string, unknown>;
        }
      ).exports,
    );
    const specifiers = publishedSpecifiers(ROOT);
    expect(specifiers).toContain('typeshade');
    expect(specifiers).toContain('typeshade/compiler');
    expect(specifiers).toContain('typeshade/language-service');
    expect(specifiers).toContain('typeshade/examples');
    expect(specifiers.length).toBe(exports.length - SKIPPED_EXPORTS.length);
  });

  it('checks the libraries with the lib of a browser host and no Node types', () => {
    expect(PUBLISHED_COMPILER_OPTIONS.skipLibCheck).toBe(false);
    expect(PUBLISHED_COMPILER_OPTIONS.lib).toEqual(['ES2022', 'DOM', 'DOM.Iterable']);
    expect(typesFor('5.9.3')).toEqual(['@webgpu/types']);
    expect(typesFor('6.0.3')).toEqual([]);
    expect(typesFor('7.1.2')).toEqual([]);
  });
});
