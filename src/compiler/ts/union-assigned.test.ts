// Verifies: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const oracle = (module: Parameters<typeof compileModule>[0]) =>
  compileModule(module, { precision: 'f32' }).fns.f!;

const refusesRead = (source: string, sentence: string): void => {
  const halves = bothHalves(source);
  expect(halves.compiler).toEqual([`typeshade TS8003: ${sentence}`]);
  expect(halves.editor).toContain(`typeshade TS8003: ${sentence}`);
};

describe('a union local is narrowed by its initial value until the next write (change 0160, part 3b)', () => {
  it('narrows a local declared with a union type to the member it was given', () => {
    const { result } = bothTake(`"use typeshade";
type N = f32 | vec3;
export function f(x: f32): f32 {
  const a: N = x;
  const b: f32 = a;
  let c: N = vec3(x);
  const d: vec3 = c;
  return b + d.y + a + c.z;
}`);
    expect(oracle(result.module)(3)).toBe(3 + 3 + 3 + 3);
  });

  it('drops the narrowing on a write to the name, and in a loop that writes it', () => {
    const sentence =
      '"c" is "f32 | vec3" here, and "d" is declared an f32. Test it first, "if (typeof c === "number")".';
    refusesRead(
      `"use typeshade";
type N = f32 | vec3;
export function f(x: f32): f32 {
  let c: N = x;
  let s = 0;
  for (let i = 0; i < 3; i++) {
    const d: f32 = c;
    s += d;
    c = vec3(x);
  }
  return s;
}`,
      sentence,
    );
  });

  it('keeps a narrowing across a write to a member of the narrowed member', () => {
    const { result } = bothTake(`"use typeshade";
type N = f32 | vec3;
class P { v: f32 = 1; }
class Q { w: f32 = 2; }
type PQ = P | Q;
export function f(x: f32): f32 {
  let a: N = vec3(1);
  if (typeof a === "object") { a.x = x; }
  const p: PQ = new P();
  if (p instanceof P) { p.v = x; return a.x + p.v; }
  return 0;
}`);
    expect(oracle(result.module)(3)).toBe(6);
  });
});

describe('a call that can write the tested name drops the narrowing (change 0160, part 3b)', () => {
  const head = `"use typeshade";
type N = f32 | vec3;
class Box { n: N = 1.5; }
`;

  it('drops the narrowing of a field that the callee writes', () => {
    refusesRead(
      `${head}function g(b: Box): f32 { b.n = vec3(7); return 0; }
export function f(x: f32): f32 {
  const b = new Box();
  b.n = x;
  if (typeof b.n === "number") { g(b); return b.n; }
  return 0;
}`,
      '"b.n" is "f32 | vec3" here, and the result here is an f32. Test it first, "if (typeof b.n === "number")".',
    );
  });

  it('drops the narrowing of a local that a closure writes', () => {
    refusesRead(
      `${head}export function f(x: f32): f32 {
  let a: N = x;
  const h = () => { a = vec3(1); };
  if (typeof a === "number") { h(); return a; }
  return 0;
}`,
      '"a" is "f32 | vec3" here, and the result here is an f32. Test it first, "if (typeof a === "number")".',
    );
  });

  it('keeps the narrowing when the callee writes another field or only reads', () => {
    const { result } = bothTake(`${head}class Pair { n: N = 1.5; m: N = 2.5; }
function other(p: Pair): f32 { p.m = vec3(7); return 0; }
function read(p: Pair): f32 { return 1; }
export function f(x: f32): f32 {
  const p = new Pair();
  p.n = x;
  if (typeof p.n === "number") { other(p); read(p); return p.n; }
  return 0;
}`);
    expect(oracle(result.module)(3)).toBe(3);
  });

  it('keeps the narrowing of a union local whose callee rebinds its own copy', () => {
    const { result } = bothTake(`${head}function clobber(n: N): f32 { n = vec3(1); return 0; }
export function f(x: f32): f32 {
  let a: N = x;
  const r = clobber(a);
  if (typeof a === "number") { return a + r; }
  return 0;
}`);
    expect(oracle(result.module)(3)).toBe(3);
  });
});

describe('a union local is narrowed by the value of its last write (change 0160, row 1)', () => {
  const head = `"use typeshade";
type N = f32 | vec3;
`;

  it('reads the member of the last write, as TypeScript narrows by assignment', () => {
    const { result } = bothTake(`${head}export function f(x: f32): f32 {
  let c: N = x;
  c = vec3(x);
  const d: vec3 = c;
  c = 2;
  const e: f32 = c;
  return d.y + e;
}`);
    expect(oracle(result.module)(3)).toBe(3 + 2);
  });

  it('reads the member of a write inside a branch for the code after it in the branch', () => {
    const { result } = bothTake(`${head}export function f(x: f32): f32 {
  let c: N = x;
  if (x > 0) { c = vec3(x); const d: vec3 = c; return d.y; }
  return 0;
}`);
    expect(oracle(result.module)(3)).toBe(3);
  });

  it('keeps dropping the narrowing where a write sits in a branch or a loop before the read', () => {
    const sentence =
      '"c" is "f32 | vec3" here, and "d" is declared an f32. Test it first, "if (typeof c === "number")".';
    refusesRead(
      `${head}export function f(x: f32): f32 {
  let c: N = x;
  c = 1;
  if (x > 0) { c = vec3(x); }
  const d: f32 = c;
  return d;
}`,
      sentence,
    );
    refusesRead(
      `${head}export function f(x: f32): f32 {
  let c: N = x;
  c = 1;
  let s = 0;
  for (let i = 0; i < 3; i++) {
    const d: f32 = c;
    s += d;
    c = vec3(x);
  }
  return s;
}`,
      sentence,
    );
  });
});
