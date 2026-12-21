import { describe, expect, it } from 'vitest';
import { TS_CODES } from '../codes.js';
import { compileTsSource } from '../source-file.js';

const BROKEN = '"use typeshade";\nexport function f( { return 1 }';
const NO_DIRECTIVE = 'let x = 1;';
const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

describe('the file name of a compile result', () => {
  it.each([
    'a.shade.ts',
    '/w/a.shade.ts',
    'C:/w/a.shade.ts',
    'file:///w/a.shade.ts',
    'untitled:Untitled-1',
  ])('carries %s on every diagnostic of a syntax error', (fileName) => {
    const { diagnostics } = compileTsSource(BROKEN, { fileName });
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.every((d) => d.code === TS_CODES.SYNTAX)).toBe(true);
    expect(new Set(diagnostics.map((d) => d.fileName))).toEqual(new Set([fileName]));
  });

  it('carries the file name on a missing-directive diagnostic', () => {
    const { diagnostics } = compileTsSource(NO_DIRECTIVE, { fileName: 'untitled:Untitled-1' });
    expect(diagnostics.map((d) => d.fileName)).toEqual(['untitled:Untitled-1']);
  });

  it('carries the file name on the span of each lowered function', () => {
    const { funcs } = compileTsSource(SHADER, { fileName: 'untitled:Untitled-1' });
    expect(funcs.length).toBeGreaterThan(0);
    expect(funcs.map((f) => f.span?.file)).toEqual(funcs.map(() => 'untitled:Untitled-1'));
  });

  it('keeps a rooted file name as the program holds it', () => {
    const { diagnostics, sourceFile } = compileTsSource(BROKEN, { fileName: '/w/a.shade.ts' });
    expect(sourceFile.fileName).toBe('/w/a.shade.ts');
    expect(diagnostics[0]!.fileName).toBe('/w/a.shade.ts');
  });
});
