import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';
import { LoweringScope } from '../context.js';
import type { LoweringDispatch } from '../lowering-dispatch.js';
import { compile } from '../compile.js';

const written = Object.getOwnPropertyDescriptor(LoweringScope.prototype, 'lower')!;
let lowerings = 0;

function countingDispatch(dispatch: LoweringDispatch): LoweringDispatch {
  return {
    ...dispatch,
    expression: (...args) => {
      lowerings++;
      return dispatch.expression(...args);
    },
  };
}

function lowered(source: string): number {
  lowerings = 0;
  const { diagnostics } = compile(source);
  expect(diagnostics).toEqual([]);
  return lowerings;
}

const repeated = (count: number, wrap: (inner: string) => string, start: string): string => {
  let text = start;
  for (let i = 0; i < count; i++) text = wrap(text);
  return text;
};

const POINT = `"use typeshade";
class P {
  v: f32;
  constructor(v: f32) { this.v = v; }
  add(o: f32): P { return new P(this.v + o); }
  get next(): P { return new P(this.v); }
}
`;

const CHAINS: Readonly<Record<string, (count: number) => string>> = {
  'method calls': (n) =>
    `${POINT}export function f(p: P): f32 { return ${repeated(n, (s) => `${s}.add(1.)`, 'p')}.v; }`,
  'getter reads': (n) =>
    `${POINT}export function f(p: P): f32 { return ${repeated(n, (s) => `${s}.next`, 'p')}.v; }`,
  swizzles: (n) =>
    `"use typeshade";\nexport function f(x: vec3): vec3 { return ${repeated(n, (s) => `(${s} + 1.).xyz`, 'x')}; }`,
  'constructor arguments': (n) =>
    `${POINT}export function f(x: f32): f32 { return ${repeated(n, (s) => `new P(${s}).add(1.).v`, 'x')}; }`,
};

describe('a receiver is lowered once for each step of a chain (#2551)', () => {
  beforeEach(() => {
    Object.defineProperty(LoweringScope.prototype, 'lower', {
      configurable: true,
      get(this: LoweringScope): LoweringDispatch {
        return countingDispatch(written.get!.call(this) as LoweringDispatch);
      },
    });
  });
  afterEach(() => {
    Object.defineProperty(LoweringScope.prototype, 'lower', written);
  });

  for (const [name, chain] of Object.entries(CHAINS)) {
    it(`${name}: each step adds the same number of lowerings`, () => {
      const [two, four, eight] = [2, 4, 8].map((n) => lowered(chain(n)));
      const step = (four! - two!) / 2;
      expect(step).toBeGreaterThan(0);
      expect(eight).toBe(four! + 4 * step);
    });
  }
});

