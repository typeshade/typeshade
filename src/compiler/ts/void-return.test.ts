import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const compilerErrors = (src: string): string[] =>
  compile(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const editorDiagnostics = (src: string): string[] => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', src);
  return service.getDiagnostics('a.ts').map((d) => `${d.source} ${String(d.code)} ${d.message}`);
};

const HELPER = `"use typeshade";
function g(x: f32): void {
  return x;
}
@fragment export function fs(): vec4 {
  g(1.);
  return vec4(1.);
}
`;

const ENTRY = `"use typeshade";
@fragment export function fs(): void {
  return vec4(1.);
}
`;

describe('a `: void` function that returns a value is refused (#212)', () => {
  it('a helper: TS8003 on the return, and nothing emitted', () => {
    const message =
      'Function "g" returns void but returns a value of type f32: write ": f32" as its return ' +
      'type, or return nothing.';
    const r = compile(HELPER);
    expect(compilerErrors(HELPER)).toEqual([`TS8003 ${message}`]);
    expect(r.diagnostics[0]!.start).toBe(HELPER.indexOf('return x'));
    expect(r.wgsl).toBeUndefined();
    expect(r.glsl).toBeUndefined();
    expect(editorDiagnostics(HELPER)).toEqual([`typeshade TS8003 ${message}`]);
  });

  it('an entry: the annotation it names is spelled as an author writes it', () => {
    const message =
      'Function "fs" returns void but returns a value of type vec4: write ": vec4" as its ' +
      'return type, or return nothing.';
    const r = compile(ENTRY);
    expect(compilerErrors(ENTRY)).toEqual([`TS8003 ${message}`]);
    expect(r.wgsl).toBeUndefined();
    expect(editorDiagnostics(ENTRY)).toEqual([`typeshade TS8003 ${message}`]);
  });

  it('each valued return is reported where it is', () => {
    const src = `"use typeshade";
function g(x: f32): void {
  if (x > 0.) {
    return x;
  }
  return 2. * x;
}
@fragment export function fs(): vec4 {
  g(1.);
  return vec4(1.);
}
`;
    const starts = compile(src)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => d.start);
    expect(starts).toEqual([src.indexOf('return x'), src.indexOf('return 2.')]);
  });

  it('the remedy compiles clean in both halves', () => {
    const fixed = HELPER.replace('): void {', '): f32 {');
    expect(compilerErrors(fixed)).toEqual([]);
    expect(editorDiagnostics(fixed)).toEqual([]);
  });
});

describe('what Tint accepts still compiles', () => {
  it('a `: void` helper with a bare return', () => {
    const src = `"use typeshade";
function g(x: f32): void {
  if (x > 0.) {
    return;
  }
}
@fragment export function fs(): vec4 {
  g(1.);
  return vec4(1.);
}
`;
    expect(compilerErrors(src)).toEqual([]);
    expect(compile(src).wgsl).toContain('fn g(x: f32) {');
    expect(editorDiagnostics(src)).toEqual([]);
  });

  it('a `: void` entry with no return', () => {
    const src = `"use typeshade";
@compute([64]) export function main(): void {
}
`;
    expect(compilerErrors(src)).toEqual([]);
    expect(compile(src).wgsl).toContain('fn main() {');
    expect(editorDiagnostics(src)).toEqual([]);
  });
});
