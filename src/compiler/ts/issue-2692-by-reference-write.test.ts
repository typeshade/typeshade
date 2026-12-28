// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { emitModule } from '../../core/backends/wgsl.js';
import type { ModuleDecl, Stmt } from '../../core/ir/index.js';
import { eachStmtExpr } from '../../core/ir/visit.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { withSharedApi } from './program/session.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const typeScriptValue = (source: string, x: number): number => {
  const js = withSharedApi((api) =>
    api.transpileModule(source.replaceAll('export ', ''), {
      compilerOptions: { target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const helpers =
    'const f32 = Math.fround, vec2 = (x, y) => ({ x, y }), i32 = (v) => Math.trunc(v) | 0;\n';
  return new Function(`${helpers}${js}\nreturn t(${String(x)});`)() as number;
};

const valuesAt = (m: ModuleDecl, x: number): number[] =>
  LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(m, level), { precision: 'f32' });
    return (cpu.fns['t'] as (x: number) => number)(x);
  });

const loopsIn = (m: ModuleDecl): number => {
  let n = 0;
  const walk = (s: Stmt): void => {
    if (s.s === 'for') n++;
    eachStmtExpr(s, () => {}, walk);
  };
  for (const f of m.funcs) for (const s of f.body) walk(s);
  return n;
};

const program = (body: string, before = ''): string =>
  `"use typeshade";\n${before}export function t(x: f32): f32 {\n  ${body}\n}\n`;

const COUNTER_WRITTEN: readonly (readonly [string, string, number])[] = [
  [
    'the program of the issue: a closure steps the counter',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): void => { j += 1; }; h(); s += 1.; }\n  return s + x;',
    ),
    2,
  ],
  [
    'a closure that calls the closure that steps the counter',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const g = (): void => { j += 1; }; const h = (): void => { g(); }; h(); s += 1.; }\n  return s + x;',
    ),
    2,
  ],
  [
    'a closure that steps the counter and returns a value',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): f32 => { j += 1; return 1.; }; s += h(); }\n  return s + x;',
    ),
    2,
  ],
  [
    'a closure that steps the counter in one branch',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): void => { j += 1; }; if (s < 1.) { h(); } s += 1.; }\n  return s + x;',
    ),
    3,
  ],
];

describe('issue 2692: a loop whose counter a call writes keeps its trips (Rule 7.9)', () => {
  for (const [label, source, want] of COUNTER_WRITTEN) {
    it(`gives the TypeScript value at each level: ${label}`, () => {
      const { result } = bothTake(source);
      expect(typeScriptValue(source, 0)).toBe(want);
      expect(valuesAt(result.module, 0)).toEqual([want, want, want]);
      expect(loopsIn(optimizeAt(result.module, 'O2'))).toBe(1);
    });
  }

  it('passes the address of the counter, and never of a literal', () => {
    const entries =
      '@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> { return vec4(f32(i), 0., 0., 1.); }\n' +
      '@fragment export function fs(p: builtin<"position">): vec4 { return vec4(t(p.x)); }\n';
    const { result } = bothTake(COUNTER_WRITTEN[0]![1] + entries);
    const wgsl = emitModule(result.module);
    expect(wgsl).toMatch(/t_h\(&j\)/);
    expect(wgsl).not.toMatch(/&\d/);
    expect(emitGlslStages(result.module).fragment).toMatch(/t_h\(j\)/);
  });

  it('still unrolls a loop of the same shape that nothing writes the counter of', () => {
    const source = program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): void => { s += f32(j); }; h(); s += 1.; }\n  return s + x;',
    );
    const { result } = bothTake(source);
    expect(typeScriptValue(source, 0)).toBe(10);
    expect(valuesAt(result.module, 0)).toEqual([10, 10, 10]);
    expect(loopsIn(optimizeAt(result.module, 'O2'))).toBe(0);
  });
});

describe('a field of a built vector is read as it was before a call wrote its source (Rule 7.9)', () => {
  const CASES: readonly (readonly [string, string])[] = [
    [
      'a closure writes the local',
      program(
        'let a = x + 1.;\n  const h = (): void => { a += 10.; };\n  const c = vec2(a, 0.);\n  h();\n  return c.x + a;',
      ),
    ],
    [
      'a function writes the module variable through a further call',
      program(
        'const c = vec2(g, 0.);\n  bump();\n  return c.x + x;',
        'let g: f32 = 1.;\nfunction add(): void { g += 10.; }\nfunction bump(): void { add(); }\n',
      ),
    ],
  ];
  for (const [label, source] of CASES)
    it(label, () => {
      const want = typeScriptValue(source, 0);
      expect(valuesAt(bothTake(source).result.module, 0)).toEqual([want, want, want]);
    });
});

describe('a producer is skipped by a condition read where the condition stands (Rule 7.9)', () => {
  const NOISE =
    'function noise(x: f32): f32 { let s = x; for (let i = 0; i < 40; i++) { s = f32(s * 0.5) + 1.; } return s; }\n';
  const CASES: readonly (readonly [string, string])[] = [
    [
      'a closure writes the name that the condition reads',
      program(
        'let k = x;\n  const h = (): void => { k += 1.; };\n  const a = noise(x);\n  h();\n  if (k > 0.5) { return a; }\n  return 2.;',
        NOISE,
      ),
    ],
    [
      'a function writes the module variable that the condition reads',
      program(
        'g = x;\n  const a = noise(x);\n  bump();\n  if (g > 0.5) { return a; }\n  return 2.;',
        `${NOISE}let g: f32 = 0.;\nfunction bump(): void { g += 1.; }\n`,
      ),
    ],
    [
      'the condition is in the closure that writes the captured name',
      program(
        'let k = x;\n  const h = (): f32 => { const a = noise(x); k += 1.; if (k > 0.5) { return a; } return 2.; };\n  return h();',
        NOISE,
      ),
    ],
  ];
  for (const [label, source] of CASES)
    it(label, () => {
      const want = typeScriptValue(source, 0);
      const values = valuesAt(bothTake(source).result.module, 0);
      expect(values.map(Math.fround)).toEqual([want, want, want].map(Math.fround));
    });
});

