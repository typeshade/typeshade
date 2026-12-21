import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const SOURCE = `"use typeshade";
type Tint = vec4;
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
declare const tex: texture_2d<f32>;
@vertex
export function vs(vi: builtin<"vertex_index">, ii: builtin<"instance_index">): VsOut {
  const x = f32(vi) + f32(ii);
  return { pos: vec4(x, 0., 0., 1.), uv: vec2(0., 0.) };
}
interface FsOut {
  color: location<0, vec4>;
  depth: builtin<"frag_depth">;
}
@fragment
export function fs(v: VsOut, ff: builtin<"front_facing">): FsOut {
  const t: Tint = textureLoad(tex, vec2i(1, 2) + vec2i(1, 0), 0);
  const on = bool(v.uv.x);
  const d = dpdxFine(v.uv.x) + dpdyCoarse(v.uv.y);
  return { color: vec4(t.x, d, ff ? 1. : 0., on ? 1. : 0.), depth: 0.5 };
}
`;

describe('the GLSL ES 3.00 spelling of each built-in a draw reads or writes on WebGL2', () => {
  const halves = bothTake(SOURCE);
  const vertex = halves.result.glsl?.vertex ?? '';
  const fragment = halves.result.glsl?.fragment ?? '';

  it('both halves take the module, and the GLSL writer emits both stages', () => {
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    expect(vertex).toContain('#version 300 es');
    expect(fragment).toContain('#version 300 es');
  });

  it('instance_index is gl_InstanceID plus the first instance, as a u32', () => {
    expect(vertex).toContain('uint ii = (uint(gl_InstanceID) + typeshade_first_instance);');
  });

  it('front_facing is gl_FrontFacing', () => {
    expect(fragment).toContain('bool ff = gl_FrontFacing;');
  });

  it('frag_depth is written to gl_FragDepth', () => {
    expect(fragment).toContain('gl_FragDepth = 0.5;');
  });

  it('dpdxFine and dpdyCoarse are dFdx and dFdy, the one precision GLSL ES 3.00 has', () => {
    expect(fragment).toContain('(dFdx(uv.x) + dFdy(uv.y))');
  });

  it('bool() of an f32 is a comparison with zero, as WGSL defines the conversion', () => {
    expect(fragment).toContain('bool on = (uv.x != 0.0);');
  });

  it('a plain type alias is the type it names', () => {
    expect(fragment).toContain('vec4 t = ');
    expect(fragment).not.toContain('Tint');
  });

  it('textureLoad at a coordinate plus an offset is texelFetch at the sum, the portable texelFetchOffset', () => {
    expect(fragment).toContain('texelFetch(tex, (ivec2(1, 2) + ivec2(1, 0)), int(0u))');
  });
});
