// Verifies: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const head = `"use typeshade";
type N = f32 | vec3;
class P { v: f32 = 1; }
class Q { w: vec3 = vec3(1); }
type PQ = P | Q;
`;

function refuses(source: string, sentence: string, typescriptCode: number): void {
  const halves = bothHalves(source);
  expect(halves.compiler).toEqual([`typeshade TS8003: ${sentence}`]);
  expect(halves.editor).toContain(`typeshade TS8003: ${sentence}`);
  expect(halves.editor.some((d) => d.startsWith(`typescript ${String(typescriptCode)}:`))).toBe(
    true,
  );
}

describe('a narrowing test reads the tag of a union (change 0160, part 2)', () => {
  it('reads typeof in if, ?:, && and ||', () => {
    const { result } = bothTake(`${head}
function a(x: N): f32 { if (typeof x === "number") { return x; } return x.y; }
function b(x: N): f32 { return typeof x === "number" ? x : x.y; }
function c(x: N): bool { return typeof x === "number" && x > 1; }
function d(x: N): f32 { if (typeof x !== "number" || x > 2) { return 1; } return x; }
export function f(v: f32): f32 { return a(v) + b(v) + f32(c(v)) + d(v); }`);
    expect(result.wgsl).toContain('if (((*x).tag == 0u)) {');
    expect(result.wgsl).toContain('select((*x).m1.y, (*x).m0, ((*x).tag == 0u))');
    expect(result.wgsl).toContain('(((*x).tag == 0u) && ((*x).m0 > 1.0))');
    expect(result.wgsl).toContain('(((*x).tag == 1u) || ((*x).m0 > 2.0))');
  });

  it('reads an early return and a chain of tests', () => {
    const { result } = bothTake(`"use typeshade";
function e(x: f32 | vec3 | bool): f32 {
  if (typeof x === "boolean") { return 0; }
  if (typeof x === "number") { return x; }
  return x.z;
}
export function f(v: f32): f32 { return e(v); }`);
    expect(result.wgsl).toContain('x.tag == 2u');
    expect(result.wgsl).toContain('return x.m1.z;');
  });

  it('reads instanceof of the members of a union of classes', () => {
    const { result } = bothTake(`${head}
function pick(x: PQ): f32 { if (x instanceof P) { return x.v; } return x.w.x; }
export function f(v: f32): f32 { const p: PQ = new P(); return pick(p); }`);
    expect(result.wgsl).toContain('.tag == 0u');
    expect(result.wgsl).toContain('.m1.w.x');
  });

  it('passes a narrowed member to a union parameter with the tag recomputed', () => {
    const { result } = bothTake(`${head}
function keep(n: N): N { return n; }
function g(x: N): N { if (typeof x === "number") { return keep(x); } return keep(x); }
export function f(v: f32): f32 { const r = g(v); if (typeof r === "number") { return r; } return 0; }`);
    expect(result.wgsl).toContain('_union_f32_vec3_f32_(0u, x.m0');
    expect(result.wgsl).toContain('_union_f32_vec3_f32_(1u');
  });

  it('refuses a read of the union as one member that nothing narrowed', () => {
    refuses(
      `${head}function g(x: N): f32 { return x; }
export function f(v: f32): f32 { return g(v); }`,
      '"x" is "f32 | vec3" here, and the result here is an f32. Test it first, "if (typeof x === "number")".',
      2322,
    );
  });

  it('refuses a member access that nothing narrowed, naming the tests of the members', () => {
    refuses(
      `${head}function g(x: PQ): f32 { return x.v; }
export function f(v: f32): f32 { const p: PQ = new P(); return g(p); }`,
      '"x" is "P | Q" here, and ".v" needs one of its members. Test it first, "if (x instanceof P)" or "if (x instanceof Q)".',
      2339,
    );
  });

  it('reads a discriminant field of struct members, with the tests named for an interface', () => {
    const disc = `"use typeshade";
interface A { kind: "a"; v: f32 }
interface B { kind: "b"; w: vec3 }
type U = A | B;
function g(x: U): f32 { if (x.kind === "a") { return x.v; } return x.w.y; }
function h(x: U): f32 { return x.kind !== "b" ? x.v : 0; }
export function f(a: f32): f32 { const p: U = { kind: "a", v: a }; return g(p) + h(p); }`;
    const { result } = bothTake(disc);
    expect(result.wgsl).toContain('select(0.0, (*x).m0.v, ((*x).tag == 0u))');
    refuses(
      `"use typeshade";
interface A { kind: "a"; v: f32 }
interface B { kind: "b"; w: vec3 }
function g(x: A | B): f32 { return x.v; }
export function f(a: f32): f32 { const p: A | B = { kind: "a", v: a }; return g(p); }`,
      '"x" is "A | B" here, and ".v" needs one of its members. Test it first, "if (x.kind === "a")" or "if (x.kind === "b")".',
      2339,
    );
  });

  it('holds a union in a field and in an element and narrows a read of either', () => {
    const { result } = bothTake(`${head}
class Box { n: N = 1.5; }
function field(b: Box): f32 { if (typeof b.n === "number") { return b.n; } return b.n.x; }
function elem(xs: array<N, 2>): f32 { const e = xs[1]; if (typeof e === "number") { return e; } return e.y; }
export function f(a: f32): f32 {
  const b = new Box();
  b.n = vec3(a);
  b.n = a;
  const xs: array<N, 2> = [1.5, vec3(1, 2, 3)];
  return field(b) + elem(xs);
}`);
    expect(result.wgsl).toContain('(*b).n.tag == 0u');
    expect(result.wgsl).toContain('b.n = _union_f32_vec3_f32_(1u, 0.0, vec3<f32>(a));');
  });

  it('refuses a union that holds a member with no value form', () => {
    for (const member of ['atomic<u32>', 'array<f32>', 'sampler', 'texture_2d<f32>']) {
      const halves = bothHalves(`"use typeshade";
function a(x: f32 | ${member}): f32 { return 1; }
export function f(v: f32): f32 { return v; }`);
      const sentence = `"f32 | ${member}" would hold a tag and one slot for each member, and a union holds what a function-scope struct field may: a scalar, a vector, a matrix, an array with a size or a struct. "${member}" has no value form, so hold it apart.`;
      expect(halves.compiler).toEqual([`typeshade TS8002: ${sentence}`]);
      expect(halves.editor).toContain(`typeshade TS8002: ${sentence}`);
    }
  });

  it('gives the CPU oracle the result the emitted branch computes', () => {
    const { result } = bothTake(`${head}
function pick(x: N): f32 { if (typeof x === "number") { return x * 2; } return x.y + x.z; }
function make(t: bool, a: f32): N { if (t) { return a; } return vec3(a, a + 1, a + 2); }
export function f(a: f32): f32 { return pick(make(true, a)) + pick(make(false, a)); }`);
    const run = compileModule(result.module, { precision: 'f32' }).fns.f!;
    expect(run(3)).toBe(3 * 2 + (4 + 5));
    expect(result.wgsl).toContain('if ((x.tag == 0u)) {');
  });
});
