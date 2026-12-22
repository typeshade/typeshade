import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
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

  it('are none for a chain that both halves take', () => {
    const { result } = bothTake(CHAINS['method calls']!(12));
    expect(result.wgsl?.match(/P_add\(/g)?.length).toBeGreaterThanOrEqual(12);
  });
});
