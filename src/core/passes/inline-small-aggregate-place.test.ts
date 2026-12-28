import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import type { ModuleDecl } from '../ir/index.js';
import type { CpuValue } from '../cpu-runtime/values.js';
import { compileModule } from '../oracle.js';
import { inlineSmall } from './inline-small.js';
import { lowerModule } from './match-lower.js';
import { autoVars } from './opt/index.js';

const compiled = (source: string, fileName = 'place.shade.ts'): ReturnType<typeof compile> => {
  const r = compile(source, { fileName });
  expect(r.diagnostics).toEqual([]);
  return r;
};

const fnText = (text: string, head: string): string => {
  const at = text.indexOf(head);
  expect(at).toBeGreaterThanOrEqual(0);
  const end = text.indexOf('\n}\n', at);
  return text.slice(at, end);
};

const AGGREGATE_LET =
  /^\s+(?:Scene|Light|Inner|Item|SDF_\w+|PointLight)(?:\[\d+\])? _i\w+ = [\w.[\]]+;$/m;

const same = (m: ModuleDecl, fn: string, ...args: unknown[]): void => {
  const run = (x: ModuleDecl): unknown =>
    compileModule(x).fns[fn]!(...(structuredClone(args) as CpuValue[]));
  const lowered = lowerModule(autoVars(m));
  const inlined = inlineSmall(lowered);
  expect(inlined).not.toEqual(lowered);
  expect(run(inlined)).toEqual(run(m));
};

const RENDERER = `"use typeshade";
class Light { pos: vec3; color: vec3; k: f32; }
class Scene { a: vec4; b: vec4; c: vec4; light: Light;
  pick(i: i32): vec4 { if (i == 0) { return this.a; } else if (i == 1) { return this.b; } else { return this.c; } }
  shade(p: vec3): vec3 { const d = this.light.pos - p; return this.light.color * (this.light.k / max(dot(d, d), 1.)); }
}
class R { scene: Scene; n: i32;
  trace(p: vec3): vec4 { let s = vec4(0.); for (let i = 0; i < this.n; i++) { s += this.scene.pick(i & 3) + vec4(this.scene.shade(p + vec3(f32(i))), 0.); } return s; }
}
@fragment export function fs(p: builtin<"position">): location<0, vec4> { const r = new R(); r.n = i32(p.x); return r.trace(p.xyz); }`;

const RENDERER_ARG = {
  scene: {
    a: [1, 2, 3, 4],
    b: [5, 6, 7, 8],
    c: [9, 10, 11, 12],
    light: { pos: [1, 2, 3], color: [0.5, 0.25, 1], k: 3 },
  },
  n: 5,
};

