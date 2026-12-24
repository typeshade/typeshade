// Verifies: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const head = `"use typeshade";
type N = f32 | i32;
`;

function run(source: string): {
  readonly wgsl: string;
  readonly glsl: string;
  f(...a: number[]): number;
} {
  const { result } = bothTake(`${source}
@fragment export function fs(v: location<0, f32>): location<0, vec4> { return vec4(f(v), 0, 0, 1); }`);
  const fns = compileModule(result.module, { precision: 'f32' }).fns;
  return {
    wgsl: result.wgsl ?? '',
    glsl: result.glsl?.fragment ?? '',
    f: fns.f! as (...a: number[]) => number,
  };
}

describe('arithmetic and builtins on a union dispatch on the tag (change 0160, part 3)', () => {
  it('compiles the proposal example', () => {
    const r = run(`${head}
function twice(n: N): N { return n + n; }
export function f(x: f32): f32 { const a: N = x; const b: N = i32(3); const c = twice(a); const d = twice(b); return f32(c) + f32(d); }`);
    expect(r.wgsl).toContain('switch n.tag');
    expect(r.glsl).toContain('switch (n.tag)');
    expect(r.glsl).toContain('switch (_i0_c.tag)');
    expect(r.glsl).toContain('switch (_i0_d.tag)');
    expect(r.f(2)).toBe(4 + 6);
  });

  it('adds a union to itself and to a literal, and converts it', () => {
    const r = run(`${head}
function twice(n: N): N { return n + n; }
function inc(n: N): N { return n + 1; }
export function f(x: f32): f32 { const a: N = x; const b: N = i32(3); return f32(twice(a)) + f32(twice(b)) + f32(inc(a)) + f32(inc(b)); }`);
    expect(r.f(1.5)).toBe(3 + 6 + 2.5 + 4);
  });

  it('takes abs of a union', () => {
    const r = run(`${head}
function mag(n: N): N { return abs(n); }
export function f(x: f32): f32 { const a: N = x; const b: N = i32(-3); return f32(mag(a)) + f32(mag(b)); }`);
    expect(r.f(-1.5)).toBe(1.5 + 3);
  });

  it('combines two unions case by case and gives float to a float with an integer', () => {
    const r = run(`${head}
function times(a: N, b: N): N { return a * b; }
export function f(x: f32): f32 {
  const a: N = x; const b: N = i32(3); const c: N = i32(4);
  return f32(times(a, a)) + f32(times(a, b)) + f32(times(b, a)) + f32(times(b, c));
}`);
    expect(r.f(1.5)).toBe(2.25 + 4.5 + 4.5 + 12);
  });

  it('stores no tag where every case has one type', () => {
    const r = run(`${head}
function shifted(n: N): f32 { return n + 0.5; }
function above(n: N): bool { return n > 2; }
export function f(x: f32): f32 {
  const a: N = x; const b: N = i32(3);
  return shifted(a) + shifted(b) + f32(above(a)) + f32(above(b));
}`);
    expect(r.wgsl).toContain('fn shifted(n: ptr<function, _union_f32_i32_>) -> f32');
    expect(r.wgsl).toContain('fn above(n: ptr<function, _union_f32_i32_>) -> bool');
    expect(r.f(1.5)).toBe(2 + 3.5 + 0 + 1);
  });

  it('converts and takes builtins on each case', () => {
    const r = run(`${head}
function wide(n: N): f32 { return f32(n); }
function root(n: N): f32 { return sqrt(f32(n)); }
function low(n: N): N { return min(n, 4); }
export function f(x: f32): f32 {
  const a: N = x; const b: N = i32(9);
  return wide(a) + wide(b) + root(b) + f32(low(a)) + f32(low(b));
}`);
    expect(r.f(1.5)).toBe(1.5 + 9 + 3 + 1.5 + 4);
  });

  it('keeps a call of a function the file declares as one call', () => {
    const r = run(`${head}
