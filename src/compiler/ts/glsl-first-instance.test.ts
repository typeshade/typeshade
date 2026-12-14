import { describe, expect, it } from 'vitest';
import { bothTake } from '../../testing/both-halves.js';

const FRAGMENT = `
interface FsOut { color: location<0, vec4>; }
@fragment
export function fs(): FsOut {
  return { color: vec4(1., 0., 0., 1.) };
}
`;

const vertexOf = (params: string, read: string): string => {
  const halves = bothTake(`"use typeshade";
interface VsOut { pos: builtin<"position">; }
@vertex
export function vs(${params}): VsOut {
  const x = ${read};
  return { pos: vec4(x, 0., 0., 1.) };
}
${FRAGMENT}`);
  expect(halves.compiler).toEqual([]);
  expect(halves.editor).toEqual([]);
  return halves.result.glsl?.vertex ?? '';
};

describe('the first instance of a draw in the GLSL ES 3.00 vertex shader', () => {
  it('declares one highp uint uniform and adds it to a u32 read of instance_index', () => {
    const vertex = vertexOf('ii: builtin<"instance_index">', 'f32(ii)');
    expect(vertex).toContain('uniform highp uint typeshade_first_instance;');
    expect(vertex).toContain('(uint(gl_InstanceID) + typeshade_first_instance)');
  });

  it('declares nothing in a vertex shader that reads vertex_index only', () => {
    const vertex = vertexOf('vi: builtin<"vertex_index">', 'f32(vi)');
    expect(vertex).not.toContain('typeshade_first_instance');
    expect(vertex).toContain('gl_VertexID');
  });

  it('declares nothing in the fragment shader', () => {
    const halves = bothTake(`"use typeshade";
interface VsOut { pos: builtin<"position">; }
@vertex
export function vs(ii: builtin<"instance_index">): VsOut {
  return { pos: vec4(f32(ii), 0., 0., 1.) };
}
${FRAGMENT}`);
    expect(halves.result.glsl?.fragment).not.toContain('typeshade_first_instance');
  });
});
