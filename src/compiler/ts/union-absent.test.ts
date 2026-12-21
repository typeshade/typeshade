// Verifies: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';

function refuses(source: string, sentence: string, typescriptCode: number): void {
  const halves = bothHalves(source);
  expect(halves.compiler).toEqual([`typeshade TS8003: ${sentence}`]);
  expect(halves.editor).toContain(`typeshade TS8003: ${sentence}`);
  expect(halves.editor.some((d) => d.startsWith(`typescript ${String(typescriptCode)}:`))).toBe(
    true,
  );
}

describe('a union with undefined or null flattens, the absent state is one more tag (change 0160, item 6)', () => {
  it('reads === undefined and typeof as the tag, and the absent tag follows the members', () => {
    const { result } = bothTake(`"use typeshade";
function g(x: f32 | vec3 | undefined): f32 {
  if (x === undefined) { return 0; }
  if (typeof x === "number") { return x; }
  return x.y;
}
function h(x: f32 | vec3 | undefined): f32 {
  if (typeof x !== "undefined") { if (typeof x === "object") { return x.x; } }
  return 0;
}
export function f(v: f32): f32 { return g(v) + g(undefined) + h(vec3(1)); }`);
    expect(result.wgsl).toContain('if ((x.tag == 2u)) {');
    expect(result.wgsl).toContain('_union_f32_vec3_f32_undefined_(2u, 0.0');
    const run = compileModule(result.module, { precision: 'f32' }).fns.f!;
    expect(run(3)).toBe(3 + 0 + 1);
  });

  it('gives null the tag after undefined and reads == null as both', () => {
    const { result } = bothTake(`"use typeshade";
function g(x: f32 | vec3 | null | undefined): f32 {
  return x === undefined ? 1 : x === null ? 2 : typeof x === "number" ? x : x.z;
}
function h(x: f32 | vec3 | null | undefined): f32 { if (x == null) { return 7; } return 8; }
export function f(v: f32): f32 { return g(v) + g(null) + g(undefined) + g(vec3(v)) + h(null) + h(v); }`);
    expect(result.wgsl).toContain('(x.tag == 3u)');
    expect(result.wgsl).toContain('(((*x).tag == 2u) || ((*x).tag == 3u))');
    const run = compileModule(result.module, { precision: 'f32' }).fns.f!;
    expect(run(5)).toBe(5 + 2 + 1 + 5 + 7 + 8);
  });

  it('starts a local with no initializer absent, and holds an absent result', () => {
    const { result } = bothTake(`"use typeshade";
function mk(t: bool, a: f32): f32 | vec3 | undefined {
  if (t) { return a; }
  if (a > 1) { return vec3(a); }
  return undefined;
}
function none(): f32 | vec3 | undefined { return; }
export function f(a: f32): f32 {
  let r: f32 | vec3 | undefined;
  if (r === undefined) { r = mk(a > 0, a); }
  const n = none();
  if (n !== undefined) { return -1; }
  if (r === undefined) { return -2; }
  if (typeof r === "number") { return r; }
  return r.x;
}`);
    const run = compileModule(result.module, { precision: 'f32' }).fns.f!;
    expect(run(0.5)).toBe(0.5);
    expect(run(4)).toBe(4);
    expect(run(-1)).toBe(-2);
  });

  it('keeps one member beside undefined as the optional struct', () => {
    const { result } = bothTake(`"use typeshade";
function g(x: f32 | undefined): f32 { if (x === undefined) { return 0; } return x; }
export function f(a: f32): f32 { return g(a); }`);
    expect(result.wgsl).toContain('_opt_f32_');
    expect(result.wgsl).not.toContain('__union');
  });

  it('refuses a read that nothing narrowed, naming the test', () => {
    refuses(
      `"use typeshade";
function g(x: f32 | vec3 | undefined): f32 { return x; }
export function f(v: f32): f32 { return g(v); }`,
      '"x" is "f32 | vec3 | undefined" here, and the result here is an f32. Test it first, "if (typeof x === "number")".',
      2322,
    );
    refuses(
      `"use typeshade";
function g(x: f32 | vec3 | null): f32 { if (x !== null) { return x.y; } return 0; }
export function f(v: f32): f32 { return g(v); }`,
      '"x" is "f32 | vec3 | null" here, and ".y" needs one of its members. Test it first, "if (typeof x === "number")".',
      2339,
    );
  });

  it('still refuses an undefined test on a union with no absent state', () => {
    bothRefuse(
      `"use typeshade";
function g(x: f32 | vec3): f32 { if (x === undefined) { return 0; } return 1; }
export function f(a: f32): f32 { return g(a); }`,
      'TS8003',
      '"x" is an f32 | vec3, which is always there, so comparing it with undefined is never true. Declare it "f32 | vec3 | undefined" if it may be absent, or drop the test.',
    );
  });
});
