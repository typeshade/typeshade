import { describe, it, expect } from 'bun:test';
import { emitGlslModule } from 'typeshade';
import { vec4fT, f32T, boolT, arrayT } from 'typeshade/core/ir';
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
  Discard,
  toI32,
  Var,
} from 'typeshade/core/ir';
import {
  ctorSpans,
  discardingHelper,
  emitKeepingHelpers,
} from '../testing/glsl-legalize-fixtures.js';

describe('glsl-legalize — the ctor is reached through a nested expression position', () => {
  it('hoists inside a ctor passed as a CALL argument', () => {
    const OutK = ioStruct('OutK', { color: location(0, vec4fT) });
    const BoxK = structDecl('BoxK', { c: vec4fT });
    const helperK = discardingHelper('helper_k');
    const takeK = fn('take_k', { b: BoxK.type }, vec4fT, ({ b }) => BoxK.of(b).c);
    const fsK = fn(
      'fs_k',
      { pos: builtin('position', vec4fT) },
      OutK.type,
      ({ pos }) => OutK.construct({ color: takeK(BoxK.construct({ c: helperK(pos.x) })) }),
      { stage: 'fragment' },
    );
    const g = emitKeepingHelpers(
      dslModule({ uses: [OutK, BoxK], funcs: [helperK, takeK, fsK] }),
      'fragment',
    );
    expect(g).toContain('vec4 _dh0 = helper_k(pos.x);');
    expect(g).toContain('color = take_k(BoxK(_dh0));');
    expect(ctorSpans(g, ['OutK', 'BoxK']).filter((s) => s.includes('helper_k('))).toEqual([]);
  });

  it('hoists the WHOLE argument when the call sits inside a compound binop', () => {
    const OutBin = ioStruct('OutBin', { color: location(0, vec4fT) });
    const helperBin = discardingHelper('helper_bin');
    const fsBin = fn(
      'fs_bin',
      { pos: builtin('position', vec4fT) },
      OutBin.type,
      ({ pos }) =>
        OutBin.construct({
          color: helperBin(pos.x)
            .mul(2)
            .add(vec4(0, 0, 0, 1)),
        }),
      { stage: 'fragment' },
    );
    const g = emitGlslModule(dslModule({ uses: [OutBin], funcs: [helperBin, fsBin] }), 'fragment');
    expect(g).toContain('vec4 _dh0 = ((helper_bin(pos.x) * 2.0) + vec4(0.0, 0.0, 0.0, 1.0));');
    expect(g).toContain('color = _dh0;');
    expect(ctorSpans(g, ['OutBin']).filter((s) => s.includes('helper_bin('))).toEqual([]);
  });

  it('hoists an argument whose discarding call is the INDEX expression', () => {
    const OutX = ioStruct('OutX', { color: location(0, vec4fT) });
    const helperX = fn('helper_x', { v: f32T }, ({ v }) => {
      If(v.lt(0), () => {
        Discard();
      });
      return v.mul(2);
    });
    const fsX = fn(
      'fs_x',
      { pos: builtin('position', vec4fT) },
      OutX.type,
      ({ pos }) => {
        const lut = Var('lut', arrayT(vec4fT, 4));
        lut.at(0, vec4fT).assign(vec4(1, 0, 0, 1));
        lut.at(1, vec4fT).assign(vec4(0, 1, 0, 1));
        return OutX.construct({ color: lut.at(toI32(helperX(pos.x)), vec4fT) });
      },
      { stage: 'fragment' },
    );
    const g = emitGlslModule(dslModule({ uses: [OutX], funcs: [helperX, fsX] }), 'fragment');
    expect(g).toContain('vec4 _dh0 = lut[_f2i(helper_x(pos.x))];');
    expect(g).toContain('color = _dh0;');
    expect(ctorSpans(g, ['OutX']).filter((s) => s.includes('helper_x('))).toEqual([]);
  });
});

