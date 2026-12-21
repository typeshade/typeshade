import { describe, expect, it } from 'bun:test';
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

  it('declares the uniform and adds it to an instance_index that arrives as a field of a struct input', () => {
    const halves = bothTake(`"use typeshade";
interface VsIn { ii: builtin<"instance_index">; }
interface VsOut { pos: builtin<"position">; }
@vertex
export function vs(input: VsIn): VsOut {
  return { pos: vec4(f32(input.ii), 0., 0., 1.) };
}
${FRAGMENT}`);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    const vertex = halves.result.glsl?.vertex ?? '';
    expect(vertex).toContain('uniform highp uint typeshade_first_instance;');
    expect(vertex).toContain('(uint(gl_InstanceID) + typeshade_first_instance)');
  });

  it.each([
    ['a module const', 'const typeshade_first_instance = 2.;', 'typeshade_first_instance'],
    [
      'a helper function',
      `function typeshade_first_instance(x: f32): f32 {
  let r = x;
  for (let k = 0; k < 3; k++) { r = r * x + 1.; }
  return r;
}`,
      'typeshade_first_instance(f32(ii))',
    ],
    ['a local', '', 'typeshade_first_instance'],
  ])('gives %s spelled typeshade_first_instance a fresh spelling', (_name, module, read) => {
    const local = module === '' ? 'const typeshade_first_instance = f32(ii) * 3.;' : '';
    const halves = bothTake(`"use typeshade";
${module}
interface VsOut { pos: builtin<"position">; }
@vertex
export function vs(ii: builtin<"instance_index">): VsOut {
  ${local}
  return { pos: vec4(f32(ii) + ${read}, 0., 0., 1.) };
}
${FRAGMENT}`);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    const vertex = halves.result.glsl?.vertex ?? '';
    expect(vertex.match(/uniform highp uint typeshade_first_instance;/g)).toHaveLength(1);
    expect(vertex).toContain('typeshade_first_instance_');
    expect(vertex).toContain('(uint(gl_InstanceID) + typeshade_first_instance)');
  });

  it('emits this vertex shader for a program that reads instance_index', () => {
    expect(vertexOf('ii: builtin<"instance_index">', 'f32(ii)')).toMatchInlineSnapshot(`
      "#version 300 es
      precision highp float;
      precision highp int;

      uniform highp uint typeshade_first_instance;

      void main() {
        uint ii = (uint(gl_InstanceID) + typeshade_first_instance);
        float x = float(ii);
        gl_Position = vec4(x, 0.0, 0.0, 1.0);
      }
      "
    `);
  });
});
