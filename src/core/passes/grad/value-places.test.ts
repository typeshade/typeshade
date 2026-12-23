import { describe, expect, it } from 'bun:test';
import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { f32T } from '../../ir/types.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';
import { emitModule } from '../../backends/wgsl.js';
import { grad, type GradOptions } from '../grad.js';

const MODES = ['forward', 'reverse'] as const;
type Mode = (typeof MODES)[number];

const LIBRARY = `interface R { a: f32; b: f32 }
let g: f32 = 1.;
class Count {
  n: f32 = 1.;
  static all: f32 = 1.;
  static turn(v: f32): f32 { Count.all = Count.all + 1.; return Count.all * v; }
  next(v: f32): f32 { this.n = this.n + 1.; return this.n * v; }
}
function mk(v: f32): R { return { a: v * v, b: 1. }; }
function rd(q: R): f32 { return q.a * q.b; }
function mb(v: f32): f32 | undefined { if (v > 1000.) { return undefined; } return v * v; }
function pair(v: f32): array<f32, 2> { return [v * v, 1.]; }
function both(q: array<f32, 2>): f32 { return q[0] * q[1]; }
function keep(v: f32): bool { g = v; return v > 0.; }
function put(q: R, v: f32): bool { q.a = v; return true; }
function tick(): f32 { g = g + 1.; return g; }
function ticked(v: f32): f32 { const t = tick(); return t * v; }
function counted(v: f32): f32 { g = g + 1.; return g * v; }
function draw(q: R): f32 { q.a = q.a + 1.; return q.a; }
function drawn(q: R, v: f32): f32 { const t = draw(q); return t * v * q.a; }
`;

const moduleOf = (body: string, library = LIBRARY): ModuleDecl =>
  bothTake(`"use typeshade";\n${library}export function f(x: f32): f32 { ${body} }`).result.module;

function derivativeAt(m: ModuleDecl, mode: Mode, x: number, make = compileModule): number {
  const { module, name } = grad(m, 'f', 'x', { mode });
  const run = make(module).fns[name] as (...args: number[]) => unknown;
  return (mode === 'forward' ? run(x) : (run(x, 1) as { x: number }).x) as number;
}

function difference(m: ModuleDecl, x: number): number {
  const at = (v: number): number => (compileModule(m).fns['f'] as (v: number) => number)(v);
  return (at(x + 1e-5) - at(x - 1e-5)) / 2e-5;
}

function refusal(m: ModuleDecl, options: GradOptions): string {
  try {
    grad(m, 'f', 'x', options);
  } catch (e) {
    return (e as Error).message.split('\n')[0]!;
  }
  return 'taken';
}

const refused = (sentence: string, instead: string): string =>
  'typeshade [SD0118]: grad cannot differentiate this function — ' +
  `${sentence}; grad carries a derivative through f32, float-vector and float-matrix values ` +
  `only, so ${instead}`;

const fromHolder = (fn: string, holder: string): string =>
  refused(
    `"${fn}" reads a value that depends on the parameter from ${holder}`,
    'pass that value to a function and return it from one by itself',
  );

const fromShared = (fn: string, variable: string): string =>
  refused(
    `"${fn}" reads a value that depends on the parameter from ${variable}`,
    'pass that value as an argument and return it',
  );

const byReference = (callee: string, place: string): string =>
  refused(
    `"f" calls "${callee}", which writes "${place}" by reference, and that value depends on the parameter`,
    `return the new value from "${callee}" and assign it`,
  );

