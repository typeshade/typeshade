// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { reflect } from '../../core/reflect.js';
import { bothTake } from '../../testing/both-halves.js';

const HEADER = '"use typeshade";\n';
const STRUCT = `interface P { a: f32; b: f32; }
const O: P = { a: sqrt(-1.), b: 3. };
`;
const VERTEX = (
  field: string,
): string => `interface VO { pos: builtin<"position">; ${field}: location<0, f32>; }
@vertex export function vs(i: location<0, f32>): VO { return { pos: vec4(i, 0., 0., 1.), ${field}: i }; }
`;
const constructs = (text: string): string[] => [...text.matchAll(/\b(P)\(/gu)].map((m) => m[1]!);
const declaredTwice = (text: string): string[] => {
  const seen = new Set<string>();
  return [...text.matchAll(/^(?:layout\(.*?\) |flat )*(?:in |out )\w+ (\w+);$/gmu)].flatMap((m) =>
    seen.delete(m[1]!) || !seen.add(m[1]!) ? [m[1]!] : [],
  );
};

describe('an entry parameter named like a struct the entry builds (#2053)', () => {
  it('a fragment parameter: WGSL respells it inside the function, GLSL keeps the varying link', () => {
    const { result } =
      bothTake(`${HEADER}${STRUCT}${VERTEX('P')}@fragment export function fs(P: location<0, f32>): vec4 { return vec4(P + O.a, O.b, 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) P_: f32) -> @location(0) vec4<f32> {');
    expect(result.wgsl).toContain('var _k_O: P = P(sqrt(_c2), 3.0);');
    expect(result.wgsl).toContain('return vec4<f32>((P_ + _k_O.a), _k_O.b, 0.0, 1.0);');
    expect(result.wgsl).toContain('@location(0) P_: f32,');
    const { vertex, fragment } = result.glsl!;
    expect(vertex).toContain('out float P_;');
    expect(vertex).toContain('P_ = i;');
    expect(fragment).toContain('in float P_;');
    expect(fragment).toContain('P _k_O = P(sqrt(_c2), 3.0);');
    expect(fragment).toContain('_ret = vec4((P_ + _k_O.a), _k_O.b, 0.0, 1.0);');
    expect(declaredTwice(vertex)).toEqual([]);
    expect(declaredTwice(fragment)).toEqual([]);
    expect(constructs(result.wgsl!)).toEqual(['P']);
    expect(result.eval('fs', [5])).toEqual([Number.NaN, 3, 0, 1]);
  });

  it('a vertex parameter: the attribute, the local copy and the body take one spelling', () => {
    const { result } =
      bothTake(`${HEADER}${STRUCT}interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(P: location<0, f32>): VO { return { pos: vec4(P + O.a, O.b, 0., 1.), v: P }; }
@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('fn vs(@location(0) P_: f32) -> VO {');
    expect(result.wgsl).toContain('return VO(vec4<f32>((P_ + _k_O.a), _k_O.b, 0.0, 1.0), P_);');
    const { vertex } = result.glsl!;
    expect(vertex).toContain('layout(location = 0) in float a_P_;');
    expect(vertex).toContain('float P_ = a_P_;');
    expect(vertex).toContain('P _k_O = P(sqrt(_c2), 3.0);');
    expect(vertex).toContain('gl_Position = vec4((P_ + _k_O.a), _k_O.b, 0.0, 1.0);');
    expect(result.eval('vs', [5])).toEqual({ pos: [Number.NaN, 3, 0, 1], v: 5 });
  });

  it('a vertex builtin parameter', () => {
    const { result } =
      bothTake(`${HEADER}${STRUCT}interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(P: builtin<"vertex_index">): VO { return { pos: vec4(f32(P) + O.a, O.b, 0., 1.), v: 1. }; }
@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('fn vs(@builtin(vertex_index) P_: u32) -> VO {');
    expect(result.glsl!.vertex).toContain('P _k_O = P(sqrt(_c2), 3.0);');
    expect(result.glsl!.vertex).toContain('float _c2 = (-1.0);');
    expect(result.glsl!.vertex).not.toMatch(/\b(?:int|uint|float) P\b/u);
  });

  it('a compute parameter', () => {
    const { result } =
      bothTake(`${HEADER}${STRUCT}declare const out: storage<array<f32>, "read_write">;
@compute([1]) export function cs(P: builtin<"global_invocation_id">): void { out[P.x] = O.a + O.b; }
`);
    expect(result.wgsl).toContain('fn cs(@builtin(global_invocation_id) P_: vec3<u32>) {');
    expect(result.wgsl).toContain('out[P_.x] = (_k_O.a + _k_O.b);');
    expect(result.wgsl).toContain('var _k_O: P = P(sqrt(_c2), 3.0);');
  });

  it('a struct-typed parameter named like the struct', () => {
    const { result } = bothTake(`${HEADER}${STRUCT}interface FI { v: location<0, f32>; }
${VERTEX('v')}@fragment export function fs(P: FI): vec4 { return vec4(P.v + O.a, O.b, 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(P_: FI) -> @location(0) vec4<f32> {');
    expect(result.wgsl).toContain('return vec4<f32>((P_.v + _k_O.a), _k_O.b, 0.0, 1.0);');
    expect(result.glsl!.fragment).toContain('P _k_O = P(sqrt(_c2), 3.0);');
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [{ v: 5 }])).toEqual([Number.NaN, 3, 0, 1]);
  });

  it('a struct-typed parameter whose field is named like the struct', () => {
    const { result } = bothTake(`${HEADER}${STRUCT}interface FI { P: location<0, f32>; }
${VERTEX('P')}@fragment export function fs(i: FI): vec4 { return vec4(i.P + O.a, O.b, 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(i: FI) -> @location(0) vec4<f32> {');
    expect(result.glsl!.fragment).toContain('in float P_;');
    expect(result.glsl!.vertex).toContain('out float P_;');
    expect(result.glsl!.fragment).toContain('_ret = vec4((P_ + _k_O.a), _k_O.b, 0.0, 1.0);');
    expect(declaredTwice(result.glsl!.fragment)).toEqual([]);
    expect(result.eval('fs', [{ P: 5 }])).toEqual([Number.NaN, 3, 0, 1]);
  });

  it('a parameter named like a struct that a helper builds: the helper is unchanged', () => {
    const { result } = bothTake(`${HEADER}interface P { a: f32; b: f32; }
function mk(x: f32): P { return { a: x, b: 3. }; }
${VERTEX('P')}@fragment export function fs(P: location<0, f32>): vec4 { const q = mk(P); return vec4(q.a, q.b, 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) P_: f32) -> @location(0) vec4<f32> {');
    expect(result.wgsl).toContain('return vec4<f32>(P_, 3.0, 0.0, 1.0);');
    expect(result.glsl!.fragment).toContain('in float P_;');
    expect(result.eval('fs', [5])).toEqual([5, 3, 0, 1]);
  });

  it('a helper parameter and an entry parameter of that name', () => {
    const { result } = bothTake(`${HEADER}${STRUCT}function h(P: f32): f32 { return P + O.a; }
${VERTEX('P')}@fragment export function fs(P: location<0, f32>): vec4 { return vec4(h(P), O.b, 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) P_: f32) -> @location(0) vec4<f32> {');
    expect(result.glsl!.fragment).toContain('in float P_;');
    expect(result.eval('fs', [5])).toEqual([Number.NaN, 3, 0, 1]);
  });

  it('a parameter named like a helper function the entry does not call', () => {
    const { result } = bothTake(`${HEADER}function Q(x: f32): f32 { return x * 2.; }
interface Q2 { a: f32; }
${VERTEX('Q')}@fragment export function fs(Q: location<0, f32>): vec4 { return vec4(Q, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) Q_: f32) -> @location(0) vec4<f32> {');
    expect(result.eval('fs', [5])).toEqual([5, 0, 0, 1]);
  });

  it('a parameter named like a module variable keeps hiding it (Rule 3.2)', () => {
    const { result } = bothTake(`${HEADER}let K: f32 = 2.;
${VERTEX('v')}@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v + K, 0., 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) v: f32) -> @location(0) vec4<f32> {');
    expect(result.eval('fs', [5])).toEqual([7, 0, 0, 1]);
  });

  it('a parameter named like a struct that no body mentions is respelled too', () => {
    const { result } = bothTake(`${HEADER}interface P { a: f32; b: f32; }
const O: P = { a: 1., b: 3. };
${VERTEX('P')}@fragment export function fs(P: location<0, f32>): vec4 { return vec4(P + O.a, O.b, 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) P_: f32) -> @location(0) vec4<f32> {');
    expect(result.eval('fs', [5])).toEqual([6, 3, 0, 1]);
  });

  it('a program with no such name is unchanged', () => {
    const { result } =
      bothTake(`${HEADER}${STRUCT}${VERTEX('p')}@fragment export function fs(p: location<0, f32>): vec4 { return vec4(p + O.a, O.b, 0., 1.); }
`);
    expect(result.wgsl).toContain('fn fs(@location(0) p: f32) -> @location(0) vec4<f32> {');
    expect(result.glsl!.fragment).toContain('in float p;');
  });

  it('the reflection names the authored parameter and the emitted one', () => {
    const { result } =
      bothTake(`${HEADER}${STRUCT}interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(P: location<0, f32>): VO { return { pos: vec4(P + O.a, O.b, 0., 1.), v: P }; }
@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    const reflection = reflect(result.module);
    expect(reflection.entries[0]!.io.inputs.map((x) => [x.name, x.emitted])).toEqual([['P', 'P_']]);
    expect(reflection.vertex!.attributes.map((x) => [x.name, x.emitted])).toEqual([['P', 'P_']]);
  });
});