function id(n: N): N { return n; }
export function f(x: f32): f32 { const a: N = x; return f32(id(a)); }`);
    expect(r.wgsl).not.toContain('switch (*n).tag');
    expect(r.f(2.5)).toBe(2.5);
  });

  it('negates a union and compares two unions', () => {
    const r = run(`${head}
function flip(n: N): N { return -n; }
function same(a: N, b: N): bool { return a === b; }
function less(a: N, b: N): bool { return a < b; }
export function f(x: f32): f32 {
  const a: N = x; const b: N = i32(3);
  return f32(flip(a)) + f32(flip(b)) + f32(same(a, a)) + f32(same(a, b)) + f32(less(a, b)) + f32(less(b, a));
}`);
    expect(r.f(1.5)).toBe(-1.5 - 3 + 1 + 0 + 1 + 0);
  });

  it('takes a float literal as the float member and an integer literal as the first integer member', () => {
    const r = run(`${head}
function a(n: N): N { return n * 2; }
function b(n: N): N { return n * 1.5; }
export function f(x: f32): f32 {
  const p: N = x; const q: N = i32(4);
  return f32(a(p)) + f32(a(q)) + f32(b(p)) + f32(b(q));
}`);
    expect(r.f(2)).toBe(4 + 8 + 3 + 6);
  });

  it('adds a plain f32 and a plain i32 operand to a union', () => {
    const r = run(`${head}
function g(n: N, k: f32): N { return n + k; }
function h(n: N, j: i32): N { return j * n; }
export function f(x: f32): f32 {
  const p: N = x; const q: N = i32(4);
  return f32(g(p, 0.5)) + f32(g(q, 0.5)) + f32(h(p, 2)) + f32(h(q, 2));
}`);
    expect(r.f(1.5)).toBe(2 + 4.5 + 3 + 8);
  });

  it('divides in floating point once the author converts', () => {
    const r = run(`${head}
function half(n: N): f32 { return f32(n) / 2; }
function third(n: N): N { return n / 3.5; }
export function f(x: f32): f32 {
  const p: N = x; const q: N = i32(7);
  return half(p) + half(q) + f32(third(p)) + f32(third(q));
}`);
    expect(r.f(1)).toBeCloseTo(0.5 + 3.5 + 1 / 3.5 + 2, 5);
  });

  it('scales a union of a scalar and a vector and still narrows the result', () => {
    const r = run(`"use typeshade";
type V = f32 | vec3;
function scale(v: V): V { return v * 2; }
function first(v: V): f32 { return typeof v === "number" ? v : v.x; }
export function f(x: f32): f32 {
  const a: V = x; const b: V = vec3(x, 1, 2);
  return first(scale(a)) + first(scale(b));
}`);
    expect(r.f(1.5)).toBe(3 + 3);
  });

  it('works inside a loop and on a field and an element', () => {
    const r = run(`${head}
class Box { n: N = i32(2); }
export function f(x: f32): f32 {
  const box = new Box();
  const xs: array<N, 2> = [x, i32(5)];
  let total = 0;
  for (let i = 0; i < 2; i++) { total += f32(xs[i] + box.n); }
  return total;
}`);
    expect(r.f(1.5)).toBe(3.5 + 7);
  });
});

describe('a builtin on two unions follows the rule of an operator (change 0160, part 3)', () => {
  it('gives float to a float with an integer, case by case', () => {
    const r = run(`${head}
function lo(n: N, m: N): N { return min(n, m); }
function hi(n: N, m: N): N { return max(n, m); }
function cl(n: N, a: N, b: N): N { return clamp(n, a, b); }
function pw(n: N, m: N): f32 { return atan2(f32(n), f32(m)); }
export function f(x: f32): f32 {
  const a: N = x; const b: N = i32(3); const c: N = i32(7);
  return f32(lo(a, b)) + f32(lo(b, a)) + f32(lo(b, c)) + f32(hi(a, b)) + f32(hi(c, b)) + f32(cl(a, b, c)) + pw(b, b);
}`);
    expect(r.f(1.5)).toBeCloseTo(1.5 + 1.5 + 3 + 3 + 7 + 3 + Math.atan2(3, 3), 4);
  });

  it('takes a plain argument beside a union', () => {
    const r = run(`${head}