describe('glsl-legalize — logical (&&) operands', () => {
  const GateL = structDecl('GateL', { c: vec4fT });
  const helperL = discardingHelper('helper_l');
  const gateL = (v: ReadonlyNode<'f32'>) => GateL.of(GateL.construct({ c: helperL(v) })).c.x.gt(0);
  const lhsL = fn('lhs_l', { v: f32T }, boolT, ({ v }) => gateL(v).and(v.gt(0)));
  const rhsL = fn('rhs_l', { v: f32T }, boolT, ({ v }) => v.gt(0).and(gateL(v)));
  const mkMod = (probe: typeof lhsL) =>
    dslModule({
      uses: [GateL],
      funcs: [
        helperL,
        probe,
        fn(
          'fs_l',
          { pos: builtin('position', vec4fT) },
          ({ pos }) => probe(pos.x).select(vec4(1, 1, 1, 1), vec4(0, 0, 0, 1)),
          { stage: 'fragment', retAttr: location(0, vec4fT) },
        ),
      ],
    });

  it('hoists out of the LHS of && (unconditionally evaluated)', () => {
    const g = emitKeepingHelpers(mkMod(lhsL), 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_l(v);');
    expect(g).toContain('return ((GateL(_dh0).c.x > 0.0) && (v > 0.0));');
    expect(ctorSpans(g, ['GateL']).filter((s) => s.includes('helper_l('))).toEqual([]);
  });

  it('leaves the RHS of && inline (short-circuit guarded)', () => {
    const g = emitKeepingHelpers(mkMod(rhsL), 'fragment');
    expect(g).toContain('return ((v > 0.0) && (GateL(helper_l(v)).c.x > 0.0));');
    expect(g).not.toContain('_dh');
  });
});

describe('glsl-legalize — select condition', () => {
  const GateC = structDecl('GateC', { c: vec4fT });
  const helperSc = discardingHelper('helper_sc');
  const pickSc = fn('pick_sc', { v: f32T }, vec4fT, ({ v }) =>
    GateC.of(GateC.construct({ c: helperSc(v) }))
      .c.x.gt(0)
      .select(vec4(1, 0, 0, 1), vec4(0, 1, 0, 1)),
  );
  const fsSc = fn('fs_sc', { pos: builtin('position', vec4fT) }, ({ pos }) => pickSc(pos.x), {
    stage: 'fragment',
    retAttr: location(0, vec4fT),
  });

  it('hoists out of a select CONDITION (unconditionally evaluated)', () => {
    const g = emitKeepingHelpers(
      dslModule({ uses: [GateC], funcs: [helperSc, pickSc, fsSc] }),
      'fragment',
    );
    expect(g).toContain('vec4 _dh0 = helper_sc(v);');
    expect(g).toContain(
      'return mix(vec4(0.0, 1.0, 0.0, 1.0), vec4(1.0, 0.0, 0.0, 1.0), bvec4((GateC(_dh0).c.x > 0.0)));',
    );
    expect(ctorSpans(g, ['GateC']).filter((s) => s.includes('helper_sc('))).toEqual([]);
  });
});

describe('glsl-legalize — assignment target index expressions', () => {
  const GateT = structDecl('GateT', { c: vec4fT });
  const OutT2 = ioStruct('OutT2', { color: location(0, vec4fT) });
  const helperAt = discardingHelper('helper_at');
  const fsAt = fn(
    'fs_at',
    { pos: builtin('position', vec4fT) },
    OutT2.type,
    ({ pos }) => {
      const lut = Var('lut', arrayT(vec4fT, 4));
      lut
        .at(toI32(GateT.of(GateT.construct({ c: helperAt(pos.x) })).c.x), vec4fT)
        .assign(vec4(1, 0, 0, 1));
      return OutT2.construct({ color: lut.at(0, vec4fT) });
    },
    { stage: 'fragment' },
  );

  it('hoists out of an lvalue INDEX, leaving the target a legal lvalue', () => {
    const g = emitGlslModule(
      dslModule({ uses: [OutT2, GateT], funcs: [helperAt, fsAt] }),
      'fragment',
    );
    expect(g).toContain('vec4 _dh0 = helper_at(pos.x);');
    expect(g).toContain('lut[_f2i(GateT(_dh0).c.x)] = vec4(1.0, 0.0, 0.0, 1.0);');
    expect(ctorSpans(g, ['GateT']).filter((s) => s.includes('helper_at('))).toEqual([]);
  });

  it('leaves a plain member-chain target byte-untouched', () => {
    const BoxN = structDecl('BoxN', { c: vec4fT });
    const helperN = discardingHelper('helper_mt');
    const mkN = fn('mk_mt', { v: f32T }, BoxN.type, ({ v }) => {
      const o = BoxN.var('o');
      o.c.assign(helperN(v));
      o.c.w.assign(o.c.w.mul(2));
      return o.$;
    });
    const fsN = fn(
      'fs_mt',
      { pos: builtin('position', vec4fT) },
      ({ pos }) => BoxN.of(mkN(pos.x)).c,
      {
        stage: 'fragment',
        retAttr: location(0, vec4fT),
      },
    );
    const g = emitKeepingHelpers(
      dslModule({ uses: [BoxN], funcs: [helperN, mkN, fsN] }),
      'fragment',
    );
    expect(g).toMatch(/BoxN o = BoxN\(_dh0\);\n\s+o\.c\.w = \(o\.c\.w \* 2\.0\);/);
    expect(g).not.toContain('_dh1');
  });
});
