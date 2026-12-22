import { describe, expect, it } from 'bun:test';
import { keepBranches } from '../testing/keep-branches.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { keepVars } from '../testing/keep-vars.js';
import { bothTake } from '../../testing/both-halves.js';
import { emitGlslModule } from './glsl.js';
import { f32T, i32T, u32T, vec4fT } from '../ir/index.js';
import type { FuncDecl, ShaderType } from '../ir/index.js';

const USE = '"use typeshade"\n';
const OUT = `class Out { pos: builtin<"position">; uv: location<0, vec2> }\n`;

const stages = (source: string): { vertex: string; fragment: string } => {
  const glsl = keepBranches(keepVars(keepHelpers(() => bothTake(USE + source).result.glsl)))();
  return { vertex: glsl?.vertex ?? '', fragment: glsl?.fragment ?? '' };
};

describe('main() gathers, runs the body and scatters in one scope', () => {
  it('mints a gather local off a varying the scatter writes', () => {
    const { vertex } = stages(`class Out { pos: builtin<"position">; seg_id: location<0, u32> }
@vertex export function vs(seg_id: builtin<"instance_index">, x: location<1, f32>): Out {
  return { pos: vec4(f32(seg_id) + x, 0., 0., 1.), seg_id: seg_id }
}`);
    expect(vertex).toContain('uint seg_id_in = (uint(gl_InstanceID) + typeshade_first_instance);');
    expect(vertex).toContain('float x = a_x;');
    expect(vertex).toContain('seg_id = seg_id_in;');
    expect(vertex).toContain('flat out uint seg_id;');
    expect(vertex).toContain('layout(location = 1) in float a_x;');
  });
  it('keeps two minted locals apart', () => {
    const { vertex } = stages(`class Out { pos: builtin<"position">; seg_id: location<0, u32> }
@vertex export function vs(seg_id: builtin<"instance_index">, seg_id_in: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(seg_id) + f32(seg_id_in), 0., 0., 1.), seg_id: seg_id }
}`);
    expect(vertex).toContain('uint seg_id_in = (uint(gl_InstanceID) + typeshade_first_instance);');
    expect(vertex).toContain('uint seg_id_in_in = uint(gl_VertexID);');
  });
  it('binds no local to itself when a fragment input keeps its field name', () => {
    const { fragment } = stages(`${OUT}@vertex export function vs(i: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(i)), uv: vec2(0.) }
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(uv, 0., 1.) }`);
    expect(fragment).not.toContain('vec2 uv = uv;');
    expect(fragment).toContain('layout(location = 0) out vec4 _ret;');
    expect(fragment).toContain('_ret = vec4(uv, 0.0, 1.0);');
  });
  it('reads the field of a struct input straight from its varying', () => {
    const { fragment } = stages(`${OUT}@vertex export function vs(i: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(i)), uv: vec2(0.) }
}
@fragment export function fs(v: Out): vec4 { return vec4(v.uv, 0., 1.) }`);
    expect(fragment).not.toContain('struct Out');
    expect(fragment).not.toContain('Out v;');
    expect(fragment).toContain('_ret = vec4(uv, 0.0, 1.0);');
  });
  it('gathers a struct input that a helper takes whole, or that nothing reads', () => {
    const whole = stages(`class In { uv: location<0, vec2>; w: location<1, f32> }
function helper(i: In): f32 { return i.w }
@fragment export function fs(i: In): vec4 { return vec4(helper(i)) }`);
    expect(whole.fragment).toContain('In i;');
    expect(whole.fragment).toContain('i.uv = uv;');
    const unused = stages(`class In { uv: location<0, vec2>; w: location<1, f32> }
@fragment export function fs(i: In, j: location<2, f32>): vec4 { return vec4(j) }`);
    expect(unused.fragment).toContain('In i;');
  });
  it('scatters a constructed return field by field, without building the struct', () => {
    const { vertex } =
      stages(`class Out { pos: builtin<"position">; uv: location<0, vec2>; w: location<1, f32> }
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  const x = f32(vi)
  return { pos: vec4(x, 0., 0., 1.), w: x * 2., uv: vec2(x, 0.) }
}`);
    expect(vertex).toContain(
      'gl_Position = vec4(x, 0.0, 0.0, 1.0);\n  uv = vec2(x, 0.0);\n  w = (x * 2.0);',
    );
    expect(vertex).not.toContain('_out');
  });
  it('scatters a returned variable by name, without a copy of it', () => {
    const { vertex } = stages(`${OUT}@vertex export function vs(vi: builtin<"vertex_index">): Out {
  let o: Out = { pos: vec4(f32(vi), 0., 0., 1.), uv: vec2(0.) }
  o.uv = o.uv * 2.
  return o
}`);
    expect(vertex).toContain('gl_Position = o.pos;\n  uv = o.uv;');
    expect(vertex).not.toContain('_out');
  });
  it('names the copy of a returned value off a body local called _out', () => {
    const { vertex } =
      stages(`${OUT}function make(o: vec2): Out { return { pos: vec4(o, 0., 1.), uv: o } }
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  const _out = vec2(f32(vi), 0.)
  return make(_out)
}`);
    expect(vertex).toContain('Out _out0 = make(_out);');
    expect(vertex).toContain('uv = _out0.uv;');
  });
  it('keeps the _impl wrapper and the plain _out for an early return', () => {
    const { vertex } = stages(`${OUT}@vertex export function vs(vi: builtin<"vertex_index">): Out {
  const _out = vec2(f32(vi), 0.)
  if (_out.x > 3.) { return { pos: vec4(0.), uv: _out } }
  return { pos: vec4(_out, 0., 1.), uv: _out }
}`);
    expect(vertex).toContain('Out vs_impl(uint vi) {');
    expect(vertex).toContain('Out _out = vs_impl(uint(gl_VertexID));');
  });
  it('emits nothing for the value of a void entry', () => {
    const { fragment } = stages(`@fragment export function fs(uv: location<0, vec2>): void {
}`);
    expect(fragment).not.toContain('undefined');
  });
});

