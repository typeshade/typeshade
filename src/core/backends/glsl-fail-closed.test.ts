import { describe, it, expect } from 'bun:test';
import {
  emitGlslModule,
  UnsupportedFeatureError,
  type ModuleDecl,
  type StructDecl,
} from 'typeshade';
import {
  vec4fT,
  f32T,
  structT,
  fn,
  module as dslModule,
  f32,
  vec4,
  ioStruct,
  builtin,
} from 'typeshade/core/ir';
import { lit, v4 } from '../testing/glsl-uniform-module.js';

describe('glsl-es300 — fail-closed on out-of-scope features', () => {
  it('an unmapped builtin fails closed rather than emitting a bad gl_* name', () => {
    const badOut: StructDecl = {
      name: 'BadOut',
      fields: [{ name: 'p', type: vec4fT, attr: '@builtin(sample_index)' }],
    };
    const badMod: ModuleDecl = {
      consts: [],
      structs: [badOut],
      bindings: [],
      funcs: [
        {
          name: 'vs',
          attrs: ['@vertex'],
          params: [],
          ret: structT('BadOut'),
          body: [
            {
              s: 'return',
              expr: {
                op: 'construct',
                type: structT('BadOut'),
                args: [v4(lit(0), lit(0), lit(0), lit(1))],
              },
            },
          ],
        },
      ],
    };
    expect(() => emitGlslModule(badMod, 'vertex')).toThrow(UnsupportedFeatureError);
  });

  it('@builtin(point_size) fails closed here too, with the gl_* mapping message', () => {
    const PointOut = ioStruct('PointOut', {
      clip_pos: builtin('position', vec4fT),
      // @ts-expect-error — Why: 'point_size' is not a WgslBuiltinName, and this test pins the emit-time rejection.
      psize: builtin('point_size', f32T),
    });
    const pointMod = dslModule({
      funcs: [
        fn(
          'vs_point',
          {},
          () => PointOut.construct({ clip_pos: vec4(0, 0, 0, 1), psize: f32(4) }),
          { stage: 'vertex' },
        ),
      ],
      uses: [PointOut],
    });
    expect(() => emitGlslModule(pointMod, 'vertex')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(pointMod, 'vertex')).toThrow(
      /unsupported output @builtin\(point_size\)/,
    );
  });
});
