import { describe, expect, it, vi } from 'vitest';
import { compile } from '../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from './service.js';

vi.mock('../core/backends/wgsl/spelling.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../core/backends/wgsl/spelling.js')>();
  const { dslError } = await import('../core/diagnostics/error.js');
  return {
    ...actual,
    lit: (): string => {
      throw dslError('SD0017', 'f32 literal Infinity');
    },
  };
});

const FILE = '/output.shade.ts';
const TARGETS = ['wgsl', 'glsl-vertex', 'glsl-fragment'] as const;

describe('compiled output of a module whose emit throws', () => {
  it('preserves a real WGSL emit error in every target', () => {
    const text = `"use typeshade";\nexport const K: f32 = 1.;`;
    const compiled = compile(text, { fileName: FILE });
    expect(compiled.diagnostics).toHaveLength(1);
    expect(compiled.diagnostics[0]).toMatchObject({ code: 'TS8015', category: 'error' });
    expect(compiled.wgsl).toBeUndefined();
    const service = createTypeshadeLanguageService();
    service.openDocument(FILE, text);
    for (const target of TARGETS) {
      const output = service.getCompiledOutput(FILE, target)!;
      expect(output.text).toBe('');
      expect(
        output.diagnostics.map((d) => ({
          code: d.code,
          message: d.message,
          category: d.severity,
          start: d.span.start,
          length: d.span.length,
        })),
      ).toEqual(
        compiled.diagnostics.map(({ code, message, category, start, length }) => ({
          code,
          message,
          category,
          start,
          length,
        })),
      );
    }
  });
});