function low(n: N, k: i32): N { return min(n, k); }
function lit(n: N): N { return min(n, 4); }
export function f(x: f32): f32 {
  const a: N = x; const b: N = i32(3);
  return f32(low(a, 2)) + f32(low(b, 2)) + f32(lit(a)) + f32(lit(b));
}`);
    expect(r.f(1)).toBe(1 + 2 + 1 + 3);
  });

  it('refuses i32 with u32 in a builtin and names both and the conversion', () => {
    bothRefuse(
      `"use typeshade";
type M = i32 | u32;
function g(n: M, k: M): M { return min(n, k); }
export function f(x: f32): f32 { const a: M = i32(1); const c = g(a, a); return x; }`,
      'TS8003',
      [
        `Cannot mix an i32 and a u32 in "min(n, k)": it meets an i32 case with a u32 case, and neither type holds the other's range. Convert one side with i32(n) or u32(n).`,
      ],
    );
  });
});

describe('a refusal of arithmetic on a union reads the same in both halves (change 0160, part 3)', () => {
  const refuse = (source: string, sentences: readonly string[], code = 'TS8003'): void => {
    bothRefuse(source, code, sentences);
  };
  it('refuses i32 with u32 at compile time and names both', () => {
    refuse(
      `"use typeshade";
type M = i32 | u32;
function g(n: M): M { return n + n; }
export function f(x: f32): f32 { const a: M = i32(1); const c = g(a); return x; }`,
      [
        `Cannot + an i32 and a u32: "n + n" meets an i32 case with a u32 case, and neither type holds the other's range. Convert one side with i32(n) or u32(n).`,
      ],
    );
  });

  it('refuses "/" where a case divides integers', () => {
    refuse(
      `${head}
function g(n: N): N { return n / 2; }
export function f(x: f32): f32 { const a: N = i32(1); const c = g(a); return x; }`,
      [
        `Cannot / i32 and i32: "n / 2" would divide integers in one case, and a division of numbers is not an integer division. Convert one side first, e.g. f32(n) / m.`,
      ],
    );
  });

  it('refuses a float literal on integer members only, since the union has no float member', () => {
    refuse(
      `"use typeshade";
type M = i32 | u32;
function g(n: M): f32 { return f32(n + 1.5); }
export function f(x: f32): f32 { const a: M = i32(1); return g(a); }`,
      [
        `Type mismatch: cannot + i32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal). This is the case where "n" is an i32.`,
        `Type mismatch: cannot + u32 and f32 — no implicit int/float conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal). This is the case where "n" is a u32.`,
      ],
    );
  });

  it('refuses a dispatch in a loop header, where no statement can hold it', () => {
    refuse(
      `${head}
function g(a: N, b: N): f32 {
  let t = 0;
  for (let i = 0; a < b && i < 3; i++) { t += 1; }
  return t;
}
export function f(x: f32): f32 { const a: N = x; const b: N = i32(3); return g(a, b); }`,
      [
        `"a < b" dispatches on the tag of a union, so it needs a statement of its own: take it in a const on a line of its own first, or, in a loop's condition, in a local the body assigns.`,
      ],
      'TS8099',
    );
  });

  it('refuses a member that does not take the operator and names it', () => {
    refuse(
      `"use typeshade";
type B = f32 | bool;
function g(n: B): B { return n + 1; }
export function f(x: f32): f32 { const a: B = x; const c = g(a); return x; }`,
      [
        `Type mismatch: cannot + bool and f32. Types must match, or cast with f32()/i32()/u32(). This is the case where "n" is a bool.`,
      ],
    );
  });

  it('refuses a builtin that a member does not take, with the case named', () => {
    refuse(
      `${head}
function g(n: N): N { return sqrt(n); }
export function f(x: f32): f32 { const a: N = x; const c = g(a); return x; }`,
      [`sqrt takes an f32, or a vector of them; got i32. This is the case where "n" is an i32.`],
      'TS8036',
    );
  });
});
