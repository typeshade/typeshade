import { describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { createTypeshadeLanguageService } from '../../../language-service/service.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const NAME = '/p/lib.shade.ts';
const TEXT = `"use typeshade";\nexport async function lum(c: vec3): f32 {\n  return c.x;\n}\n`;
const SAID =
  '"lum" is async, and a shader function runs to completion in one call: there is no event loop to wait on. Remove "async" and each "await".';

const compiled = (): string[][] =>
  compile(TEXT, { fileName: NAME }).diagnostics.map((d) => [String(d.code), d.message]);

describe('a compile starts from no refusal of an earlier run on the same text', () => {
  it('compile() refuses what the editor refused in the file it holds open, and the editor still does', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(NAME, TEXT);
    try {
      const shown = (): string[][] =>
        service.getDiagnostics(NAME).map((d) => [String(d.code), d.message]);
      expect(shown()).toEqual([['TS8013', SAID]]);
      expect(compiled()).toEqual([['TS8013', SAID]]);
      expect(compiled()).toEqual([['TS8013', SAID]]);
      service.updateDocument(NAME, TEXT);
      service.updateDocument(NAME, `${TEXT}\n`);
      service.updateDocument(NAME, TEXT);
      expect(shown()).toEqual([['TS8013', SAID]]);
    } finally {
      service.closeDocument(NAME);
    }
  });
});

const SHOWN = '/p/shown.shade.ts';
const ELSEWHERE = '/p/elsewhere.shade.ts';

const RESULT_WRITTEN = (written: string): string => `"use typeshade";
export function gg()${written} {
  return (5|0);
}
export function t(vi: u32): u32 {
  let a = 4;
  if (vi > 3) {
    a = gg();
  }
  return a;
}
`;
const MISMATCH = 'Function "t" return type mismatch: declared u32, got i32.';

const MINIMUM_WRITTEN = (written: string): string => `"use typeshade";
function g(p: i32): i32 { return abs(p); }
export function gg()${written} { return (1 << 30); }
export function t(): f32 { return f32(g(gg() + gg())); }
`;
const UNPROVEN_ABS =
  'The compiler cannot prove that the u32 bits and the TypeScript value of "p" agree, so the "abs" does not say which value it means.';

const STATIC_WRITTEN = (written: string): string => `"use typeshade";
class S { static K${written} = 16777217; }
export function t(vi: u32): u32 { return vi + u32(S.K); }
`;

const codesOf = (fileName: string, text: string): string[][] =>
  compile(text, { fileName }).diagnostics.map((d) => [String(d.code), d.message]);

describe('an annotation the author wrote is read as written, after the editor projected the same text', () => {
  it('reads a written result type the same while the editor shows the file without it', () => {
    const accepted = RESULT_WRITTEN(': i32');
    bothRefuse(accepted, 'TS8003', MISMATCH, { fileName: ELSEWHERE });
    const service = createTypeshadeLanguageService();
    service.openDocument(SHOWN, RESULT_WRITTEN(''));
    const shown = (): string[][] =>
      service.getDiagnostics(SHOWN).map((d) => [String(d.code), d.message]);
    try {
      expect(shown()).toEqual(codesOf(ELSEWHERE, RESULT_WRITTEN('')));
      expect(codesOf(SHOWN, accepted)).toEqual([['TS8003', MISMATCH]]);
      service.updateDocument(SHOWN, accepted);
      expect(shown()).toEqual([['TS8003', MISMATCH]]);
      expect(codesOf(SHOWN, accepted)).toEqual([['TS8003', MISMATCH]]);
    } finally {
      service.closeDocument(SHOWN);
    }
  });

  it('proves the i32 minimum under abs from the written result type, not from the shown file', () => {
    const accepted = MINIMUM_WRITTEN(': i32');
    bothRefuse(accepted, 'TS8003', UNPROVEN_ABS, { fileName: ELSEWHERE });
    bothTake(MINIMUM_WRITTEN(''), { fileName: ELSEWHERE });
    const service = createTypeshadeLanguageService();
    service.openDocument(SHOWN, MINIMUM_WRITTEN(''));
    try {
      expect(service.getDiagnostics(SHOWN)).toEqual([]);
      expect(codesOf(SHOWN, accepted)).toEqual([['TS8003', UNPROVEN_ABS]]);
      expect(codesOf(SHOWN, accepted)).toEqual([['TS8003', UNPROVEN_ABS]]);
      expect(service.getDiagnostics(SHOWN)).toEqual([]);
    } finally {
      service.closeDocument(SHOWN);
    }
  });

  it('emits a written static field type the same while the editor shows the file without it', () => {
    const accepted = STATIC_WRITTEN(': f32');
    const alone = bothTake(accepted, { fileName: ELSEWHERE }).result.wgsl;
    expect(alone).toContain('(vi + u32(S_K))');
    const service = createTypeshadeLanguageService();
    service.openDocument(SHOWN, STATIC_WRITTEN(''));
    try {
      expect(service.getDiagnostics(SHOWN)).toEqual([]);
      const held = compile(accepted, { fileName: SHOWN });
      expect(held.diagnostics).toEqual([]);
      expect(held.wgsl).toBe(alone);
      expect(compile(accepted, { fileName: SHOWN }).wgsl).toBe(alone);
    } finally {
      service.closeDocument(SHOWN);
    }
  });
});

