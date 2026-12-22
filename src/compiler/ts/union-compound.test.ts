// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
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

describe('a compound assignment of a union target (change 0160, deviation row 9)', () => {
  it('adds a literal and dispatches on the tag', () => {
    const r = run(`${head}
export function f(x: f32): f32 {
  let a: N = x; let b: N = i32(3);
  a += 1; b += 1;
  return f32(a) + f32(b);
}`);
    expect(r.wgsl).toContain('.tag');
    expect(r.glsl).toContain('.tag');
    expect(r.f(1.5)).toBe(2.5 + 4);
  });

  it('applies each operator and keeps the tag of the case', () => {
    const r = run(`${head}
export function f(x: f32): f32 {
  let a: N = x; let b: N = i32(7);
  a -= 1; b -= 2; a *= 3; b *= 2; a %= 2;
  return f32(a) + f32(b);
}`);
    expect(r.f(2.5)).toBe((((2.5 - 1) * 3) % 2) + (7 - 2) * 2);
  });

  it('gives float to a float with an integer, case by case', () => {
    const r = run(`${head}
export function f(x: f32): f32 {
  let a: N = x; let b: N = i32(3); const m: N = i32(2); const k: N = x;
  a *= m; b *= m; a += k; b += k;
  return f32(a) + f32(b);
}`);
    expect(r.f(1.5)).toBe(1.5 * 2 + 1.5 + (3 * 2 + 1.5));
  });

  it('steps with ++ and -- in a statement and in a loop header', () => {
    const r = run(`${head}
export function f(x: f32): f32 {
  let a: N = x; let b: N = i32(3);
  a++; --b; b--;
  for (let i = 0; i < 4; i++) { a += 1; }
  return f32(a) + f32(b);
}`);
    expect(r.f(1.5)).toBe(2.5 + 4 + 1);
  });

  it('writes a union field', () => {
    const r = run(`${head}
class Box { n: N = i32(1); }
export function f(x: f32): f32 { const box = new Box(); box.n += 2; box.n++; return f32(box.n); }`);
    expect(r.f(0)).toBe(4);
  });

  it('keeps the valid neighbours: a plain number target and a plain write', () => {
    const r = run(`${head}
export function f(x: f32): f32 { let t = x; t += 1; t++; let a: N = x; a = 4; return t + f32(a); }`);
    expect(r.f(1.5)).toBe(3.5 + 4);
  });

  it('refuses an i32 with a u32 in a compound assignment and names the conversion', () => {
    bothRefuse(
      `"use typeshade";
type M = i32 | u32;
export function f(x: f32): f32 { let a: M = i32(1); const m: M = u32(2); a += m; return x; }`,
      'TS8003',
      [
        `Cannot += an i32 and a u32: "a += m" meets an i32 case with a u32 case, and neither type holds the other's range. Convert one side with i32(n) or u32(n).`,
      ],
    );
  });

  it('steps a union with ++ and -- by the literal one of each case', () => {
    const r = run(`${head}
export function f(x: f32): f32 {
  let a: N = x; let b: N = i32(3);
  a++; b++; b++; a--;
  return f32(a) + f32(b);
}`);
    expect(r.f(1.5)).toBe(1.5 + 5);
  });

  it('refuses a vector that meets a scalar case, as the binary operator does', () => {
    bothRefuse(
      `${head}
export function f(x: f32): f32 { let b: N = i32(3); b += vec2(1., 2.); return x; }`,
      'TS8003',
      [
        `Type mismatch: cannot += i32 and vec2. A vector takes a scalar of its own element type. Cast the scalar: f32(x). This is the case where "b" is an i32.`,
      ],
    );
  });

  it('refuses a literal past the range of an integer case', () => {
    bothRefuse(
      `${head}
export function f(x: f32): f32 { let b: N = i32(3); b += 3000000000; return x; }`,
      'TS8003',
      [
        `The value has to fit: 3000000000 is outside i32, which holds -2147483648 to 2147483647 (§13). This is the case where "b" is an i32.`,
      ],
    );
  });
});