describe('inlineSmall reads a struct or array argument in place (Rule 8.28, #2358 item 2)', () => {
  it('reads `this.scene` in place in each inlined call inside the loop', () => {
    const r = compiled(RENDERER);
    const glsl = fnText(r.glsl!.fragment!, 'vec4 R_trace_fs_r(');
    expect(glsl).not.toMatch(/Scene _i\w+ = fs_r\.scene;/);
    expect(glsl).not.toMatch(AGGREGATE_LET);
    expect(glsl).toContain('fs_r.scene.light.pos');
    expect(fnText(r.wgsl!, 'fn R_trace(')).not.toMatch(/let _i\w+ = \(\*self_\)\.scene;/);
    same(r.module, 'R_trace', RENDERER_ARG, [0.5, 1, -2]);
  });

  it('copies no scene in `Renderer_trace` of rt-renderer-class', () => {
    const path = new URL(
      '../../../examples/gallery/rt-renderer-class/rt-renderer-class.shade.ts',
      import.meta.url,
    );
    const r = compiled(readFileSync(path, 'utf8'), 'rt-renderer-class.shade.ts');
    const glsl = fnText(r.glsl!.fragment!, 'vec3 Renderer_trace_');
    expect(glsl).not.toMatch(/Scene _i\w+ = [\w.]+\.scene;/);
    expect(glsl).not.toMatch(AGGREGATE_LET);
    expect(glsl).toContain(
      'Scene_raymarch_fs_i20_self_scene_Renderer_trace_i18_shadowRay(_i18_distanceToLight)',
    );
  });

  it('reads an element of a struct array at a variable index in place', () => {
    const r = compiled(`"use typeshade";
interface Item { w: f32; v: vec2; }
interface Box { items: array<Item, 4>; }
function score(it: Item, k: f32): f32 { return it.w * k + it.v.x - it.v.y; }
function sum(b: Box, n: i32): f32 { let s = 0.; for (let i = 0; i < n; i++) { s += score(b.items[i], f32(i)); } return s; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { const b: Box = { items: array({ w: 1., v: p.xy }, { w: 2., v: p.yx }, { w: 3., v: p.xy }, { w: 4., v: p.yx }) }; return vec4(sum(b, i32(p.x))); }`);
    const glsl = fnText(r.glsl!.fragment!, 'float sum_fs_b(');
    expect(glsl).not.toMatch(/Item _i\w+ = /);
    expect(glsl).toContain('fs_b.items[i].w');
    expect(glsl).not.toContain('score');
    const box = {
      items: [1, 2, 3, 4].map((w) => ({ w, v: [w * 0.5, -w] })),
    };
    same(r.module, 'sum', box, 4);
  });

  it('keeps the copy when the inlined body writes the parameter', () => {
    const r = compiled(`"use typeshade";
interface Inner { x: f32; y: f32; }
interface Outer { inner: Inner; k: f32; }
function bump(v: Inner, d: f32): f32 { v = { x: v.x + d, y: v.y }; return v.x * v.y; }
function run(o: Outer, n: i32): f32 { let s = 0.; for (let i = 0; i < n; i++) { s += bump(o.inner, f32(i)) + o.inner.x; } return s; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { const o: Outer = { inner: { x: p.x, y: p.y }, k: 1. }; return vec4(run(o, i32(p.x))); }`);
    const wgsl = fnText(r.wgsl!, 'fn run(');
    expect(wgsl).toMatch(/var _i\w+: Inner = \(\*o\)\.inner;/);
    expect(wgsl.match(/: Inner = /g)).toHaveLength(1);
    const glsl = fnText(r.glsl!.fragment!, 'float run_fs_o(');
    expect(glsl.match(/Inner _i\w+ = fs_o\.inner;/g)).toHaveLength(1);
    same(r.module, 'run', { inner: { x: 2, y: 3 }, k: 1 }, 4);
  });

  it('reads the place after another argument wrote a field of it', () => {
    const r = compiled(`"use typeshade";
interface Inner { x: f32; y: f32; }
class Acc { inner: Inner; n: f32;
  grow(): f32 { this.inner.x = this.inner.x + 1.; return this.inner.x; }
}
function dot2(v: Inner, w: f32): f32 { return v.x * v.y + v.x * w + v.y; }
function run(a: Acc, n: i32): f32 { let acc = a; let s = 0.; for (let i = 0; i < n; i++) { s += dot2(acc.inner, acc.grow()); } return s; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { const a = new Acc(); a.inner = { x: p.x, y: p.y }; return vec4(run(a, i32(p.x))); }`);
    expect(fnText(r.wgsl!, 'fn run(')).not.toMatch(/: Inner = /);
    expect(fnText(r.glsl!.fragment!, 'float run_fs_a(')).not.toMatch(/Inner _\w+ = /);
    same(r.module, 'run', { inner: { x: 2, y: 3 }, n: 0 }, 4);
    expect(compileModule(r.module).fns.run!({ inner: { x: 2, y: 3 }, n: 0 }, 4)).toBe(152);
  });

  it('keeps a copy when another argument puts a new object in the place', () => {
    const r = compiled(`"use typeshade";
interface Inner { x: f32; y: f32; }
class Acc { inner: Inner; n: f32;
  reset(): f32 { this.inner = { x: this.inner.x + 1., y: 1. }; return this.inner.x; }
}
function dot2(v: Inner, w: f32): f32 { return v.x * v.y + v.x * w + v.y; }
function run(a: Acc, n: i32): f32 { let acc = a; let s = 0.; for (let i = 0; i < n; i++) { s += dot2(acc.inner, acc.reset()); } return s; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { const a = new Acc(); a.inner = { x: p.x, y: p.y }; return vec4(run(a, i32(p.x))); }`);
    expect(fnText(r.wgsl!, 'fn run(')).toMatch(/var _seq\d+: Inner = \(\*a\)\.inner;/);
    expect(fnText(r.glsl!.fragment!, 'float run_fs_a(')).toMatch(/Inner _seq\d+ = fs_a\.inner;/);
    same(r.module, 'run', { inner: { x: 2, y: 3 }, n: 0 }, 4);
    expect(compileModule(r.module).fns.run!({ inner: { x: 2, y: 3 }, n: 0 }, 4)).toBe(92);
  });

  it('keeps the copy when an index is not a plain name or literal', () => {
    const r = compiled(`"use typeshade";
interface Item { w: f32; v: vec2; }
interface Box { items: array<Item, 4>; }
function score(it: Item, k: f32): f32 { return it.w * k + it.v.x - it.v.y + it.w; }
function sum(b: Box, n: i32): f32 { let s = 0.; for (let i = 0; i < n; i++) { s += score(b.items[(i + 1) & 3], f32(i)); } return s; }
@fragment export function fs(p: builtin<"position">): location<0, vec4> { const b: Box = { items: array({ w: 1., v: p.xy }, { w: 2., v: p.yx }, { w: 3., v: p.xy }, { w: 4., v: p.yx }) }; return vec4(sum(b, i32(p.x))); }`);
    const glsl = fnText(r.glsl!.fragment!, 'float sum_fs_b(');
    expect(glsl).toMatch(/Item _i\w+ = fs_b\.items\[\(\(i \+ 1\) & 3\)\];/);
    const box = { items: [1, 2, 3, 4].map((w) => ({ w, v: [w * 0.5, -w] })) };
    same(r.module, 'sum', box, 6);
  });
});
