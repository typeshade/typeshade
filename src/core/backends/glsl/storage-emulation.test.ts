import { describe, expect, it } from 'bun:test';
import { emitGlslModule, type ModuleDecl, type ShaderType } from 'typeshade';
import { f32T, structT, vec4fT } from 'typeshade/core/ir';
import { bothTake } from '../../../testing/both-halves.js';
import { FsOut, varref } from '../../testing/glsl-uniform-module.js';

const FS = (value: string): string =>
  `@fragment export function fs(p: builtin<"position">): vec4 { return vec4(${value}, 0, 1); }`;

describe('glsl-es300 storage emulation of one struct (OD-11)', () => {
  it('reads a field of a named struct and of a literal, one lane each', () => {
    for (const decl of [
      'type S = { a: f32, b: vec2 };\ndeclare const st: storage<S>;',
      'declare const st: storage<{ a: f32, b: vec2 }>;',
    ]) {
      const { result } = bothTake(`"use typeshade";\n${decl}\n${FS('st.a, st.b.x')}`);
      const fragment = result.glsl?.fragment ?? '';
      expect(fragment).toContain('uniform sampler2D st;');
      expect(fragment).toContain('_sfetch(st, int(0u))');
      expect(fragment).toContain('_sfetch(st, int(2u))');
      expect(fragment).not.toContain('st.');
    }
  });

  it('reads an integer field of a struct from an unsigned texture', () => {
    const { result } = bothTake(
      `"use typeshade";\ntype S = { n: u32, a: f32 };\ndeclare const st: storage<S>;\n${FS('f32(st.n), st.a')}`,
    );
    expect(result.glsl?.fragment).toContain('uniform usampler2D st;');
  });

  it('keeps an array of structs as it was', () => {
    const { result } = bothTake(
      `"use typeshade";\ntype S = { a: f32 };\ndeclare const st: storage<S[]>;\n${FS('st[1].a, 0')}`,
    );
    expect(result.glsl?.fragment).toContain('_sfetch(st, int(1u))');
  });

  it('refuses a whole-struct read that survives to the backend', () => {
    const S = { kind: 'struct', name: 'S' } as ShaderType;
    const mod: ModuleDecl = {
      consts: [],
      structs: [{ name: 'S', fields: [{ name: 'a', type: f32T }] }, FsOut],
      bindings: [{ group: 0, binding: 0, name: 'st', space: 'storage', access: 'read', type: S }],
      funcs: [
        {
          name: 'fs',
          attrs: ['@fragment'],
          params: [],
          ret: structT('FsOut'),
          body: [
            {
              s: 'return',
              expr: {
                op: 'construct',
                type: structT('FsOut'),
                args: [{ op: 'call', type: vec4fT, fn: 'sink', args: [varref('st', S)] }],
              },
            },
          ],
        },
      ],
    };
    expect(() => emitGlslModule(mod, 'fragment')).toThrow(
      "storage struct 'st' used without a .field access",
    );
  });
});