describe('a minted name stays off every name the entry already uses', () => {
  it('keeps a gather local off an input varying of the stage', () => {
    const { vertex } = stages(`class Out { pos: builtin<"position">; uv: location<0, vec2> }
@vertex export function vs(x: location<1, f32>, a_x: builtin<"instance_index">): Out {
  return { pos: vec4(x + f32(a_x)), uv: vec2(0.) }
}`);
    expect(vertex).toContain('layout(location = 1) in float a_x;');
    expect(vertex).toContain('uint a_x_in = (uint(gl_InstanceID) + typeshade_first_instance);');
  });
  it('keeps the wrapper of an early return off a param and a nested local of its own name', () => {
    const param =
      stages(`@fragment export function fs(uv: location<0, vec2>, fs_impl: builtin<"front_facing">): vec4 {
  if (uv.x > 0.5) { return vec4(1.) }
  return vec4(uv, f32(fs_impl), 1.)
}`);
    expect(param.fragment).toContain('vec4 fs_impl0(vec2 uv, bool fs_impl) {');
    const local = stages(`@fragment export function fs(uv: location<0, vec2>): vec4 {
  if (uv.x > 0.5) {
    const fs_impl = uv * 2.
    return vec4(fs_impl, 0., 1.)
  }
  return vec4(uv, 0., 1.)
}`);
    expect(local.fragment).toContain('vec4 fs_impl0(vec2 uv) {');
  });
  it('gathers a struct input under the minted name, reading its builtin field', () => {
    const { vertex } = stages(`class In { vid: builtin<"vertex_index">; x: location<0, f32> }
class Out { pos: builtin<"position">; seg_id: location<0, u32> }
function helper(i: In): f32 { return f32(i.vid) + i.x }
@vertex export function vs(seg_id: In): Out {
  return { pos: vec4(helper(seg_id)), seg_id: 1 }
}`);
    expect(vertex).toContain('In seg_id_in;');
    expect(vertex).toContain('seg_id_in.vid = uint(gl_VertexID);');
    expect(vertex).toContain('seg_id_in.x = a_x;');
  });
});

