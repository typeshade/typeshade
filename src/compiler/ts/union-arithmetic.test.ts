// Verifies: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { bothTake } from '../../testing/both-halves.js';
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
    wgsl: result.wgsl,
    glsl: result.glsl?.fragment ?? '',
    f: fns.f! as (...a: number[]) => number,
  };
}

describe('arithmetic and builtins on a union dispatch on the tag (change 0160, part 3)', () => {
  it('compiles the proposal example', () => {
    const r = run(`${head}
function twice(n: N): N { return n + n; }
export function f(x: f32): f32 { const a: N = x; const b: N = i32(3); const c = twice(a); const d = twice(b); return f32(c) + f32(d); }`);
    expect(r.wgsl).toContain('switch (*n).tag');
    expect(r.glsl).toContain('switch (n.tag)');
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
});
