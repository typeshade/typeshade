// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 3.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const HEADER = '"use typeshade";\n';
const VERTEX = `interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): VO { return { pos: vec4(i, 0., 0., 1.), v: i }; }
`;

const declaredTwice = (text: string): string[] => {
  const names = [
    ...text.matchAll(/^(?:const |layout\(.*?\) |flat )*(?:in |out )?\w+ (\w+)(?: =.*)?;$/gmu),
  ];
  const seen = new Set<string>();
  return names.flatMap((m) => (seen.delete(m[1]!) || !seen.add(m[1]!) ? [m[1]!] : []));
};

describe('an entry interface name and a module name (#2025)', () => {
  it('a fragment parameter named like a module variable: the input is respelled, the body reads it', () => {
    const { result } = bothTake(`${HEADER}let v: f32 = 2.;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('var<private> v: f32 = 2.0;');
    expect(result.wgsl).toContain('fn fs(@location(0) v: f32) -> @location(0) vec4<f32> {');
    expect(result.wgsl).toContain('return vec4<f32>(v, 0.0, 0.0, 1.0);');
    const { vertex, fragment } = result.glsl!;
    expect(fragment).toContain('float v = 2.0;\nin float v_;');
    expect(fragment).toContain('_ret = vec4(v_, 0.0, 0.0, 1.0);');
    expect(vertex).toContain('out float v_;');
    expect(vertex).toContain('v_ = i;');
    expect(declaredTwice(fragment)).toEqual([]);
    expect(declaredTwice(vertex)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual([5, 0, 0, 1]);
  });

  it('a helper keeps reading the module variable that the input is respelled away from', () => {
    const { result } = bothTake(`${HEADER}let v: f32 = 2.;
function twice(): f32 { return v * 2.; }
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v + twice(), 0., 0., 1.); }
`);
    expect(result.glsl!.fragment).toContain('return (v * 2.0);');
    expect(result.glsl!.fragment).toContain('_ret = vec4((v_ + twice()), 0.0, 0.0, 1.0);');
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual([9, 0, 0, 1]);
  });

  it('a module const of the name of the input', () => {
    const { result } = bothTake(`${HEADER}const v: f32 = 2.;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    expect(result.glsl!.fragment).toContain('const float v = 2.0;\nin float v_;');
    expect(result.glsl!.fragment).toContain('_ret = vec4(v_, 0.0, 0.0, 1.0);');
    expect(result.eval('fs', [5])).toEqual([5, 0, 0, 1]);
  });

  it('a struct parameter whose field has the name: the flattened input is respelled', () => {
    const { result } = bothTake(`${HEADER}let v: f32 = 2.;
${VERTEX}interface FI { v: location<0, f32>; }
@fragment export function fs(i: FI): vec4 { return vec4(i.v + v, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('var<private> v: f32 = 2.0;');
    expect(result.glsl!.fragment).toContain('in float v_;');
    expect(result.glsl!.fragment).toContain('_ret = vec4((v_ + v), 0.0, 0.0, 1.0);');
    expect(result.glsl!.vertex).toContain('out float v_;');
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [{ v: 5 }])).toEqual([7, 0, 0, 1]);
  });

  it('a vertex output field named like a module variable, and the input that matches it', () => {
    const { result } = bothTake(`${HEADER}let w: f32 = 2.;
interface WO { pos: builtin<"position">; w: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): WO { return { pos: vec4(i + w, 0., 0., 1.), w: i }; }
@fragment export function fs(w: location<0, f32>): vec4 { return vec4(w, 0., 0., 1.); }
`);
    expect(result.glsl!.vertex).toContain('float w = 2.0;');
    expect(result.glsl!.vertex).toContain('out float w_;');
    expect(result.glsl!.vertex).toContain('gl_Position = vec4((i + w), 0.0, 0.0, 1.0);');
    expect(result.glsl!.fragment).toContain('in float w_;');
    expect(declaredTwice(result.glsl!.vertex)).toEqual([]);
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual([5, 0, 0, 1]);
  });

  it('a vertex input whose `a_` spelling is a module variable', () => {
    const { result } = bothTake(`${HEADER}let a_v: f32 = 1.;
interface WO { pos: builtin<"position">; w: location<0, f32>; }
@vertex export function vs(v: location<0, f32>): WO { return { pos: vec4(v + a_v, 0., 0., 1.), w: v }; }
@fragment export function fs(w: location<0, f32>): vec4 { return vec4(w, 0., 0., 1.); }
`);
    expect(result.glsl!.vertex).toContain('float a_v = 1.0;');
    expect(result.glsl!.vertex).toContain('in float a_v_;');
    expect(result.glsl!.vertex).toContain('gl_Position = vec4((v_ + a_v), 0.0, 0.0, 1.0);');
    expect(declaredTwice(result.glsl!.vertex)).toEqual([]);
  });

  it('a fragment output field named like a module variable', () => {
    const { result } = bothTake(`${HEADER}let v: f32 = 2.;
interface UO { pos: builtin<"position">; u: location<0, f32>; }
interface FO { v: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): UO { return { pos: vec4(i, 0., 0., 1.), u: i }; }
@fragment export function fs(u: location<0, f32>): FO { return { v: u + v }; }
`);
    expect(result.glsl!.fragment).toContain('layout(location = 0) out float v_;');
    expect(result.glsl!.fragment).toContain('v_ = (u + v);');
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual({ v: 7 });
  });

  it('a module variable named like the fragment output the writer declares', () => {
    const { result } = bothTake(`${HEADER}let _ret: f32 = 2.;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v + _ret, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('var<private> _ret: f32 = 2.0;');
    expect(result.glsl!.fragment).toContain('float _ret_ = 2.0;');
    expect(result.glsl!.fragment).toContain('layout(location = 0) out vec4 _ret;');
    expect(result.glsl!.fragment).toContain('_ret = vec4((v + _ret_), 0.0, 0.0, 1.0);');
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual([7, 0, 0, 1]);
  });

  it('a varying named like the fragment output the writer declares', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; _ret: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): VO { return { pos: vec4(i, 0., 0., 1.), _ret: i }; }
@fragment export function fs(_ret: location<0, f32>): vec4 { return vec4(_ret, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) _ret: f32) -> @location(0) vec4<f32> {');
    expect(result.glsl!.vertex).toContain('out float _ret_;');
    expect(result.glsl!.vertex).toContain('_ret_ = i;');
    expect(result.glsl!.fragment).toContain('in float _ret_;');
    expect(result.glsl!.fragment).toContain('layout(location = 0) out vec4 _ret;');
    expect(result.glsl!.fragment).toContain('_ret = vec4(_ret_, 0.0, 0.0, 1.0);');
    expect(declaredTwice(result.glsl!.vertex)).toEqual([]);
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual([5, 0, 0, 1]);
  });

  it('a fragment output field named like the fragment input: the output takes a spelling of its own', () => {
    const { result } = bothTake(`${HEADER}${VERTEX}interface FO { v: location<0, vec4>; }
@fragment export function fs(v: location<0, f32>): FO { return { v: vec4(v, 0., 0., 1.) }; }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) v: f32) -> FO {');
    const { vertex, fragment } = result.glsl!;
    expect(fragment).toContain('in float v;');
    expect(fragment).toContain('layout(location = 0) out vec4 v_out;');
    expect(fragment).toContain('v_out = vec4(v, 0.0, 0.0, 1.0);');
    expect(vertex).toContain('out float v;');
    expect(declaredTwice(fragment)).toEqual([]);
    expect(declaredTwice(vertex)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual({ v: [5, 0, 0, 1] });
  });

  it('the same clash with a module variable of that name beside them', () => {
    const { result } = bothTake(`${HEADER}let v: f32 = 2.;
${VERTEX}interface FO { v: location<0, vec4>; }
@fragment export function fs(v: location<0, f32>): FO { return { v: vec4(v, 0., 0., 1.) }; }
`);
    const { vertex, fragment } = result.glsl!;
    expect(fragment).toContain('float v = 2.0;');
    expect(fragment).toContain('in float v_;');
    expect(fragment).toContain('layout(location = 0) out vec4 v_out;');
    expect(fragment).toContain('v_out = vec4(v_, 0.0, 0.0, 1.0);');
    expect(vertex).toContain('out float v_;');
    expect(declaredTwice(fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual({ v: [5, 0, 0, 1] });
  });

  it('a fragment output fresh spelling that another name already holds', () => {
    const { result } = bothTake(`${HEADER}let v_out: f32 = 3.;
${VERTEX}interface FO { v: location<0, vec4>; }
@fragment export function fs(v: location<0, f32>): FO { return { v: vec4(v, v_out, 0., 1.) }; }
`);
    const { fragment } = result.glsl!;
    expect(fragment).toContain('float v_out = 3.0;');
    expect(fragment).toContain('layout(location = 0) out vec4 v_out0;');
    expect(declaredTwice(fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual({ v: [5, 3, 0, 1] });
  });

  it('the output spelling avoids the name of a struct type and of a uniform block type', () => {
    const { result } = bothTake(`${HEADER}interface v_out { x: f32 }
const K: v_out = { x: 1. };
declare const u: uniform<v_out>;
${VERTEX}interface FO { v: location<0, vec4>; }
@fragment export function fs(v: location<0, f32>): FO { return { v: vec4(v + K.x + u.x, 0., 0., 1.) }; }
`);
    const { fragment } = result.glsl!;
    expect(fragment).toContain('struct v_out {');
    expect(fragment).toContain('layout(std140) uniform u_block_ {\n  v_out u;\n};');
    expect(fragment).toContain('layout(location = 0) out vec4 v_out0;');
    expect(fragment).toContain('v_out0 = vec4(');
    expect(declaredTwice(fragment)).toEqual([]);
  });

  it('a multi-exit entry whose output is spelled _out keeps a temporary of its own', () => {
    const { result } =
      bothTake(`${HEADER}interface UV { pos: builtin<"position">; _: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): UV { return { pos: vec4(i, 0., 0., 1.), _: i }; }
interface FO { _: location<0, vec4>; }
@fragment export function fs(_: location<0, f32>): FO {
  if (_ > 1.) { return { _: vec4(1.) }; }
  return { _: vec4(_, 0., 0., 1.) };
}
`);
    const { fragment } = result.glsl!;
    expect(fragment).toContain('layout(location = 0) out vec4 _out;');
    expect(fragment).not.toMatch(/FO _out\b/);
    expect(declaredTwice(fragment)).toEqual([]);
    expect(result.eval('fs', [5])).toEqual({ _: [1, 1, 1, 1] });
  });

  it('a fragment output named like an entry function keeps its name', () => {
    const { result } = bothTake(`${HEADER}${VERTEX}interface FO { fs: location<0, vec4>; }
@fragment export function fs(v: location<0, f32>): FO { return { fs: vec4(v, 0., 0., 1.) }; }
`);
    const { fragment } = result.glsl!;
    expect(fragment).toContain('layout(location = 0) out vec4 fs;');
    expect(fragment).toContain('fs = vec4(v, 0.0, 0.0, 1.0);');
    expect(fragment).not.toContain('fs_out');
    expect(result.wgsl).toContain('fn fs(@location(0) v: f32) -> FO {');
    expect(result.eval('fs', [5])).toEqual({ fs: [5, 0, 0, 1] });
  });

  it('a program with no such name keeps the names it had', () => {
    const { result } = bothTake(`${HEADER}let k: f32 = 2.;
${VERTEX}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v + k, 0., 0., 1.); }
`);
    expect(result.glsl!.fragment).toContain('in float v;');
    expect(result.glsl!.fragment).toContain('_ret = vec4((v + k), 0.0, 0.0, 1.0);');
    expect(result.glsl!.vertex).toContain('out float v;');
  });
});