describe('grad: a value that passes through a struct, an array or a written place', () => {
  it.each<[string, Mode, string, string]>([
    ['a struct that a helper returns', 'forward', 'return mk(x).a;', fromHolder('f', 'a R')],
    ['an optional value', 'forward', 'return mb(x) ?? 2.;', fromHolder('f', 'an optional value')],
    [
      'a struct that a helper takes',
      'reverse',
      'return rd({ a: x, b: x });',
      fromHolder('rd', 'a R'),
    ],
    [
      'an array that a helper returns',
      'forward',
      'return pair(x)[0];',
      fromHolder('f', 'an array<f32,2>'),
    ],
    [
      'an array that a helper takes',
      'reverse',
      'return both([x, x]);',
      fromHolder('both', 'an array<f32,2>'),
    ],
    [
      'a local that an object method reads',
      'forward',
      'let l = x; const o = { m(y: f32): f32 { return y * l; } }; l = l * 2.; return o.m(x);',
      fromShared('f', 'a variable that a function value shares'),
    ],
    [
      'a local that a closure writes',
      'reverse',
      'let l: f32 = 0.5; const up = (y: f32): f32 => { l = l + y; return l; }; const p = up(x * x); return p + l;',
      byReference('f_up', 'l'),
    ],
    [
      'a local that a closure sets to a constant',
      'forward',
      'let v = x; const reset = (): bool => { v = 1.; return true; }; const ok = reset(); return ok ? v : 0.;',
      byReference('f_reset', 'v'),
    ],
    [
      'a local that a closure sets to a constant',
      'reverse',
      'let v = x; const reset = (): bool => { v = 1.; return true; }; const ok = reset(); return ok ? v : 0.;',
      byReference('f_reset', 'v'),
    ],
    [
      'a module variable that a helper keeps',
      'forward',
      'const ok = keep(x * 2.); return ok ? g : 0.;',
      fromShared('f', '"g", which is not a variable of its own'),
    ],
    [
      'a module variable that a helper keeps',
      'reverse',
      'const ok = keep(x * 2.); return ok ? g : 0.;',
      fromShared('f', '"g", which is not a variable of its own'),
    ],
    [
      'an object that a helper writes',
      'reverse',
      'const s: R = { a: 1., b: 0. }; const ok = put(s, x); return ok ? s.a : 0.;',
      fromHolder('f', 'a R'),
    ],
  ])('%s is refused by name in %s mode', (_, mode, body, sentence) => {
    const m = moduleOf(body);
    expect(difference(m, 1.3)).toBeDefined();
    expect(refusal(m, { mode })).toBe(sentence);
    for (const other of MODES) expect(refusal(m, { mode: other })).toContain('[SD0118]');
  });

  it.each<[string, string]>([
    ['a field that does not depend on it', 'const r = mk(x); return r.b * x * x;'],
    ['a kept value that nothing reads', 'const ok = keep(x); return ok ? x * x : 0.;'],
    ['a module variable that is set again', 'const ok = keep(x); g = 3.; return ok ? x * g : 0.;'],
    ['an object that holds constants', 'return rd({ a: 2., b: 3. }) * x;'],
  ])('%s is taken in forward mode', (_, body) => {
    const m = moduleOf(body);
    expect(derivativeAt(m, 'forward', 1.3)).toBeCloseTo(difference(m, 1.3), 4);
  });
});