describe('the diagnostics of a receiver', () => {
  it('are reported once for each place that is wrong', () => {
    bothRefuse(
      `${POINT}export function f(p: P): f32 { return p.add(nope).add(1.).add(nope).v; }`,
      'TS8022',
      ['Unknown identifier "nope".', 'Unknown identifier "nope".'],
    );
  });

  it('do not name a receiver whose declaration was refused', () => {
    bothRefuse(
      `"use typeshade";
class Pair<T> { a: T; constructor(a: T) { this.a = a; } }
export function f(x: f32, v: vec3): f32 {
  const p = new Pair<f32>(x);
  const q = new Pair<vec3>(v);
  const r = new Pair(3.);
  return p.a + q.a.x + r.a;
}`,
      'TS8035',
      '"Pair" is generic and this file writes it at 2 sets of type arguments (Pair<f32>, ' +
        'Pair<vec3>), so "new Pair(…)" does not say which one to build. Write the type ' +
        'argument: "new Pair<f32>(…)".',
    );
  });

  it('say one thing for a second name that a method of the receiver writes', () => {
    bothRefuse(
      `"use typeshade";
class P {
  v: f32;
  constructor(v: f32) { this.v = v; }
  bump(): f32 { this.v += 1.; return this.v; }
}
function pick(p: P, q: P, c: bool): P { if (c) { return p; } return q; }
export function f(x: f32): f32 {
  let a = new P(x);
  let d = new P(x);
  const b = pick(a, d, x > 0.);
  a.v = 2.;
  return new P(b.bump()).v;
}`,
      'TS8099',
      '"b" would name an object that "pick(a, d, x > 0.)" gives back, which may already have a ' +
        'name, and the function writes an object after that. One object under two names is not ' +
        'supported yet (change 0142, stage 2). Read what you need from the call first, or write ' +
        'through the name that holds the object.',
    );
  });

  it('keep what a function written inside the receiver is refused for', () => {
    bothRefuse(
      `${POINT}export function f(ps: array<P, 2>): f32 { return f32(ps.map((e) => { e.v = 2.; return e.v; }).length); }`,
      'TS8018',
      'Cannot write through parameter "e": this kind of function does not take the ' +
        "caller's object yet (change 0142, stage 2). A function of the file or of a namespace " +
        'does: move the write there, or return the new value.',
    );
    bothRefuse(
      `"use typeshade";\nexport function f(xs: array<f32, 2>): f32 { return f32(xs.map((e) => { const k: i32 = e; return e; }).length); }`,
      'TS8003',
      'Type mismatch: cannot let/const k i32 and f32 — no implicit int/float conversion. Cast ' +
        'explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });

  it('keep the refusal of a function that the receiver is the first to call', () => {
    bothRefuse(
      `"use typeshade";
interface G { g: (a: f32) => f32 }
function scaled(k: f32): G { return { g: (a: f32) => a * k }; }
export function f(x: f32): f32 { return scaled(late(x)).g(2.); }
function late(a: f32) { if (a) { return 1.; } return a; }`,
      'TS8003',
      'if condition must be bool, got f32.',
    );
  });

  it('are reported when the receiver holds the function that is called', () => {
    bothRefuse(
      `"use typeshade";
interface G { g: (a: f32) => f32 }
function scaled(k: f32): G { return { g: (a: f32) => a * k }; }
export function f(xs: array<f32, 2>): f32 {
  return scaled(xs.map((e) => { const k: i32 = e; return e; })[0]).g(2.);
}`,
      'TS8003',
      'Type mismatch: cannot let/const k i32 and f32 — no implicit int/float conversion. Cast ' +
        'explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
    );
  });

  it('name the edit of a quotient in the receiver that its uses allow', () => {
    const refusal = (edits: string): string =>
      '"1 | 2" is an integer by its bit operator, and no operand of "(1 | 2) / 2" has a declared ' +
      `type, so the "/" does not say which division it is. Write ${edits} around "1 | 2" to ` +
      'choose the division.';
    bothRefuse(
      `"use typeshade";
export function f(): f32 {
  const k = (1 | 2) / 2;
  const a: i32 = k;
  const c: f32 = k;
  return vec3((1 | 2) / 2).x;
}`,
      'TS8003',
      [refusal('i32(…) or f32(…)'), refusal('f32(…)')],
    );
  });

  it('are none for a chain that both halves take', () => {
    const { result } = bothTake(CHAINS['method calls']!(12));
    expect(result.wgsl?.match(/P_add\(/g)?.length).toBeGreaterThanOrEqual(12);
  });
});

describe('the effect of a receiver', () => {
  it('happens once when the receiver gives a value for an absent one', () => {
    const { result } = bothTake(
      `"use typeshade";
let count: f32 = 0.;
function tick(): vec3 | undefined { count += 1.; return count > 1. ? vec3(count) : undefined; }
export function f(v: vec3): f32 { return (tick() ?? v).x + count; }`,
    );
    expect(result.wgsl?.match(/= tick\(\)|^\s*tick\(\)/gm)).toHaveLength(1);
    expect(result.eval?.('f', [[5, 6, 7]])).toBe(6);
  });

  const FIELDS = `interface R { a: f32; b: f32 }
class V { constructor(public v: f32) {} add(y: f32): V { return new V(this.v + y); } }
let n: f32 = 0.;
function g(): f32 { n += 1.; return n; }
function same(r: R): R { return r; }
function mk(r: R): V { return new V(r.a + r.b); }
function list(r: R): array<f32, 2> { return [r.a, r.b]; }
`;
  const ONCE: readonly (readonly [string, string, number])[] = [
    ['of a field read', 'same({ b: g(), a: x }).b + n * 10.', 11],
    ['of a chain', 'mk({ b: g(), a: x }).add(mk({ b: g(), a: 1. }).v).add(g()).v + n * 100.', 312],
    ['of an array method', 'list({ b: g(), a: x }).map((e) => e * 2.)[0] + n * 100.', 110],
  ];
  for (const [name, value, want] of ONCE) {
    it(`happens once, and is not lost, for the moved fields of the receiver ${name}`, () => {
      const source = `"use typeshade";\n${FIELDS}export function h(x: f32): f32 { n = 0.; return ${value}; }\n`;
      takesAsTypeScript(source, 'h', [5], want);
    });
  }
});
