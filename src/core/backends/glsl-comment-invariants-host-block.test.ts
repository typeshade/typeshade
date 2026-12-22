import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from './glsl.js';
import {
  Let,
  fn,
  module,
  vec4,
  vec2fT,
  vec4fT,
  f32T,
  mat4x4fT,
  transformMat4,
} from '../ir/index.js';
import { builtin, hostBlock, ioStruct } from '../sot.js';
import type { ModuleDecl, ShaderType } from '../ir/index.js';

const VsOut = ioStruct('LooseVsOut', { pos: builtin('position', vec4fT) });

const members = { u_matrix: mat4x4fT, u_viewport: vec2fT, u_fade: f32T };
const block = <F extends Record<string, ShaderType>>(
  name: string,
  glsl: 'std140-block' | 'loose',
  fields: F,
  binding = 0,
) =>
  hostBlock(name, { group: 0, binding, as: `${name}_var` }, fields, {
    glsl,
    precision: 'highp',
  });

const program = (glsl: 'std140-block' | 'loose'): ModuleDecl => {
  const cam = block('CameraUniforms', glsl, members);
  const entry = fn(
    'vs_host',
    {},
    () => {
      const scaled = Let('scaled', cam.field.u_fade.mul(2.0));
      return VsOut.construct({
        pos: transformMat4(
          cam.field.u_matrix,
          vec4(cam.field.u_viewport.x, cam.field.u_viewport.y, scaled, 1.0),
        ),
      });
    },
    { stage: 'vertex' },
  );
  return module({ uses: [VsOut, cam], funcs: [entry] });
};

describe('a loose host block flattens into one default-block uniform per member', () => {
  const text = emitGlslModule(program('loose'));
  it('declares each member as a uniform of the block precision and no block', () => {
    expect(text).toContain('uniform highp mat4 u_matrix;');
    expect(text).toContain('uniform highp vec2 u_viewport;');
    expect(text).toContain('uniform highp float u_fade;');
    expect(text).not.toContain('layout(std140)');
    expect(text).not.toContain('struct CameraUniforms');
    expect(text).not.toContain('CameraUniforms_var');
  });
  it('rewrites each read of block.field to the bare uniform', () => {
    expect(text).toContain('float scaled = (u_fade * 2.0);');
    expect(text).toContain(
      'gl_Position = (u_matrix * vec4(u_viewport.x, u_viewport.y, scaled, 1.0));',
    );
  });
  it('keeps the std140 spelling for the other block form', () => {
    const std140 = emitGlslModule(program('std140-block'));
    expect(std140).toContain('layout(std140) uniform CameraUniforms {');
    expect(std140).not.toContain('uniform highp mat4 u_matrix;');
  });
  it('refuses two loose blocks that flatten a member of one name', () => {
    const a = block('BlockA', 'loose', { u_fade: f32T });
    const b = block('BlockB', 'loose', { u_fade: f32T }, 1);
    const entry = fn(
      'vs_two',
      {},
      () => VsOut.construct({ pos: vec4(a.field.u_fade, b.field.u_fade, 0.0, 1.0) }),
      { stage: 'vertex' },
    );
    const m = module({ uses: [VsOut, a, b], funcs: [entry] });
    expect(() => emitGlslModule(m, 'vertex')).toThrow(
      /'u_fade' is declared by both 'BlockA_var' and 'BlockB_var'/,
    );
  });
  it('refuses a read of a member the block does not have', () => {
    const struct = { kind: 'struct', name: 'B' } as const;
    const m: ModuleDecl = {
      consts: [],
      structs: [{ name: 'B', fields: [{ name: 'a', type: f32T }] }],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'blk',
          space: 'uniform',
          type: struct,
          owner: 'host',
          glsl: 'loose',
        },
      ],
      funcs: [
        {
          name: 'h',
          params: [],
          ret: f32T,
          body: [
            {
              s: 'return',
              expr: {
                op: 'member',
                type: f32T,
                base: { op: 'varref', type: struct, name: 'blk' },
                field: 'nope',
              },
            },
          ],
        },
      ],
    };
    expect(() => emitGlslModule(m)).toThrow(/loose hostBlock 'blk' has no member 'nope'/);
  });
});
