import { describe, expect, it } from 'bun:test';
import {
  compileTsSource,
  isTypeshadeSource,
  USE_TYPESHADE,
  hasUseTypeshadeDirective,
  findUseTypeshadeDirective,
} from './index.js';
import { TS_CODES } from './codes.js';
import { withSharedApi } from './program/session.js';
import { countRequests, requestTotal } from '../../testing/typescript-api-handles.js';

describe('Phase 1 — "use typeshade" directive', () => {
  it('detects a top-level double-quoted directive', () => {
    const source = `"use typeshade";\nexport function f(): void {}`;
    expect(isTypeshadeSource(source)).toBe(true);
    const result = compileTsSource(source);
    expect(result.hasDirective).toBe(true);
    expect(result.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('detects a top-level single-quoted directive', () => {
    const source = `'use typeshade';\nfunction g(): void {}`;
    expect(isTypeshadeSource(source)).toBe(true);
    expect(compileTsSource(source).hasDirective).toBe(true);
  });

  it('detects the directive when it is the only statement', () => {
    const source = `"use typeshade";`;
    expect(isTypeshadeSource(source)).toBe(true);
    const result = compileTsSource(source);
    expect(result.hasDirective).toBe(true);
    expect(result.funcs).toEqual([]);
  });

  it('detects the directive after an import declaration', () => {
    const source = `
      import { something } from './other.js';
      "use typeshade";
      export function add(a: f32, b: f32): f32 { return a + b; }
    `;
    expect(isTypeshadeSource(source)).toBe(true);
    expect(compileTsSource(source).hasDirective).toBe(true);
  });

  it('detects the directive after other top-level statements', () => {
    const source = `
      const prelude = 1;
      "use typeshade";
      export function h(): void {}
    `;
    expect(isTypeshadeSource(source)).toBe(true);
    expect(compileTsSource(source).hasDirective).toBe(true);
  });

  it('detects the first directive when multiple are present', () => {
    const source = `
      "use typeshade";
      "use typeshade";
      function f(): void {}
    `;
    expect(findUseTypeshadeDirective(source, 'm.ts')).toBeDefined();
    expect(compileTsSource(source).hasDirective).toBe(true);
  });

  it('returns hasDirective=false and one MISSING_DIRECTIVE error when the directive is absent', () => {
    const source = `export function add(a: number, b: number): number {\n  return a + b;\n}`;
    expect(isTypeshadeSource(source)).toBe(false);
    const result = compileTsSource(source);
    expect(result.hasDirective).toBe(false);
    expect(result.funcs).toEqual([]);
    expect(result.wgsl).toBeUndefined();
    expect(result.diagnostics.map((d) => [d.code, d.category])).toEqual([
      [TS_CODES.MISSING_DIRECTIVE, 'error'],
    ]);
  });

  it('returns hasDirective=false and a MISSING_DIRECTIVE error for an empty source', () => {
    expect(isTypeshadeSource('')).toBe(false);
    const result = compileTsSource('');
    expect(result.hasDirective).toBe(false);
    expect(result.funcs).toEqual([]);
    expect(result.diagnostics.map((d) => d.code)).toEqual([TS_CODES.MISSING_DIRECTIVE]);
  });

  it('emits an error diagnostic when requireDirective is true and directive is missing', () => {
    const result = compileTsSource('const x = 1;', { requireDirective: true });
    expect(result.hasDirective).toBe(false);
    expect(result.diagnostics.length).toBe(1);
    expect(result.diagnostics[0]!.category).toBe('error');
    expect(result.diagnostics[0]!.message).toContain(USE_TYPESHADE);
  });

  it('emits the same diagnostic by default as with requireDirective: true', () => {
    const byDefault = compileTsSource('const x = 1;');
    const explicit = compileTsSource('const x = 1;', { requireDirective: true });
    expect(byDefault.diagnostics).toEqual(explicit.diagnostics);
  });

  it('does not emit diagnostics when requireDirective is false and directive is missing', () => {
    const result = compileTsSource('const x = 1;', { requireDirective: false });
    expect(result.hasDirective).toBe(false);
    expect(result.funcs).toEqual([]);
    expect(result.diagnostics).toEqual([]);
  });

  it('ignores the directive when it appears only inside a function body', () => {
    const source = `
      function outer() {
        "use typeshade";
        return 1;
      }
    `;
    expect(isTypeshadeSource(source)).toBe(false);
    expect(compileTsSource(source).hasDirective).toBe(false);
  });

  it('ignores the directive inside a block or namespace', () => {
    const source = `
      {
        "use typeshade";
      }
      namespace N {
        "use typeshade";
      }
    `;
    expect(isTypeshadeSource(source)).toBe(false);
  });

  it('rejects a directive with wrong casing', () => {
    expect(isTypeshadeSource('"Use TypeShade";')).toBe(false);
    expect(isTypeshadeSource('"USE TYPESHADE";')).toBe(false);
  });

  it('rejects a directive with leading/trailing whitespace inside quotes', () => {
    expect(isTypeshadeSource('" use typeshade ";')).toBe(false);
  });

  it('rejects a directive with extra internal whitespace', () => {
    expect(isTypeshadeSource('"use  typeshade";')).toBe(false);
  });

  it('rejects a template-literal form of the directive', () => {
    expect(isTypeshadeSource('`use typeshade`;')).toBe(false);
  });

  it('rejects a concatenated or parenthesized non-literal expression', () => {
    expect(isTypeshadeSource('"use " + "typeshade";')).toBe(false);
    expect(isTypeshadeSource('("use typeshade");')).toBe(false);
  });

  it('rejects a near-miss string', () => {
    expect(isTypeshadeSource('"use typeshade!";')).toBe(false);
  });

  it('findUseTypeshadeDirective returns the span of the statement', () => {
    const source = `\n"use typeshade";\nconst x = 1;`;
    const span = findUseTypeshadeDirective(source, 't.ts');
    expect(span).toEqual({ start: 1, length: '"use typeshade";'.length });
    expect(hasUseTypeshadeDirective(source, 't.ts')).toBe(true);
  });

  it('findUseTypeshadeDirective counts a leading byte order mark in the span', () => {
    const source = '\uFEFF"use typeshade";\nconst x = 1;';
    expect(findUseTypeshadeDirective(source, 't.ts')).toEqual({
      start: 1,
      length: '"use typeshade";'.length,
    });
  });

  it('findUseTypeshadeDirective returns undefined when absent', () => {
    expect(findUseTypeshadeDirective('const x = 1;', 't.ts')).toBeUndefined();
    expect(hasUseTypeshadeDirective('const x = 1;', 't.ts')).toBe(false);
  });

  it('findUseTypeshadeDirective ignores a directive inside a nested scope', () => {
    const source = 'function f() {\n  "use typeshade";\n}';
    expect(findUseTypeshadeDirective(source, 't.ts')).toBeUndefined();
  });

  it('answers a text that never says use typeshade without a request', () => {
    isTypeshadeSource('const x = 1;');
    withSharedApi((api) => {
      const { value, requests } = countRequests(api, () => isTypeshadeSource('const x = 1;'));
      expect(value).toBe(false);
      expect(requestTotal(requests)).toBe(0);
    });
  });

  it('names a diagnostic with the fileName that the caller gave', () => {
    const named = compileTsSource('let x = 1;', { fileName: 'transform.ts' });
    expect(named.diagnostics.map((d) => d.fileName)).toEqual(['transform.ts']);
  });

  it('uses the default fileName when none is provided', () => {
    const unnamed = compileTsSource('let x = 1;');
    expect(unnamed.diagnostics.map((d) => d.fileName)).toEqual(['typeshade-input.ts']);
  });

  it('lowers transform() once the frontend is connected', () => {
    const withDir = compileTsSource(`
      "use typeshade";
      export function transform(a: f32, b: f32): f32 {
        const x = a + b;
        return x * 2;
      }
    `);
    expect(withDir.funcs.map((f) => f.name)).toEqual(['transform']);
    expect(withDir.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const without = compileTsSource('export function f() {}');
    expect(without.funcs).toEqual([]);
    expect(without.diagnostics.map((d) => d.code)).toEqual([TS_CODES.MISSING_DIRECTIVE]);
  });

  it('exposes the exact directive string constant', () => {
    expect(USE_TYPESHADE).toBe('use typeshade');
  });
});
