import { describe, it, expect } from 'bun:test';
import { emitGlslModule } from 'typeshade';
import { vec4fT } from 'typeshade/core/ir';
import type { ReadonlyNode } from 'typeshade/core/ir';
import {
  fn,
  module as dslModule,
  ioStruct,
  structDecl,
  builtin,
  location,
  vec4,
  If,
  Loop,
  Switch,
  toF32,
  toI32,
  Var,
} from 'typeshade/core/ir';
import {
  ctorSpans,
  discardingHelper,
  emitKeepingHelpers,
} from '../testing/glsl-legalize-fixtures.js';

describe('glsl-legalize — if conditions', () => {
  const GateI = structDecl('GateI', { c: vec4fT });
  const OutI = ioStruct('OutI', { color: location(0, vec4fT) });
  const helperI = discardingHelper('helper_i');
  const gateExpr = (x: ReadonlyNode<'f32'>) =>
    GateI.of(GateI.construct({ c: helperI(x) })).c.x.gt(0);

  const fsI = fn(
    'fs_i',
    { pos: builtin('position', vec4fT) },
    OutI.type,
    ({ pos }) => {
      const acc = Var(vec4(0, 0, 0, 1));
      If(gateExpr(pos.x), () => {
        acc.assign(vec4(1, 1, 1, 1));
      });
      return OutI.construct({ color: acc });
    },
    { stage: 'fragment' },
  );
  const modI = dslModule({ uses: [OutI, GateI], funcs: [helperI, fsI] });

  it('hoists the ctor argument to a local declared BEFORE the if', () => {
    const g = emitGlslModule(modI, 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_i(pos.x);');
    expect(g).toMatch(/vec4 _dh0 = [^\n]+\n\s+bool _ifc0 = \(GateI\(_dh0\)\.c\.x > 0\.0\);/);
    expect(ctorSpans(g, ['GateI']).filter((s) => s.includes('helper_i('))).toEqual([]);
  });

  it('leaves an ELSE-IF condition inline (guarded position)', () => {
    const fsJ = fn(
      'fs_j',
      { pos: builtin('position', vec4fT) },
      OutI.type,
      ({ pos }) => {
        const acc = Var(vec4(0, 0, 0, 1));
        If(pos.y.gt(0), () => {
          acc.assign(vec4(1, 0, 0, 1));
        }).elif(gateExpr(pos.x), () => {
          acc.assign(vec4(0, 1, 0, 1));
        });
        return OutI.construct({ color: acc });
      },
      { stage: 'fragment' },
    );
    const g = emitGlslModule(dslModule({ uses: [OutI, GateI], funcs: [helperI, fsJ] }), 'fragment');
    expect(g).toContain('} else if ((GateI(helper_i(pos.x)).c.x > 0.0)) {');
    expect(g).not.toContain('_dh');
  });
});

describe('glsl-legalize — switch scrutinee', () => {
  const GateW = structDecl('GateW', { c: vec4fT });
  const OutW = ioStruct('OutW', { color: location(0, vec4fT) });
  const helperW = discardingHelper('helper_w');
  const fsW = fn(
    'fs_w',
    { pos: builtin('position', vec4fT) },
    OutW.type,
    ({ pos }) => {
      const acc = Var('acc', vec4(0, 0, 0, 1));
      Switch(toI32(GateW.of(GateW.construct({ c: helperW(pos.x) })).c.x))
        .case(0, () => {
          acc.assign(vec4(1, 0, 0, 1));
        })
        .default(() => {
          acc.assign(vec4(0, 1, 0, 1));
        });
      return OutW.construct({ color: acc });
    },
    { stage: 'fragment' },
  );

  it('hoists the ctor argument to a local declared BEFORE the switch', () => {
    const g = emitGlslModule(dslModule({ uses: [OutW, GateW], funcs: [helperW, fsW] }), 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_w(pos.x);');
    expect(g).toContain('switch (_f2i(GateW(_dh0).c.x)) {');
    expect(ctorSpans(g, ['GateW']).filter((s) => s.includes('helper_w('))).toEqual([]);
  });
});

describe('glsl-legalize — for-loop init', () => {
  const GateF = structDecl('GateF', { c: vec4fT });
  const OutF = ioStruct('OutF', { color: location(0, vec4fT) });
  const helperF = discardingHelper('helper_f');
  const fsF = fn(
    'fs_f',
    { pos: builtin('position', vec4fT) },
    OutF.type,
    ({ pos }) => {
      const acc = Var('acc', vec4(0, 0, 0, 1));
      Loop(
        toI32(GateF.of(GateF.construct({ c: helperF(pos.x) })).c.x),
        (i) => i.lt(4),
        () => {
          acc.assign(acc.add(vec4(1, 0, 0, 0)));
        },
      );
      return OutF.construct({ color: acc });
    },
    { stage: 'fragment' },
  );

  it('hoists the init ctor argument to a local declared BEFORE the for', () => {
    const g = emitGlslModule(dslModule({ uses: [OutF, GateF], funcs: [helperF, fsF] }), 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_f(pos.x);');
    expect(g).toMatch(/vec4 _dh0 = helper_f\(pos\.x\);\n\s*for \(int \w+ = _f2i\(GateF\(_dh0\)/);
    expect(ctorSpans(g, ['GateF']).filter((s) => s.includes('helper_f('))).toEqual([]);
  });

  it('leaves a ctor in the for CONDITION inline, since it runs once per iteration', () => {
    const fsCond = fn(
      'fs_cond',
      { pos: builtin('position', vec4fT) },
      OutF.type,
      ({ pos }) => {
        const acc = Var('acc', vec4(0, 0, 0, 1));
        Loop(
          toI32(pos.y),
          (i) => i.lt(toI32(GateF.of(GateF.construct({ c: helperF(pos.x.add(toF32(i))) })).c.x)),
          () => {
            acc.assign(acc.add(vec4(1, 0, 0, 0)));
          },
        );
        return OutF.construct({ color: acc });
      },
      { stage: 'fragment' },
    );
    const g = emitKeepingHelpers(
      dslModule({ uses: [OutF, GateF], funcs: [helperF, fsCond] }),
      'fragment',
    );
    expect(g).toMatch(/for \(int \w+ = [^;\n]+; [^\n]*GateF\(helper_f\(/);
    expect(g).not.toContain('_dh');
  });
});