describe('a variable that a call takes by reference stays a var where the call also gives its value', () => {
  const ENTRY = `@fragment export function fs(p: builtin<"position">): vec4 { return vec4(t(p.x)); }\n`;
  it.each([
    ['s = h()', 'let s = x; const h = (): f32 => { s += 1.; return s * 2.; };', 's = h();'],
    ['s += h()', 'let s = x; const h = (): f32 => { s += 1.; return s * 2.; };', 's += h();'],
  ])('%s', (_label, before, step) => {
    const source = program(`${before}\n  for (let j = 0; j < 3; j++) { ${step} }\n  return s;`);
    const { result } = bothTake(source + ENTRY);
    const want = typeScriptValue(source, 0);
    expect(valuesAt(result.module, 0)).toEqual([want, want, want]);
    const wgsl = emitModule(result.module);
    const taken = [...wgsl.matchAll(/&(\w+)/g)].map((m) => m[1]!);
    expect(taken.length).toBeGreaterThan(0);
    for (const name of taken) expect(wgsl).not.toMatch(new RegExp(`let ${name}\\b`));
  });
});

describe('a call writes a module variable whose name a reference of the callee has', () => {
  it.each([
    [
      'a parameter',
      program(
        'const c = vec2(g, x);\n  const o = new P(1.);\n  f(o);\n  return c.x;',
        'let g: f32 = 1.;\nfunction bump(): void { g += 10.; }\n' +
          'class P { a: f32; constructor(a: f32) { this.a = a; } }\n' +
          'function f(g: P): void { g.a += 1.; bump(); }\n',
      ),
    ],
    [
      'a parameter two calls away',
      program(
        'const c = vec2(g, x);\n  const o = new P(1.);\n  e(o);\n  return c.x;',
        'let g: f32 = 1.;\nfunction bump(): void { g += 10.; }\n' +
          'class P { a: f32; constructor(a: f32) { this.a = a; } }\n' +
          'function f(g: P): void { g.a += 1.; bump(); }\nfunction e(p: P): void { f(p); }\n',
      ),
    ],
  ])('%s', (_label, source) => {
    const want = typeScriptValue(source, 0);
    expect(want).toBe(1);
    expect(valuesAt(bothTake(source).result.module, 0)).toEqual([want, want, want]);
  });
});

describe('a copy of a storage element is kept ahead of a call that writes the element', () => {
  const source = (param: string): string => `"use typeshade";
type S = { a: f32, b: vec3, c: array<f32, 8> };
declare const g: storage<array<S, 4>, "read_write">;
declare const out: storage<array<f32>, "read_write">;
class P { a: f32; constructor(a: f32) { this.a = a; } }
function bump(): void { g[1].a += 10.; g[1].c[2] = 7.; }
function f(${param}: P): void { ${param}.a += 1.; bump(); }
@compute([1, 1, 1]) export function k(): void {
  const o = new P(1.);
  const c = structuredClone(g[1]);
  f(o);
  out[0] = c.a; out[1] = o.a;
}
`;
  const tail = (wgsl: string): string => wgsl.slice(wgsl.indexOf('fn k('), wgsl.indexOf('f(&o)'));

  it('also where the reference of the callee has the name of the binding', () => {
    const shadowing = emitModule(bothTake(source('g')).result.module);
    const other = emitModule(bothTake(source('p')).result.module);
    expect(tail(shadowing)).toContain('g[1]');
    expect(tail(shadowing)).toBe(tail(other));
  });
});

describe('issue 2700: a function whose written parameter has the name of a module variable has an effect', () => {
  const BEFORE = `class P { a: f32 = 1; b: f32 = 2; }
let A: f32 = 0;
function w(): f32 { A = A + 1; return A; }
function g(A: P): f32 {
  A.a += 1;
  let k = 0.0;
  for (let i = 0; i < 40; i++) { k += w(); if (k > 9000) { return k; } }
  return k;
}
function k(v: f32): f32 { const q = new P(); q.a = v; const r = g(q); return r + q.a; }
`;
  const ENTRY = `@fragment export function fs(p: builtin<"position">): vec4 { return vec4(t(p.x)); }\n`;

  it('keeps both calls, each with its writes', () => {
    const source = program('A = -1.5;\n  return k(x) + k(x) * 10;', BEFORE);
    const { result } = bothTake(source + ENTRY);
    const want = typeScriptValue(source, 3);
    expect(want).toBe(24404);
    expect(valuesAt(result.module, 3)).toEqual([want, want, want]);
    const wgsl = emitModule(result.module);
    expect(wgsl.slice(wgsl.indexOf('fn t(')).split('k(x)')).toHaveLength(3);
  });

  it('reads the variable again after the call', () => {
    const source = program(
      'A = -1.5;\n  const z = A * 3;\n  const u = k(x);\n  return z + u + A * 3;',
      BEFORE,
    );
    const { result } = bothTake(source + ENTRY);
    const want = typeScriptValue(source, 3);
    expect(valuesAt(result.module, 3)).toEqual([want, want, want]);
    const wgsl = emitModule(result.module);
    const body = wgsl.slice(wgsl.indexOf('fn t('));
    expect(body.slice(body.indexOf('k(x)'))).toContain('A * 3.0');
  });
});