describe('the stage IO of an entry', () => {
  it('writes invariant gl_Position for a vertex position and for no fragment input', () => {
    const { vertex, fragment } =
      stages(`class Out { pos: builtin<"position", { invariant: true }>; uv: location<0, vec2> }
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(vi), 0., 0., 1.), uv: vec2(0.) }
}
@fragment export function fs(p: builtin<"position", { invariant: true }>): vec4 { return p }`);
    expect(vertex).toContain('invariant gl_Position;');
    expect(fragment).not.toContain('invariant');
  });
  it('writes gl_Position for a bare builtin return and links nothing', () => {
    const { vertex } =
      stages(`@vertex export function vs(vi: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(vi), 0., 0., 1.)
}`);
    expect(vertex).toContain('gl_Position = vec4(float(vi), 0.0, 0.0, 1.0);');
    expect(vertex).not.toContain('_ret');
  });
  it('spells the builtins an entry reads', () => {
    const { vertex, fragment } =
      stages(`${OUT}@vertex export function vs(vi: builtin<"instance_index">): Out {
  return { pos: vec4(f32(vi), 0., 0., 1.), uv: vec2(0.) }
}
@fragment export function fs(ff: builtin<"front_facing">, uv: location<0, vec2>): vec4 {
  return vec4(uv, f32(ff), 1.)
}`);
    expect(vertex).toContain('uint vi = (uint(gl_InstanceID) + typeshade_first_instance);');
    expect(fragment).toContain('bool ff = gl_FrontFacing;');
  });
  it('writes a depth output to gl_FragDepth', () => {
    const { fragment } =
      stages(`class FOut { color: location<0, vec4>; depth: builtin<"frag_depth"> }
@fragment export function fs(uv: location<0, vec2>): FOut {
  return { color: vec4(uv, 0., 1.), depth: 0.5 }
}`);
    expect(fragment).toContain('gl_FragDepth = 0.5;');
  });
  it('refuses linear interpolation, which ES 3.00 lacks', () => {
    const source = `${USE}class Out { pos: builtin<"position">; u: location<0, f32, { interpolate: "linear" }> }
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(vi), 0., 0., 1.), u: 1. }
}`;
    expect(() => bothTake(source)).toThrow(/@interpolate\("linear"\) is not supported yet/);
  });
  it('reads a subgroup builtin as a constant of a subgroup of one', () => {
    const { fragment } =
      stages(`@fragment export function fs(s: builtin<"subgroup_invocation_id">, z: builtin<"subgroup_size">): vec4 {
  return vec4(f32(s), f32(z), 0., 1.)
}`);
    expect(fragment).toContain('uint s = 0u;');
    expect(fragment).toContain('uint z = 1u;');
  });
  it('spells the interpolation of a varying on both sides and flat for an integer', () => {
    const { vertex, fragment } =
      stages(`class Out { pos: builtin<"position">; i: location<0, i32>; f: location<1, f32, { interpolate: "flat" }>; c: location<2, f32, { interpolate: ["perspective", "centroid"] }>; s: location<3, f32>; l: location<4, f32, { interpolate: ["perspective", "center"] }> }
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(0.), i: 1, f: 1., c: 2., s: 3., l: 1. }
}
@fragment export function fs(o: Out): vec4 { return vec4(f32(o.i) + o.f + o.c + o.s + o.l) }`);
    const lines = [
      'flat out int i;',
      'flat out float f;',
      'smooth centroid out float c;',
      'out float s;',
      'smooth out float l;',
    ];
    for (const line of lines) expect(vertex).toContain(line);
    for (const line of lines) expect(fragment).toContain(line.replace(/(^|\s)out /u, '$1in '));
  });
  it('refuses per-sample interpolation, which ES 3.00 lacks', () => {
    const source = `${USE}class Out { pos: builtin<"position">; u: location<0, f32, { interpolate: ["perspective", "sample"] }> }
@vertex export function vs(vi: builtin<"vertex_index">): Out {
  return { pos: vec4(f32(vi), 0., 0., 1.), u: 1. }
}`;
    expect(() => bothTake(source)).toThrow(/@interpolate\(\.\.\., "sample"\) is not supported yet/);
  });
});

describe('a vertex index or instance index is cast to the scalar the entry declares', () => {
  const entry = (type: ShaderType): FuncDecl => ({
    name: 'vs',
    stage: 'vertex',
    params: [{ name: 'vi', type, builtin: 'vertex_index' }],
    ret: vec4fT,
    retAttr: '@builtin(position)',
    body: [
      {
        s: 'return',
        expr: {
          op: 'construct',
          type: vec4fT,
          args: [{ op: 'call', type: f32T, fn: 'f32', args: [{ op: 'varref', type, name: 'vi' }] }],
        },
      },
    ],
  });
  const vertexOf = (type: ShaderType): string =>
    emitGlslModule({ consts: [], structs: [], bindings: [], funcs: [entry(type)] }, 'vertex');
  it('leaves a declared i32 uncast, which is what gl_VertexID is', () => {
    expect(vertexOf(i32T)).toContain('int vi = gl_VertexID;');
  });
  it('casts a declared u32 and a declared f32', () => {
    expect(vertexOf(u32T)).toContain('uint vi = uint(gl_VertexID);');
    expect(vertexOf(f32T)).toContain('float vi = float(gl_VertexID);');
  });
});
