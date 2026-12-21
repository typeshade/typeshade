// Verifies: Rule 10.3 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { emitGlslModule, wgslLayout, type ShaderType, type ModuleDecl } from 'typeshade';
import { vec4fT, u32T, structT } from 'typeshade/core/ir';
import { Uniforms, param, fld, module } from '../testing/glsl-uniform-module.js';
import { storageOf } from '../testing/glsl-storage-fixtures.js';

describe('glsl-es300 — std140 UBO from the reflection engine', () => {
  it('emits a layout(std140) uniform block whose field order matches wgslLayout offsets', () => {
    const glsl = emitGlslModule(module, 'vertex');
    expect(glsl.startsWith('#version 300 es')).toBe(true);
    expect(glsl).toContain('precision highp float;');

    expect(glsl).toMatch(
      /struct Uniforms \{[\s\S]*layout\(std140\) uniform u_block_ \{\s*Uniforms u;\s*\};/,
    );
    const block = glsl.slice(glsl.indexOf('struct Uniforms'), glsl.indexOf('};'));
    expect(block.indexOf('mat4 mvp;')).toBeGreaterThan(-1);
    expect(block.indexOf('vec4 viewport;')).toBeGreaterThan(block.indexOf('mat4 mvp;'));
    expect(block.indexOf('float fade;')).toBeGreaterThan(block.indexOf('vec4 viewport;'));
    expect(block.indexOf('vec3 origin;')).toBeGreaterThan(block.indexOf('float fade;'));

    const L = wgslLayout(Uniforms, 'std140');
    expect(Object.fromEntries(L.fields.map((f) => [f.name, f.offset]))).toEqual({
      mvp: 0,
      viewport: 64,
      fade: 80,
      origin: 96,
    });
    expect(L.size).toBe(112);
  });

  it('declares a uniform struct once, beside a block of another name (change 0178)', () => {
    const glsl = emitGlslModule(module, 'vertex');
    expect(glsl.match(/struct Uniforms \{/g)).toHaveLength(1);
    expect(glsl).not.toContain('uniform Uniforms {');
  });
});

describe('glsl-es300 — @vertex / @fragment entry-IO lowering', () => {
  it('flattens vertex @location inputs to `layout(location) in` attributes and the return to plain `out` varyings', () => {
    const vs = emitGlslModule(module, 'vertex');
    expect(vs).toMatch(/layout\(location = 0\) in vec2 a_pos;/);
    expect(vs).toMatch(/layout\(location = 1\) in vec2 a_uv;/);
    expect(vs).toMatch(/^out vec2 uv;$/m);
    expect(vs).not.toMatch(/layout\(location = \d+\) out/);
    expect(vs).toMatch(/^ {2}gl_Position = vec4\(a_pos\.x, a_pos\.y, u\.fade, 1\.0\);$/m);
    expect(vs).toMatch(/^ {2}uv = a_uv;$/m);
    expect(vs).not.toMatch(/out vec4 position;/);
    expect(vs).not.toContain('_impl');
    expect((vs.match(/void main\(\) \{/g) ?? []).length).toBe(1);
    expect(vs).not.toContain('_out');
  });

  it('maps a readable @builtin(position) fragment input to gl_FragCoord (not gl_Position)', () => {
    const readsPos: ModuleDecl = {
      ...module,
      funcs: module.funcs.map((fn) =>
        fn.name !== 'fs'
          ? fn
          : {
              ...fn,
              body: [
                {
                  s: 'return',
                  expr: {
                    op: 'construct',
                    type: structT('FsOut'),
                    args: [fld(param('inp', structT('VsOut')), 'position', vec4fT)],
                  },
                },
              ],
            },
      ),
    };
    const fs = emitGlslModule(readsPos, 'fragment');
    expect(fs).toContain('color = gl_FragCoord;');
    expect(fs).not.toContain('gl_Position');
    const fsShared = emitGlslModule(module, 'fragment');
    expect(fsShared).toMatch(/^in vec2 uv;$/m);
    expect(fsShared).toMatch(/layout\(location = 0\) out vec4 color;/);
    expect(fsShared).toContain('color = vec4(uv.x, uv.y, 0.0, 1.0);');
    expect((fsShared.match(/void main\(\) \{/g) ?? []).length).toBe(1);
  });

  it('no WGSL lexemes leak (no `fn`, no `@`, no `let`, no `<f32>`)', () => {
    for (const stage of ['vertex', 'fragment'] as const) {
      const glsl = emitGlslModule(module, stage);
      expect(glsl).not.toMatch(/\bfn\b/);
      expect(glsl).not.toContain('@');
      expect(glsl).not.toContain('let ');
      expect(glsl).not.toContain('<f32>');
    }
  });

  it('emits exactly one main() per stage (GLSL ES is single-entry per compilation unit)', () => {
    expect((emitGlslModule(module, 'vertex').match(/void main\(\)/g) ?? []).length).toBe(1);
    expect((emitGlslModule(module, 'fragment').match(/void main\(\)/g) ?? []).length).toBe(1);
    expect((emitGlslModule(module).match(/void main\(\)/g) ?? []).length).toBe(2);
  });
});

describe('glsl-es300 — compute caps', () => {
  it('a @compute module without {emulateCompute} keeps the compute caps error (not a storage-shape one)', () => {
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [
        {
          ...storageOf('out_color', { kind: 'array', elem: u32T } as ShaderType),
          access: 'read_write',
        },
      ],
      funcs: [
        {
          name: 'paint',
          params: [
            {
              name: 'gid',
              type: { kind: 'vec', elem: 'u32', n: 3 } as ShaderType,
              builtin: 'global_invocation_id',
            },
          ],
          ret: { kind: 'void' } as ShaderType,
          attrs: ['@compute', '@workgroup_size(64)'],
          body: [{ s: 'return' }],
        },
      ],
    };
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/missing capabilities:[\s\S]*compute/);
  });
});