const ENTRY = '/p/a.shade.ts';
const LIB = '/p/k.shade.ts';
const IMPORTING = `"use typeshade";
import { K } from "./k.shade.ts";
export function t(vi: u32): u32 {
  return vi * K;
}
`;
const UNTYPED = `"use typeshade";\nexport const K = 7;\n`;
const FLOAT = `"use typeshade";\nexport const K: f32 = 7.0;\n`;

const inContext = (lib: string) =>
  compile(IMPORTING, { fileName: ENTRY, readDocument: (name) => (name === LIB ? lib : undefined) });

describe('one text under two import contexts', () => {
  it('gives each context its own answer, and the editor keeps its own', () => {
    const service = createTypeshadeLanguageService();
    service.openDocument(LIB, UNTYPED);
    service.openDocument(ENTRY, IMPORTING);
    try {
      const at = service.positionAt(ENTRY, IMPORTING.indexOf('{ K') + 2);
      const hover = (): string | undefined => service.getHover(ENTRY, at)?.contents;
      expect(service.getDiagnostics(ENTRY)).toEqual([]);
      const shown = hover();
      expect(shown).toContain('(alias) const K = 7');
      expect(inContext(UNTYPED).wgsl).toContain('(vi * 7u)');
      const float = inContext(FLOAT);
      expect(float.diagnostics.map((d) => d.code)).toContain('TS8003');
      expect(float.wgsl).toBeUndefined();
      expect(hover()).toBe(shown);
      expect(service.getDiagnostics(ENTRY)).toEqual([]);
      expect(inContext(UNTYPED).wgsl).toContain('(vi * 7u)');
    } finally {
      service.closeDocument(ENTRY);
      service.closeDocument(LIB);
    }
  });
});

const HELD = '/p/held.shade.ts';
const HELD_ELSEWHERE = '/p/held-elsewhere.shade.ts';
const HELD_TEXT = `"use typeshade";
class C {
  a: f32 = 1.;
  constructor(a: f32) { this.a = a; }
  m(y: f32): f32 { return y + this.a; }
  static s(y: f32): f32 { return y + 1.; }
}
export function h(x: f32): f32 {
  function C_s(y: f32): f32 { return y * 7.; }
  const c = new C(2.);
  const f = C.s;
  const g = c.m;
  return f(x) * 10. + g(x) + C_s(x);
}
`;

describe('a method held as a value lowers the same in each run of one text', () => {
  it('emits the same function values while the editor holds the file, compile after compile', () => {
    const alone = bothTake(HELD_TEXT, { fileName: HELD_ELSEWHERE }).result;
    expect(alone.eval('h', [5])).toBe(60 + 7 + 35);
    const service = createTypeshadeLanguageService();
    service.openDocument(HELD, HELD_TEXT);
    try {
      expect(service.getDiagnostics(HELD)).toEqual([]);
      const first = compile(HELD_TEXT, { fileName: HELD });
      const second = compile(HELD_TEXT, { fileName: HELD });
      expect(first.diagnostics).toEqual([]);
      expect(second.diagnostics).toEqual([]);
      expect(first.wgsl).toBe(alone.wgsl);
      expect(second.wgsl).toBe(alone.wgsl);
      expect(service.getDiagnostics(HELD)).toEqual([]);
    } finally {
      service.closeDocument(HELD);
    }
  });
});
