// Verifies: Rule 3.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { f32T, fn, module, vec4 } from '../../ir/index.js';
import { hostUniform } from '../../sot.js';
import { emitGlslModule } from '../glsl.js';
import { emitModule } from '../wgsl.js';

const fragmentReading = (name: string) => {
  const u = hostUniform(name, f32T, { group: 0, binding: 0 });
  return module({
    uses: [u],
    funcs: [
      fn('fs_h', {}, () => vec4(u.node, 0.0, 0.0, 1.0), {
        stage: 'fragment',
        retAttr: '@location(0)',
      }),
    ],
  });
};

describe('a host-owned binding named like the fragment output the writer declares', () => {
  it('keeps the host name and moves the output of the writer', () => {
    const m = fragmentReading('_ret');
    const glsl = emitGlslModule(m, 'fragment');
    expect(glsl).toContain('uniform float _ret;');
    expect(glsl).toContain('layout(location = 0) out vec4 _ret0;');
    expect(glsl).toContain('_ret0 = vec4(_ret, 0.0, 0.0, 1.0);');
    expect(emitModule(m)).toContain('var<uniform> _ret: f32;');
  });

  it('leaves the output `_ret` where the host holds no such name', () => {
    const glsl = emitGlslModule(fragmentReading('u_scale'), 'fragment');
    expect(glsl).toContain('layout(location = 0) out vec4 _ret;');
    expect(glsl).toContain('_ret = vec4(u_scale, 0.0, 0.0, 1.0);');
  });

  it.each(['webgl_h', '_webgl_h', 'h__x', 'gl_h'])(
    'refuses a host-owned %s that GLSL cannot spell, and WGSL takes it',
    (name) => {
      const m = fragmentReading(name);
      expect(() => emitGlslModule(m, 'fragment')).toThrow(
        `glsl: host-owned binding '${name}' is a reserved word on glsl`,
      );
      expect(emitModule(m)).toContain(`${name}: f32`);
    },
  );
});

describe('a host-owned binding that the stage does not read', () => {
  it('leaves the output `_ret` where the stage never declares the binding', () => {
    const u = hostUniform('_ret', f32T, { group: 0, binding: 0 });
    const v = hostUniform('u_scale', f32T, { group: 0, binding: 1 });
    const m = module({
      uses: [u, v],
      funcs: [
        fn('fs_h', {}, () => vec4(v.node, 0.0, 0.0, 1.0), {
          stage: 'fragment',
          retAttr: '@location(0)',
        }),
      ],
    });
    const glsl = emitGlslModule(m, 'fragment');
    expect(glsl).not.toContain('uniform float _ret;');
    expect(glsl).toContain('layout(location = 0) out vec4 _ret;');
    expect(glsl).toContain('_ret = vec4(u_scale, 0.0, 0.0, 1.0);');
  });
});
