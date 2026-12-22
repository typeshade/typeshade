import { describe, it, expect } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { emitGlslModule } from '../backends/glsl.js';
import { emitModule } from '../backends/wgsl.js';
import type { EmitPlugin } from '../emit.js';
import type { ModuleDecl } from '../ir/index.js';
import { inline, obfuscate } from '../../emit-prod.js';
import { inlineLinearAll } from './inline-linear.js';

const ACC = `"use typeshade";
class Acc { s: f32 = 0; n: f32 = 0; }
function add(a: Acc, v: f32): f32 {
  a.s = a.s + v;
  a.n = a.n + 1;
  return a.s * 2;
}
export function t(x: f32, y: f32): f32 {
  const a = new Acc();
  const r = add(a, x);
  const q = add(a, y);
  return a.s * 100 + a.n * 10 + r + q;
}
`;

const NESTED = `"use typeshade";
class In { v: f32 = 0; }
class Out { i: In = new In(); w: f32 = 0; }
function setIn(i: In, x: f32): f32 { i.v = i.v + x; return i.v; }
function f(o: Out, x: f32): f32 { let k = setIn(o.i, x); o.w = k; return k * 2; }
export function t(x: f32, y: f32): f32 {
  const o = new Out();
  const r = f(o, x) + f(o, y);
  return r + o.i.v * 100 + o.w * 1000;
}
`;

const ARRAY = `"use typeshade";
function fill(arr: array<f32, 4>, v: f32): f32 {
  arr[0] = v;
  arr[1] = v * 2;
  return arr[0] + arr[1];
}
export function t(x: f32, y: f32): f32 {
  const arr: array<f32, 4> = [0, 0, 0, 0];
  const r = fill(arr, x);
  return r + arr[0] * 10 + arr[1] * 100 + y;
}
`;

const LOOP = `"use typeshade";
class Cov { c0: f32 = 0; c1: f32 = 0; }
function acc(c: Cov, i: f32): f32 {
  let w = i * 0.5;
  c.c0 = c.c0 + w;
  c.c1 = max(c.c1, w);
  return w;
}
export function t(x: f32, y: f32): f32 {
  const c = new Cov();
  let w = 0.0;
  for (let i = 0; i < 3; i++) {
    w = w + acc(c, f32(i) + x);
  }
  return c.c0 * 100 + c.c1 * 10 + w + y;
}
`;

const ARGS: readonly (readonly [number, number])[] = [
  [1, 2],
  [3, -1],
];

const valuesOf = (m: ModuleDecl): unknown[] => {
  const cpu = compileModule(m, { precision: 'f32' });
  return ARGS.map((a) => cpu.fns['t']!(...a));
};

const around = (plugins: readonly EmitPlugin[]): { plugins: EmitPlugin[]; seen: ModuleDecl[] } => {
  const seen: ModuleDecl[] = [];
  const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (seen.push(m), m) };
  return { plugins: [capture, ...plugins.slice(0, 1), capture, ...plugins.slice(1)], seen };
};

describe('inline() keeps a helper that writes its object parameter (issue 2358, item 1)', () => {
  for (const [label, source] of [
    ['a class instance written field by field', ACC],
    ['a class field passed on to a second writer', NESTED],
    ['a fixed-size array written by index', ARRAY],
    ['a class instance written inside a caller loop', LOOP],
  ] as const) {
    it(`computes what the program computes without inline(): ${label}`, () => {
      const { result } = bothTake(source);
      expect(valuesOf(inlineLinearAll(result.module))).toEqual(valuesOf(result.module));
      for (const emit of [
        (p: EmitPlugin[]) =>
          emitGlslModule(result.module, 'fragment', { parens: 'minimal', plugins: p }),
        (p: EmitPlugin[]) => emitModule(result.module, { parens: 'minimal', plugins: p }),
      ]) {
        const { plugins, seen } = around([inline(), ...obfuscate()]);
        emit(plugins);
        const [before, after] = seen;
        expect(valuesOf(after!)).toEqual(valuesOf(before!));
      }
    });
  }

  it('leaves the writer a function with its inout parameter in the GLSL', () => {
    const { result } = bothTake(ACC);
    const glsl = emitGlslModule(result.module, 'fragment', { plugins: [inline()] });
    expect(glsl).toMatch(/float add\(inout Acc a, float v\)/);
    expect(glsl).not.toMatch(/_inl\d+_a0/);
  });
});

describe('inline() gives two helper locals that differ by a leading underscore two names', () => {
  const SOURCE = `"use typeshade";
function h(v: f32): f32 {
  let _a = v * 2;
  let a = v * 3;
  _a = _a + 1;
  return _a + a * 10;
}
export function t(x: f32, y: f32): f32 {
  return h(x) + h(y);
}
`;

  it('computes what the program computes without inline(), on GLSL and WGSL', () => {
    const { result } = bothTake(SOURCE);
    expect(valuesOf(inlineLinearAll(result.module))).toEqual(valuesOf(result.module));
    const glsl = emitGlslModule(result.module, 'fragment', { plugins: [inline()] });
    expect(glsl).toMatch(/_inl0_a\b/);
    expect(glsl).toMatch(/_inl0_a_1\b/);
    expect(glsl).not.toContain('__');
    expect(emitModule(result.module, { plugins: [inline(), ...obfuscate()] })).not.toContain(
      'fn h',
    );
  });
});
