import { describe, expect, it } from 'bun:test';
import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { f32T } from '../../ir/types.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';
import { emitModule } from '../../backends/wgsl.js';
import { mapExpr, mapStmt } from '../opt/ir-transform.js';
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
function more(): bool { g = g + 1.; return g < 5.; }
function grown(q: R): bool { q.a = q.a + 1.; return q.a < 5.; }
function grow(q: R): void { q.a = q.a * 1.1; }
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

const i32Counter = (body: string): boolean => !body.includes('w = w * 1.5');

const replacedTest = (m: ModuleDecl, test: FuncDecl): ModuleDecl => ({
  ...m,
  funcs: m.funcs.map((f) =>
    f.name === 'f'
      ? {
          ...f,
          body: f.body.map((s) =>
            s.s === 'for'
              ? { ...s, cond: { op: 'call', type: test.ret, fn: test.name, args: [] } }
              : s,
          ),
        }
      : f,
  ),
});

const refused = (sentence: string, instead: string): string =>
  'typeshade [SD0118]: grad cannot differentiate this function — ' +
  `${sentence}; grad carries a derivative through f32, float-vector and float-matrix values ` +
  `only, so ${instead}`;

const fromHolder = (fn: string, holder: string): string =>
  refused(
    `"${fn}" reads a value that depends on the parameter from ${holder}`,
    'pass that number to a function by itself and return it as the whole result of one',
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
    [
      'a struct that a helper returns',
      'forward',
      'return mk(x).a;',
      fromHolder('f', 'an object of type R'),
    ],
    ['an optional value', 'forward', 'return mb(x) ?? 2.;', fromHolder('f', 'an optional value')],
    [
      'a struct that a helper takes',
      'reverse',
      'return rd({ a: x, b: x });',
      fromHolder('rd', 'an object of type R'),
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
      fromShared('f', '"g", a module variable or a binding'),
    ],
    [
      'a module variable that a helper keeps',
      'reverse',
      'const ok = keep(x * 2.); return ok ? g : 0.;',
      fromShared('f', '"g", a module variable or a binding'),
    ],
    [
      'an object that a helper writes',
      'reverse',
      'const s: R = { a: 1., b: 0. }; const ok = put(s, x); return ok ? s.a : 0.;',
      fromHolder('f', 'an object of type R'),
    ],
  ])('%s is refused by name in %s mode', (_, mode, body, sentence) => {
    const m = moduleOf(body);
    expect(Number.isFinite(difference(m, 1.3))).toBe(true);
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
    ['an assignment', `${SEED} let y = x; y = drawn(s, y); y = drawn(s, y); return y;`, MODES],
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
    ['a class', 'const c = new Count(); const a = c.next(x); return a * c.next(x) * c.n;', MODES],
    ['a static field', 'const a = Count.turn(x); return a * Count.turn(x);', MODES],
    ['a compound assignment', 'let y = x; y *= counted(y); return y * g;', MODES],
    ['a write of its own', 'const a = x * g; g = 5.; g += 1.; return a * a * g;', MODES],
    [
      'a call statement in a loop',
      `${SEED} let y = x; for (let i = 0; i < 40; i++) { grow(s); y = 0.9 * y * x + 0.01 * s.a; if (y > 1000.) { break; } } return y;`,
      MODES,
    ],
    [
      'a call statement that writes a module variable in a loop',
      'let y = x; for (let i = 0; i < 40; i++) { tick(); y = 0.9 * y + 0.01 * g * x; } return y * g;',
      MODES,
    ],
    [
      'the value of a switch',
      'let y = x; switch (i32(tick())) { case 2: y = x * x; break; default: y = 1.; } return y * g;',
      MODES,
    ],
    ['a direct write', 'const a = counted(x); return a * counted(x) * g;', MODES],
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

describe('grad reverse: the update of a loop does not run after the loop is left', () => {
  const TURNS = 'let v = x; for (let i = 0.; i < 20.; i += tick())';
  it.each<[string, string]>([
    ['a break', `g = 0.; ${TURNS} { if (i > 5.) { break; } v = v * x + i; } return v * g;`],
    ['a return', `g = 0.; ${TURNS} { if (i > 5.) { return v * g; } v = v * x + i; } return v;`],
    ['a continue', `g = 0.; ${TURNS} { if (i > 5.) { continue; } v = v * x + i; } return v * g;`],
    [
      'a continue and a break',
      `g = 0.; ${TURNS} { if (i > 12.) { break; } if (i > 5.) { continue; } v = v * x + i; } return v * g;`,
    ],
    [
      'a local that the loop leaves',
      'let y = x; let w = 1.; for (let i = 0; i < 9; w = w * 1.5) { i++; if (i > 3) { break; } y = y * x; } return y * w;',
    ],
    [
      'an update that depends on the parameter',
      'let y = x; for (let i = 0; i < 9; y = y * x) { i++; if (i > 3) { break; } y = y + 1.; } return y;',
    ],
    [
      'nested loops that both break',
      'g = 0.; let v = x; for (let j = 0.; j < 9.; j += tick()) { for (let i = 0; i < 4; v = v * x) { i++; if (i > 2) { break; } } if (j > 3.) { break; } } return v * g;',
    ],
    [
      'a loop in a loop that goes on',
      `g = 0.; let v = x; for (let j = 0; j < 3; j++) { for (let i = 0.; i < 20.; i += tick()) { if (i > 5.) { break; } v = v * 0.9 * x + i * 0.1; } if (g > 5.) { break; } } return v * g;`,
    ],
    [
      'a switch in the body',
      'let v = x; for (let i = 0; i < 6; g += 1.) { i++; switch (i) { case 2: v = v * x; break; default: v = v + x; } if (i > 3) { break; } } return v * g;',
    ],
    [
      'more turns than slots',
      'let v = x; for (let i = 0; i < 200; g += 0.01) { i++; if (i > 90) { break; } v = 0.9 * v + 0.1 * x * g; } return v * g;',
    ],
    [
      'a while loop and its counter',
      'let v = x; let i = 0; while (i < 9) { i++; if (i > 4) { break; } v = v * x; g += 1.; } return v * g * f32(i);',
    ],
  ])('with %s', (_, body) => {
    const m = moduleOf(body);
    const want = difference(m, 1.3);
    for (const make of [compileModule, compileModuleJs])
      expect(Math.abs(derivativeAt(m, 'reverse', 1.3, make) / want - 1)).toBeLessThan(1e-4);
  });
});

describe('grad reverse: an update that has no derivative where the loop is left', () => {
  it.each<[string, string, number]>([
    [
      'by a break',
      'let y = x; for (let t = x; t < 9.; t = sqrt(t)) { t = t - 1.; if (t < 0.) { break; } y = y * (t + 1.); } return y;',
      2.6,
    ],
    [
      'by a return',
      'let y = x; for (let t = x; t < 9.; t = sqrt(t)) { t = t - 1.; if (t < 0.) { return y; } y = y * (t + 1.); } return y;',
      2.6,
    ],
    [
      'by a break before any write',
      'let y = x; for (let t = x * 3.; t < 100.; t = sqrt(t - 1.)) { if (t <= 1.) { break; } y = y * t; } return y;',
      17.7487,
    ],
    [
      'by a test that writes',
      'let y = x; for (let t = x * 3.; tick() < 4.; t = sqrt(t - 1.)) { y = y * t; } return y * g;',
      70.9949,
    ],
  ])('%s', (_, body, want) => {
    const m = moduleOf(body);
    for (const make of [compileModule, compileModuleJs])
      expect(derivativeAt(m, 'reverse', 1.3, make)).toBeCloseTo(want, 3);
  });
});

describe('grad: a helper that writes memory the derivative cannot put back', () => {
  const BUFFER = `declare const buf: storage<array<f32>, "read_write">;
function up(v: f32): f32 { buf[0] = buf[0] + 1.; return v * 2.; }
function next(): f32 { buf[0] = buf[0] + 1.; return buf[0]; }
function below(): bool { buf[0] = buf[0] + 1.; return buf[0] < 6.; }
function peek(): f32 { return buf[0]; }
declare const c: storage<array<atomic<u32>>, "read_write">;
interface Q { a: f32; b: f32 }
declare const qs: storage<array<Q>, "read_write">;
function set(q: Q): void { q.a = q.a + 1.; }
`;
  const READ_BACK =
    '"f" reads "buf" and then calls "next", which writes it; reverse mode reads the first value again in its backward sweep, so read "buf" into a variable of its own first, and before a loop that uses it';
  const repeated = (callee: string, name: string): string =>
    `"f" calls "${callee}", which writes "${name}", and the write would repeat when reverse mode runs the loop's iterations again in its backward sweep`;
  const TWICE =
    '"f" calls "up", which writes "buf", in a value that depends on the parameter; the derivative would make that write twice, so make that write in a call that the parameter does not reach';

  it.each<[string, Mode, string, string]>([
    ['the call takes the parameter', 'forward', 'const a = up(x); return a * x;', TWICE],
    ['the call takes the parameter', 'reverse', 'const a = up(x); return a * x;', TWICE],
    [
      'the value is read before the write',
      'reverse',
      'const a = buf[0] * x; const b = next(); return a * b;',
      READ_BACK,
    ],
    [
      'a helper reads the value before the write',
      'reverse',
      'const a = peek() * x; const b = next(); return a * b;',
      READ_BACK,
    ],
    [
      'a loop reads the value before the write',
      'reverse',
      'let y = x; for (let i = 0; i < 3; i++) { const v = buf[0]; y = y * v; } const b = next(); return y * b;',
      READ_BACK,
    ],
    [
      'a loop tests the value before the write',
      'reverse',
      'let y = x; for (let i = 0; i < 3; i++) { if (buf[0] < 2.5) { y = y * 3.; } } const b = next(); return y * b;',
      READ_BACK,
    ],
    [
      'a loop writes an element by reference',
      'reverse',
      'let y = x; for (let i = 0; i < 3; i++) { set(qs[0]); const v = qs[0].a; y = y * v; } return y;',
      repeated('set', 'qs'),
    ],
    [
      'a loop adds to an atomic',
      'reverse',
      'let y = x; for (let i = 0; i < 3; i++) { const t = atomicAdd(c[0], 1); y = y * f32(t); } return y;',
      repeated('atomicAdd', 'c'),
    ],
    [
      'the function writes the buffer itself',
      'reverse',
      'buf[0] = 5.; return x * x;',
      '"f" writes "buf", a module variable or a binding that reverse mode cannot put back; make the write in a function that you call as a statement outside a loop',
    ],
    [
      'the function writes the buffer itself in a loop',
      'reverse',
      'let y = x; for (let i = 0; i < 3; i++) { buf[0] = 5.; y = y * x; } return y;',
      '"f" writes "buf", a module variable or a binding that reverse mode cannot put back; make the write in a function that you call as a statement outside a loop',
    ],
    [
      'the function writes a value that depends on the parameter',
      'reverse',
      'buf[0] = x * x; return x * x;',
      '"f" writes a value that depends on the parameter to "buf", a module variable or a binding; grad carries a derivative through the variables of a function only',
    ],
    [
      'the write is in a loop',
      'reverse',
      'let y = x; for (let i = 0; i < 3; i++) { const t = next(); y = y * t; } return y;',
      repeated('next', 'buf'),
    ],
    [
      'the test of a while writes',
      'reverse',
      'let y = x; while (next() < 6.) { y = y * x; } return y;',
      repeated('next', 'buf'),
    ],
    [
      'the test of a while is the call that writes',
      'reverse',
      'let y = x; while (below()) { y = y * x; } return y;',
      repeated('below', 'buf'),
    ],
  ])('%s, in %s mode, is refused', (_, mode, body, sentence) => {
    expect(refusal(moduleOf(body, BUFFER), { mode })).toBe(
      `typeshade [SD0118]: grad cannot differentiate this function — ${sentence}`,
    );
  });

  it.each(
    MODES.flatMap((mode) => [2, 9].map((start) => [mode, start, start === 2 ? 3.9 : 1] as const)),
  )('an if whose test writes is taken in %s mode from %f', (mode, start, want) => {
    const m = moduleOf('let y = x; if (below()) { y = y * x * 1.5; } return y;', BUFFER);
    const { module, name } = grad(m, 'f', 'x', { mode });
    const cpu = compileModule(module);
    const held = [start];
    cpu.setBinding('buf', held);
    const got = (cpu.fns[name] as (...args: number[]) => unknown)(1.3, 1);
    expect(mode === 'forward' ? got : (got as { x: number }).x).toBeCloseTo(want, 6);
    expect(held).toEqual([start + 1]);
  });

  it.each(MODES)('a read of an atomic is no write in %s mode', (mode) => {
    const m = moduleOf('return x * f32(atomicLoad(c[0])) * x;', BUFFER);
    const { module, name } = grad(m, 'f', 'x', { mode });
    const cpu = compileModule(module);
    cpu.setBinding('c', [2]);
    const got = (cpu.fns[name] as (...args: number[]) => unknown)(1.5, 1);
    expect(mode === 'forward' ? got : (got as { x: number }).x).toBe(6);
  });

  it.each(MODES)('a barrier in a helper is no write in %s mode', (mode) => {
    const m = moduleOf(
      'return sync(x) * x;',
      'function sync(v: f32): f32 { workgroupBarrier(); return v * v; }\n',
    );
    expect(refusal(m, { mode })).toBe('taken');
  });

  it.each(MODES)('a storage texture that holds the value is refused in %s mode', (mode) => {
    const m = moduleOf(
      'textureStore(t, vec2u(0, 0), vec4(x * x)); return textureLoad(t, vec2u(0, 0)).x;',
      'declare const t: texture_storage_2d<"r32float", "read_write">;\n',
    );
    expect(refusal(m, { mode })).toBe(
      refused(
        '"f" passes a storage texture with a value that depends on the parameter to textureLoad()',
        'use that value itself in place of the one that is read back',
      ),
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

describe('grad: the names that the derivative makes', () => {
  it.each(MODES)('hide no module variable in %s mode', (mode) => {
    const names = [
      'result',
      'dy',
      'a',
      'd_x',
      'd_b',
      'd_v',
      'last_g',
      'tape_g',
      'kept_g',
      'd_kept_g',
    ];
    const m = moduleOf(
      `const b = h(x); const t = tick(); return b * x * t * ${names.join(' * ')};`,
      `let g: f32 = 1.;
${names.map((name, i) => `let ${name}: f32 = ${i + 2}.;`).join('\n')}
function tick(): f32 { g = g + 1.; return g; }
function h(v: f32): f32 { const t = tick(); return v * v * d_v * t; }
`,
    );
    const want = difference(m, 1.3);
    expect(Math.abs(derivativeAt(m, mode, 1.3) / want - 1)).toBeLessThan(1e-5);
  });
});

describe('grad: the derivative of a derivative', () => {
  it.each(MODES)('puts a place back in %s mode over forward mode', (mode) => {
    const m = moduleOf('const a = counted(x * x); return a * ticked(x) * g;');
    const first = grad(m, 'f', 'x', { name: 'first' });
    const at = (x: number): number =>
      (compileModule(first.module).fns['first'] as (x: number) => number)(x);
    const second = grad(first.module, 'first', 'x', { mode });
    const run = compileModule(second.module).fns[second.name] as (...args: number[]) => unknown;
    const got = mode === 'forward' ? run(1.3) : (run(1.3, 1) as { x: number }).x;
    expect(got).toBeCloseTo((at(1.3 + 1e-5) - at(1.3 - 1e-5)) / 2e-5, 3);
  });
});

describe('grad: a call that writes, where only a module of the builder has it', () => {
  const inlined = (body: string): ModuleDecl => {
    const m = moduleOf(body);
    const f = m.funcs.find(({ name }) => name === 'f')!;
    const calls = new Map(
      f.body.flatMap((s) =>
        s.s === 'let' && s.expr.op === 'call' ? [[s.name, s.expr] as const] : [],
      ),
    );
    const replace = (e: Expr): Expr => (e.op === 'varref' ? (calls.get(e.name) ?? e) : e);
    const rest = f.body.filter((s) => !(s.s === 'let' && calls.has(s.name)));
    const next = { ...f, body: rest.map((s) => mapStmt(s, (e) => mapExpr(e, replace))) };
    return { ...m, funcs: m.funcs.map((g) => (g === f ? next : g)) };
  };

  it.each(MODES)('is refused inside an expression in %s mode', (mode) => {
    for (const body of [
      'const t = tick(); return t + x * g;',
      'const t = tick(); const y = t * x; return y;',
    ])
      expect(refusal(inlined(body), { mode })).toBe(
        'typeshade [SD0118]: grad cannot differentiate this function — "f" calls "tick", which writes a variable, inside an expression that depends on the parameter; store the result of the call in a variable first',
      );
  });
});

describe('grad reverse: calls that write, beside a test and an adjoint of the author', () => {
  it.each<[string, string]>([
    ['an if', 'let y = x; if (more()) { y = y * x * g; } else { y = 1.; } return y * g;'],
    [
      'an else if',
      'let y = x; if (x > 5.) { y = 1.; } else if (more()) { y = y * x * g; } else if (more()) { y = 2.; } return y * g;',
    ],
    [
      'an else if that does not run',
      'let y = x; if (x > 1.) { y = y * x; } else if (more()) { y = 1.; } return y * (g + 2.);',
    ],
    ['an if that returns', 'if (more()) { return x * x * g; } return x;'],
    [
      'an if in a loop',
      'let y = x; for (let i = 0; i < 6; i++) { if (more()) { y = y * x; } } return y * g;',
    ],
    [
      'an if of an object',
      'const s: R = { a: 1., b: 0. }; let y = x; if (grown(s)) { y = y * x; } return y * s.a;',
    ],
    ['a while', 'let y = x; while (tick() < 5.) { y = y * x; } return y * g;'],
    ['a while that is one call', 'let y = x; while (more()) { y = y * x; } return y * g;'],
    [
      'a while in an object',
      'const s: R = { a: 1., b: 0. }; let y = x; while (grown(s)) { y = y * x; } return y * s.a;',
    ],
    [
      'a while that goes on and breaks',
      'let y = x; while (tick() < 9.) { if (g == 3.) { continue; } if (g > 6.) { break; } y = y * x; } return y * g;',
    ],
    [
      'a while of more turns than slots',
      'let y = x; while (tick() < 90.) { y = 0.9 * y + 0.1 * x * g; } return y;',
    ],
    [
      'a for with an update of its own',
      'let y = x; let w = 1.; for (let i = 0; tick() < 5.; w = w * 1.5) { i++; y = y * x; } return y * w * g;',
    ],
  ])('the test of %s may write', (_, body) => {
    const m = moduleOf(body);
    const want = difference(m, 1.3);
    for (const mode of i32Counter(body) ? MODES : (['reverse'] as const))
      for (const make of [compileModule, compileModuleJs])
        expect(Math.abs(derivativeAt(m, mode, 1.3, make) / want - 1)).toBeLessThan(1e-4);
  });

  it('the test of a loop of the builder may be a call that writes', () => {
    const m = moduleOf('let y = x; for (let i = 0; i < 9; i++) { y = y * x; } return y * g;');
    const bare = replacedTest(
      m,
      m.funcs.find(({ name }) => name === 'more')!,
    );
    expect(difference(bare, 1.3)).toBeCloseTo(20 * 1.3 ** 3, 4);
    expect(derivativeAt(bare, 'reverse', 1.3)).toBeCloseTo(20 * 1.3 ** 3, 4);
  });

  it('a module variable that the adjoint writes is put back', () => {
    const m = moduleOf(
      'const a = plain(x) * g; const b = plain(a); return b * g;',
      `interface A { v: f32 }
let g: f32 = 2.;
function plain(v: f32): f32 { return v; }
export function adjoint(v: f32, dy: f32): A { g = 7.; return { v: dy }; }
`,
    );
    const made = grad(m, 'f', 'x', { mode: 'reverse', custom: { plain: 'adjoint' } });
    const run = compileModule(made.module).fns[made.name] as (
      x: number,
      dy: number,
    ) => { x: number };
    expect(run(1.3, 1).x).toBe(4);
  });

  const ADJOINTS = `interface A { v: f32 }
declare const buf: storage<array<f32>, "read_write">;
declare const sum: storage<array<f32>, "read_write">;
function plain(v: f32): f32 { return v * v; }
function below(v: f32): f32 { return plain(v) * 2.; }
function next(): f32 { buf[0] = buf[0] + 1.; return buf[0]; }
export function adding(v: f32, dy: f32): A { sum[0] = sum[0] + dy; return { v: 2. * v * dy }; }
export function setting(v: f32, dy: f32): A { buf[0] = 7.; return { v: 2. * v * dy }; }
export function reading(v: f32, dy: f32): A { return { v: 2. * v * dy * buf[0] / 2. }; }
`;
  const withAdjoint = (adjoint: string): GradOptions => ({
    mode: 'reverse',
    custom: { plain: adjoint },
  });

  it.each<[string, string, number, number]>([
    [
      'in a loop',
      'let y = x; for (let i = 0; i < 3; i++) { y = plain(y); } return y;',
      8 * 1.3 ** 7,
      1 + 2 * 1.3 ** 4 + 4 * 1.3 ** 6,
    ],
    ['below another helper', 'return below(x) * x;', 6 * 1.3 ** 2, 2 * 1.3],
  ])('an adjoint adds up a gradient in a buffer %s', (_, body, want, added) => {
    const made = grad(moduleOf(body, ADJOINTS), 'f', 'x', withAdjoint('adding'));
    const cpu = compileModule(made.module);
    const sum = [0];
    cpu.setBinding('sum', sum);
    cpu.setBinding('buf', [2]);
    const run = cpu.fns[made.name] as (x: number, dy: number) => { x: number };
    expect(run(1.3, 1).x).toBeCloseTo(want, 6);
    expect(sum[0]).toBeCloseTo(added, 6);
  });

  it.each([
    ['the function reads', 'const a = buf[0] * x; const b = plain(a); return b * b;'],
    [
      'a loop reads',
      'let y = x; for (let i = 0; i < 3; i++) { const c = buf[0]; y = plain(y) * c; } return y;',
    ],
    ['the function reads, below another helper', 'const a = buf[0] * x; return below(a) * a;'],
  ])('an adjoint that writes a buffer that %s is refused', (_, body) => {
    expect(refusal(moduleOf(body, ADJOINTS), withAdjoint('setting'))).toBe(
      'typeshade [SD0118]: grad cannot differentiate this function — "setting", the adjoint opts.custom gives "plain", writes "buf", which the backward sweep of "f" reads; let the adjoint write a binding that "f" does not read',
    );
  });

  it.each(['plain', 'below'])(
    'a buffer that the adjoint of %s reads and a later call writes is refused',
    (callee) => {
      const m = moduleOf(`const a = ${callee}(x); const b = next(); return a * b;`, ADJOINTS);
      expect(refusal(m, withAdjoint('reading'))).toBe(
        'typeshade [SD0118]: grad cannot differentiate this function — "f" calls "next", which writes "buf", after a call whose adjoint in opts.custom reads "buf"; the backward sweep would read the later value, so pass that value to the function as an argument, which its adjoint takes too',
      );
    },
  );
});