describe('grad: a helper that changes a place runs once for the value and once for the derivative', () => {
  const SEED = 'const s: R = { a: 1., b: 2. };';
  const TAKEN: readonly [string, string, readonly Mode[]][] = [
    ['a module variable', 'const a = ticked(x); return a * ticked(x);', MODES],
    ['an object', `${SEED} const a = drawn(s, x); return a * drawn(s, x * x);`, MODES],
    [
      'an assignment',
      `${SEED} let y = x; y = drawn(s, y); y = drawn(s, y); return y;`,
      ['forward'],
    ],
    ['a read before the write', 'const a = x * g; const b = tick(); return a * b;', MODES],
    [
      'an argument that reads the variable',
      'const a = ticked(x * g); return a + ticked(x * g);',
      MODES,
    ],
    [
      'a read before a closure writes',
      'let n: f32 = 1.; const up = (): f32 => { n = n + 1.; return n; }; const a = n * x; const t = up(); return a * t;',
      ['reverse'],
    ],
    [
      'a loop',
      `${SEED} let y = x; for (let i = 0; i < 3; i++) { y = drawn(s, y) * 0.5 + tick(); } return y * g * s.a;`,
      MODES,
    ],
    [
      'a loop with a break and more turns than slots',
      'let y = x; for (let i = 0; i < 40; i++) { const t = tick(); y = 0.9 * y * x + 0.01 * t; if (y > 1000.) { break; } } return y * g;',
      MODES,
    ],
    [
      'a branch',
      `${SEED} let y = x; if (x > 1.) { const t = drawn(s, x); y = t; } else { y = ticked(x); } return y * ticked(y) * s.a;`,
      MODES,
    ],
    [
      'a class',
      'const c = new Count(); const a = c.next(x); return a * c.next(x) * c.n;',
      ['forward'],
    ],
    ['a static field', 'const a = Count.turn(x); return a * Count.turn(x);', ['forward']],
    ['a direct write', 'const a = counted(x); return a * counted(x) * g;', ['forward']],
  ];

  it.each(TAKEN.flatMap(([form, body, modes]) => modes.map((mode) => [form, mode, body] as const)))(
    '%s in %s mode',
    (_, mode, body) => {
      const m = moduleOf(body);
      for (const x of [1.3, 0.7]) {
        const want = difference(m, x);
        for (const make of [compileModule, compileModuleJs])
          expect(Math.abs(derivativeAt(m, mode, x, make) - want)).toBeLessThan(
            1e-3 * Math.max(1, Math.abs(want)),
          );
      }
      const made = grad(m, 'f', 'x', { mode });
      expect(emitModule(made.module)).toContain(`fn ${made.name}(`);
    },
  );

  it('a parameter that the function hands to a helper that writes it', () => {
    const { module } = bothTake(
      `"use typeshade";\n${LIBRARY}export function f(q: R, x: f32): f32 { const t = drawn(q, x); return t; }`,
    ).result;
    const { module: made, name } = grad(module, 'f', 'x', { mode: 'reverse' });
    const q = { a: 1, b: 2 };
    const run = compileModule(made).fns[name] as (
      q: object,
      x: number,
      dy: number,
    ) => { x: number };
    expect(run(q, 1.3, 1).x).toBeCloseTo(4);
    expect(emitModule(made)).toContain('drawn(&q_2');
  });

  it.each(MODES)(
    'a module variable has the value of one run after the derivative in %s mode',
    (mode) => {
      const { module, name } = grad(moduleOf('const a = ticked(x); return a * g;'), 'f', 'x', {
        mode,
      });
      const derivative = module.funcs.find((fn) => fn.name === name)!;
      const call = {
        op: 'call',
        type: derivative.ret,
        fn: name,
        args: derivative.params.map(({ type }) => ({ op: 'lit', type, value: 1 }) as const),
      } as const;
      const after: FuncDecl = {
        name: 'after',
        params: [],
        ret: f32T,
        body: [
          { s: 'let', name: 'd', expr: call },
          { s: 'return', expr: { op: 'varref', type: f32T, name: 'g' } },
        ],
      };
      const { fns } = compileModule({ ...module, funcs: [...module.funcs, after] });
      expect((fns['after'] as () => number)()).toBe(2);
    },
  );
});

describe('grad: a helper that writes memory the derivative cannot put back', () => {
  const BUFFER = `declare const buf: storage<array<f32>, "read_write">;
function up(v: f32): f32 { buf[0] = buf[0] + 1.; return v * 2.; }
function next(): f32 { buf[0] = buf[0] + 1.; return buf[0]; }
`;
  const TWICE =
    '"f" calls "up", which writes "buf", in a value that depends on the parameter; the derivative would make that write twice, so make it outside of that value';

  it.each<[string, Mode, string, string]>([
    ['the call takes the parameter', 'forward', 'const a = up(x); return a * x;', TWICE],
    ['the call takes the parameter', 'reverse', 'const a = up(x); return a * x;', TWICE],
    [
      'the value is read before the write',
      'reverse',
      'const a = buf[0] * x; const b = next(); return a * b;',
      '"f" reads "buf" and then calls "next", which writes it; reverse mode reads the first value again in its backward sweep, so call "next" before that value is read',
    ],
    [
      'the write is in a loop',
      'reverse',
      'let y = x; for (let i = 0; i < 3; i++) { const t = next(); y = y * t; } return y;',
      '"f" calls "next", which writes a module variable or a binding, and the write would repeat when reverse mode runs the loop\'s iterations again in its backward sweep',
    ],
  ])('%s, in %s mode, is refused', (_, mode, body, sentence) => {
    expect(refusal(moduleOf(body, BUFFER), { mode })).toBe(
      `typeshade [SD0118]: grad cannot differentiate this function — ${sentence}`,
    );
  });

  it.each(MODES)('a write before every read is taken in %s mode', (mode) => {
    const m = moduleOf('const b = next(); return b * x * buf[0];', BUFFER);
    const { module, name } = grad(m, 'f', 'x', { mode });
    const cpu = compileModule(module);
    cpu.setBinding('buf', [2]);
    const got = (cpu.fns[name] as (...args: number[]) => unknown)(1.3, 1);
    expect(mode === 'forward' ? got : (got as { x: number }).x).toBe(9);
  });
});
