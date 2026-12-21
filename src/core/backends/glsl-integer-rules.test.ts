import { describe, it, expect } from 'bun:test';
import { emitGlslModule, type ModuleDecl, type StructDecl } from 'typeshade';
import { vec4fT, f32T, u32T, structT } from 'typeshade/core/ir';
import { param, varref, fld, lit, v4 } from '../testing/glsl-uniform-module.js';

describe('glsl-es300 — GLSL ES integer rules (u32 switch labels, flat varyings)', () => {
  it('a u32 switch emits u-suffixed case labels (label type must match the scrutinee)', () => {
    const mod: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'pick',
          params: [{ name: 'k', type: u32T }],
          ret: f32T,
          body: [
            { s: 'var', name: 'o', type: f32T, init: lit(0) },
            {
              s: 'switch',
              scrut: { op: 'param', type: u32T, name: 'k' },
              cases: [
                {
                  values: [1],
                  body: [
                    { s: 'assign', target: { op: 'varref', type: f32T, name: 'o' }, expr: lit(1) },
                  ],
                },
              ],
              defaultBody: [],
            },
            { s: 'return', expr: { op: 'varref', type: f32T, name: 'o' } },
          ],
        },
      ],
    };
    const glsl = emitGlslModule(mod);
    expect(glsl).toMatch(/switch \(k\)/);
    expect(glsl).toMatch(/case 1u:/);
    expect(glsl).not.toMatch(/case 1:/);
  });

  it('an integer inter-stage varying is `flat` (vertex-OUT + fragment-IN), an int vertex attribute is NOT', () => {
    const IntIn: StructDecl = {
      name: 'IntIn',
      fields: [{ name: 'idx', type: u32T, attr: '@location(0)' }],
    };
    const IntOut: StructDecl = {
      name: 'IntOut',
      fields: [
        { name: 'position', type: vec4fT, attr: '@builtin(position)' },
        { name: 'tag', type: u32T, attr: '@location(0)' },
      ],
    };
    const vmod: ModuleDecl = {
      consts: [],
      structs: [IntIn, IntOut],
      bindings: [],
      funcs: [
        {
          name: 'vs',
          attrs: ['@vertex'],
          params: [{ name: 'inp', type: structT('IntIn') }],
          ret: structT('IntOut'),
          body: [
            { s: 'var', name: 'o', type: structT('IntOut') },
            {
              s: 'assign',
              target: fld(varref('o', structT('IntOut')), 'position', vec4fT),
              expr: v4(lit(0), lit(0), lit(0), lit(1)),
            },
            {
              s: 'assign',
              target: fld(varref('o', structT('IntOut')), 'tag', u32T),
              expr: fld(param('inp', structT('IntIn')), 'idx', u32T),
            },
            { s: 'return', expr: varref('o', structT('IntOut')) },
          ],
        },
      ],
    };
    const vs = emitGlslModule(vmod, 'vertex');
    expect(vs).toMatch(/flat out uint tag;/);
    expect(vs).toMatch(/layout\(location = 0\) in uint a_idx;/);
    expect(vs).not.toMatch(/flat (?:layout|in)/);
  });
});
