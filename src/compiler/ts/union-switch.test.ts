// Verifies: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

const oracle = (module: Parameters<typeof compileModule>[0]) =>
  compileModule(module, { precision: 'f32' }).fns.f!;

describe('a switch narrows each clause by the tag of a union (change 0160, part 3b)', () => {
  it('reads switch (typeof x) with a default', () => {
    const { result } = bothTake(`"use typeshade";
function g(x: f32 | vec3 | bool): f32 {
  switch (typeof x) {
    case "number": return x;
    case "boolean": return x ? 1 : 2;
    default: return x.y;
  }
}
export function f(v: f32): f32 { return g(v) + g(vec3(v)) + g(true); }`);
    expect(result.wgsl).toContain('switch x.tag {');
    expect(result.wgsl).toContain('case 0u: {');
    expect(result.wgsl).toContain('return x.m1.y;');
    expect(oracle(result.module)(3)).toBe(3 + 3 + 1);
  });

  it('reads switch (x.kind) on struct members, several labels in one clause', () => {
    const { result } = bothTake(`"use typeshade";
interface A { kind: "a"; v: f32 }
interface B { kind: "b"; w: vec3 }
interface C { kind: "c"; u: f32 }
type U = A | B | C;
function g(x: U): f32 {
  let r = 0;
  switch (x.kind) {
    case "a": r = x.v; break;
    case "b": case "c": r = 5; break;
  }
  return r;
}
function h(x: U): f32 {
  switch (x.kind) {
    case "a": { return x.v; }
    case "b": { return x.w.y; }
    default: { return x.u; }
  }
}
export function f(a: f32): f32 {
  const p: U = { kind: "a", v: a };
  const q: U = { kind: "c", u: a };
  return g(p) + h(p) + g(q) + h(q);
}`);
    expect(result.wgsl).toContain('case 1u, 2u: {');
    expect(oracle(result.module)(2)).toBe(2 + 2 + 5 + 2);
  });

  it('gives a clause reached by several labels the union of their members', () => {
    const { result } = bothTake(`"use typeshade";
function g(x: f32 | vec3 | bool): f32 {
  switch (typeof x) {
    case "number":
    case "boolean": return 1;
    case "object": return x.y;
  }
  return 0;
}
export function f(v: f32): f32 { return g(v) + g(vec3(v)) + g(false); }`);
    expect(result.wgsl).toContain('case 0u, 2u: {');
    expect(oracle(result.module)(4)).toBe(1 + 4 + 1);
  });

  it('refuses a read that a shared clause leaves unnarrowed', () => {
    const source = `"use typeshade";
function g(x: f32 | vec3 | bool): f32 {
  switch (typeof x) {
    case "number":
    case "object": return x.y;
    default: return 0;
  }
}
export function f(v: f32): f32 { return g(v); }`;
    const halves = bothHalves(source);
    const sentence =
      'typeshade TS8003: "x" is "f32 | vec3 | bool" here, and ".y" needs one of its members. Test it first, "if (typeof x === "number")" or "if (typeof x === "object")" or "if (typeof x === "boolean")".';
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor).toContain(sentence);
    expect(halves.editor.some((d) => d.startsWith('typescript 2339:'))).toBe(true);
  });

  it('refuses a clause that falls through into a body, in both halves', () => {
    const halves = bothHalves(`"use typeshade";
function g(x: f32 | vec3): f32 {
  let r = 0;
  switch (typeof x) {
    case "number": r = 1;
    case "object": r = 2; break;
  }
  return r;
}
export function f(v: f32): f32 { return g(v); }`);
    const sentence =
      'typeshade TS8017: switch case "number" falls through into the next case: TypeScript runs both bodies, and WGSL runs only this one. End it with "break", or repeat the shared statements in each case.';
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor).toContain(sentence);
  });
});
