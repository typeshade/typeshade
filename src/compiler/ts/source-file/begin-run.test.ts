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

const UNPROVEN_SUM =
  'The compiler cannot prove that the u32 bits and the TypeScript value of "gg() + gg()" agree, so the "i32" written for "p" of "g" does not say which value it means.';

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
    bothRefuse(MINIMUM_WRITTEN(''), 'TS8003', UNPROVEN_SUM, { fileName: ELSEWHERE });
    const service = createTypeshadeLanguageService();
    const shown = (): string[] => service.getDiagnostics(SHOWN).map((d) => d.message);
    service.openDocument(SHOWN, MINIMUM_WRITTEN(''));
    try {
      expect(shown()).toEqual([UNPROVEN_SUM]);
      expect(codesOf(SHOWN, accepted)).toEqual([['TS8003', UNPROVEN_ABS]]);
      expect(codesOf(SHOWN, accepted)).toEqual([['TS8003', UNPROVEN_ABS]]);
      expect(shown()).toEqual([UNPROVEN_SUM]);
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

const WRITTEN = '/p/writes.shade.ts';
const WRITES_ELSEWHERE = '/p/writes-elsewhere.shade.ts';
const WRITES_TEXT = `"use typeshade";
class Cell { v: f32 = 0.; tick(): void { this.v += 1.; } }
class Slow extends Cell { override tick(): void { this.v += 3.; } }
class K { go(q: array<Cell, 2>, f: (c: Cell) => void): void { q.forEach(f); } }
function set(c: Cell): void { c.v += 2.; }
export function h(x: f32): f32 {
  const q: array<Cell, 2> = [new Cell(), new Cell()];
  let p = new Cell();
  p.v = x;
  p = new Cell();
  p.tick();
  const s = new Slow();
  s.tick();
  new K().go(q, set);
  return q[0].v * 100. + q[1].v * 10. + p.v + s.v;
}
`;
const LOST_TEXT = WRITES_TEXT.replace('q.forEach(f); }', 'q.forEach(f); q[0].v = 5.; }');

describe('the writes of a caller’s object are read the same in each run of one text', () => {
  for (const [name, text, codes] of [
    ['accepted', WRITES_TEXT, []],
    ['refused', LOST_TEXT, ['TS8018']],
  ] as const) {
    it(`${name}, while the editor holds the file, compile after compile`, () => {
      const alone = compile(text, { fileName: WRITES_ELSEWHERE });
      const said = alone.diagnostics.map((d) => [String(d.code), d.message]);
      expect([...new Set(said.map(([code]) => code))]).toEqual([...codes]);
      if (codes.length === 0) expect(alone.eval('h', [5])).toBe(224);
      const service = createTypeshadeLanguageService();
      service.openDocument(WRITTEN, text);
      const shown = (): string[][] =>
        service.getDiagnostics(WRITTEN).map((d) => [String(d.code), d.message]);
      try {
        expect(shown()).toEqual(said);
        for (const again of [1, 2]) {
          const held = compile(text, { fileName: WRITTEN });
          expect([again, held.diagnostics.map((d) => [String(d.code), d.message])]).toEqual([
            again,
            said,
          ]);
          expect(held.wgsl).toBe(alone.wgsl);
        }
        expect(shown()).toEqual(said);
      } finally {
        service.closeDocument(WRITTEN);
      }
    });
  }
});

const INTEGER = '/p/integer.shade.ts';
const INTEGER_ELSEWHERE = '/p/integer-elsewhere.shade.ts';
const FLAG_READ = (written: string): string => `"use typeshade";
enum F { A = 1, C = 7 }
const S${written} = 5 | 2;
export function t(w: u32): u32 { return (w & S) + (w & F.C); }
`;
const OVERRIDDEN = `"use typeshade";
enum F { A = 1 }
class G { static V = 1; static r(w: u32): u32 { return w + (F.A | this.V); } }
class K extends G { static get V(): i32 { return 6; } }
export function t(w: u32): u32 { return G.r(w) + K.r(w); }
`;

describe('a named integer constant reads the same in each run of one text', () => {
  it.each([
    ['a constant with no written type', FLAG_READ(''), []],
    [
      'a constant written i32',
      FLAG_READ(': i32'),
      [
        'Type mismatch: cannot bitwise u32 and i32 — WGSL has no implicit integer conversion. ' +
          'Cast one side: u32(…) or i32(…), e.g. a + u32(b).',
      ],
    ],
    [
      'a static field that a getter replaces',
      OVERRIDDEN,
      [
        'Type mismatch: cannot + u32 and i32 — WGSL has no implicit integer conversion. ' +
          'Cast one side: u32(…) or i32(…), e.g. a + u32(b).',
      ],
    ],
  ])('%s, compile after compile, while the editor holds the file', (_, text, refusals) => {
    const alone = compile(text, { fileName: INTEGER_ELSEWHERE });
    expect(alone.diagnostics.map((d) => d.message)).toEqual(refusals);
    const service = createTypeshadeLanguageService();
    service.openDocument(INTEGER, FLAG_READ(''));
    try {
      expect(service.getDiagnostics(INTEGER)).toEqual([]);
      service.updateDocument(INTEGER, text);
      const shown = () => service.getDiagnostics(INTEGER).map((d) => d.message);
      expect(shown()).toEqual(refusals);
      for (const run of [1, 2]) {
        const held = compile(text, { fileName: INTEGER });
        expect(
          held.diagnostics.map((d) => d.message),
          `run ${run}`,
        ).toEqual(refusals);
        expect(held.wgsl, `run ${run}`).toBe(alone.wgsl);
      }
      service.updateDocument(INTEGER, FLAG_READ(''));
      expect(service.getDiagnostics(INTEGER)).toEqual([]);
      service.updateDocument(INTEGER, text);
      expect(shown()).toEqual(refusals);
    } finally {
      service.closeDocument(INTEGER);
    }
  });

  it('gives each import context its own answer', () => {
    const entry = `"use typeshade";
import { S } from "./k.shade.ts";
export function t(w: u32): u32 { return w & S; }
`;
    const against = (written: string) =>
      compile(entry, {
        fileName: ENTRY,
        readDocument: (name) =>
          name === LIB ? `"use typeshade";\nexport const S${written} = 5 | 2;\n` : undefined,
      });
    expect(against('').wgsl).toContain('(w & 7u)');
    expect(against(': i32').diagnostics.map((d) => d.code)).toEqual(['TS8003']);
    expect(against('').wgsl).toContain('(w & 7u)');
  });
});

const CYCLE = (name: string): string => `"use typeshade";
export function t(n: i32): i32 {
  let ${name} = 0;
  function down(k: i32): i32 { ${name} += k; return k <= 0 ? ${name} : down(k - 1); }
  return down(n);
}
`;
const WRITES = (name: string): string =>
  `"down" is in a call cycle that writes "${name}", a variable of a function around it. This is not supported yet (change 0163).`;

describe('the names of a refused recursion are those of the compiled text', () => {
  it('compile after compile, while the editor holds the file with another name', () => {
    bothRefuse(CYCLE('sum'), 'TS8031', WRITES('sum'), { fileName: ELSEWHERE });
    const service = createTypeshadeLanguageService();
    service.openDocument(SHOWN, CYCLE('all'));
    try {
      const shown = () => service.getDiagnostics(SHOWN).map((d) => [String(d.code), d.message]);
      expect(shown()).toEqual([['TS8031', WRITES('all')]]);
      expect(codesOf(SHOWN, CYCLE('sum'))).toEqual([['TS8031', WRITES('sum')]]);
      expect(codesOf(SHOWN, CYCLE('all'))).toEqual([['TS8031', WRITES('all')]]);
      expect(codesOf(SHOWN, CYCLE('sum'))).toEqual([['TS8031', WRITES('sum')]]);
      expect(shown()).toEqual([['TS8031', WRITES('all')]]);
    } finally {
      service.closeDocument(SHOWN);
    }
  });
});

describe('a class that a narrowing loses reads the same in each run of one text', () => {
  const LOST = '/p/lost.shade.ts';
  const CLASSES = `"use typeshade";
class B { v: f32 = 1.; q(): f32 { return 1.; } }
class C extends B { q(): f32 { return 7.; } }
class D extends C { q(): f32 { return 70.; } }
function g(c: C): f32 { return c.q(); }
function f(b: B): f32 { if (b instanceof C) { return g(b); } return b.q(); }
`;

  it('gives the text of a fresh compile while the editor holds the file', () => {
    const program = `${CLASSES}export function t(): f32 { return f(new D()); }\n`;
    const text = (fileName: string): string | undefined => {
      const { diagnostics, wgsl } = compile(program, { fileName });
      expect(diagnostics.filter((d) => d.category === 'error')).toEqual([]);
      return wgsl;
    };
    const fresh = text(ELSEWHERE);
    const service = createTypeshadeLanguageService();
    service.openDocument(LOST, program);
    try {
      expect(service.getDiagnostics(LOST)).toEqual([]);
      expect(text(LOST)).toBe(fresh);
      expect(text(LOST)).toBe(fresh);
      expect(service.getDiagnostics(LOST)).toEqual([]);
    } finally {
      service.closeDocument(LOST);
    }
  });

  it('says the refusal of a bound class once, compile after compile', () => {
    const bound = `${CLASSES}declare const s: storage<array<C>, "read">;
export function k(b: B): f32 { return f(new D()) + s[0].v + g(s[0]); }
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(k(new B()), 0., 0., 1.); }
`;
    const want = codesOf(ELSEWHERE, bound);
    expect(want.map(([code]) => code)).toEqual(['TS8002']);
    const service = createTypeshadeLanguageService();
    service.openDocument(LOST, bound);
    try {
      expect(codesOf(LOST, bound)).toEqual(want);
      expect(codesOf(LOST, bound)).toEqual(want);
    } finally {
      service.closeDocument(LOST);
    }
  });
});
