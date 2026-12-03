import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../../testing/both-halves.js';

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
});
