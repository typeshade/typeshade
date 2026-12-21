import { describe, it, expect } from 'bun:test';
import { emitGlslModule } from 'typeshade';
import { vec4fT, f32T } from 'typeshade/core/ir';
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
  Let,
} from 'typeshade/core/ir';
import { transitivelyDiscardingFns } from './glsl-legalize.js';
import { discardingHelper, emitKeepingHelpers } from '../testing/glsl-legalize-fixtures.js';

describe('glsl-legalize — leaves the shapes that do not trip ANGLE alone', () => {
  it('a NON-discarding callee in a struct ctor arg is untouched', () => {
    const OutN = ioStruct('OutN', { color: location(0, vec4fT) });
    const plain = fn('helper_n', { v: f32T }, ({ v }) => vec4(v, v, v, 1));
    const kill = fn('helper_nd', { v: f32T }, ({ v }) => {
      If(v.lt(0), () => {
        Discard();
      });
      return v;
    });
    const fsN = fn(
      'fs_n',
      { pos: builtin('position', vec4fT) },
      OutN.type,
      ({ pos }) => {
        const k = Let(kill(pos.y));
        return OutN.construct({ color: plain(pos.x.add(k)) });
      },
      { stage: 'fragment' },
    );
    const modN = dslModule({ uses: [OutN], funcs: [plain, kill, fsN] });
    expect([...transitivelyDiscardingFns(modN)].sort()).toEqual(['fs_n', 'helper_nd']);
    const g = emitKeepingHelpers(modN, 'fragment');
    expect(g).toContain('helper_nd(pos.y)');
    expect(g).toContain('color = helper_n(');
    expect(g).not.toContain('_dh');
  });

  it('a VECTOR ctor around a discarding call is untouched (X-GIS #1840 cases C/E)', () => {
    const helperE = fn('helper_e', { v: f32T }, ({ v }) => {
      If(v.lt(0), () => {
        Discard();
      });
      return v.mul(2);
    });
    const fsE = fn(
      'fs_e',
      { pos: builtin('position', vec4fT) },
      ({ pos }) => vec4(helperE(pos.x), 0, 0, 1),
      { stage: 'fragment', retAttr: location(0, vec4fT) },
    );
    const g = emitGlslModule(dslModule({ funcs: [helperE, fsE] }), 'fragment');
    expect(g).toContain('_ret = vec4(helper_e(pos.x), 0.0, 0.0, 1.0);');
    expect(g).not.toContain('_dh');
  });

  it('a struct ctor inside a conditional ARM is hoisted within its own branch', () => {
    const GuardedS = structDecl('GuardedS', { c: vec4fT });
    const OutS = ioStruct('OutS', { color: location(0, vec4fT) });
    const helperS = discardingHelper('helper_s');
    const pickS = fn('pick_s', { v: f32T }, GuardedS.type, ({ v }) =>
      v
        .gt(0)
        .select(GuardedS.construct({ c: helperS(v) }), GuardedS.construct({ c: vec4(0, 0, 0, 1) })),
    );
    const fsS = fn(
      'fs_s',
      { pos: builtin('position', vec4fT) },
      OutS.type,
      ({ pos }) => {
        const g = Let(pickS(pos.x));
        return OutS.construct({ color: GuardedS.of(g).c });
      },
      { stage: 'fragment' },
    );
    const g = emitKeepingHelpers(
      dslModule({ uses: [OutS, GuardedS], funcs: [helperS, pickS, fsS] }),
      'fragment',
    );
    expect(g).toContain('  GuardedS _sel0;\n  if ((v > 0.0)) {\n    vec4 _dh0 = helper_s(v);');
    expect(g).not.toContain('? GuardedS(');
  });
});

describe('glsl-legalize — a hoisted local of struct type keeps its declaration in scope', () => {
  const InnerT = structDecl('InnerT', { c: vec4fT });
  const OuterT = structDecl('OuterT', { inner: InnerT.type });
  const mkInner = fn('make_inner', { v: f32T }, InnerT.type, ({ v }) => {
    If(v.lt(0), () => {
      Discard();
    });
    return InnerT.construct({ c: vec4(v, v, v, 1) });
  });
  const mkOuter = fn('make_outer', { v: f32T }, OuterT.type, ({ v }) =>
    OuterT.construct({ inner: mkInner(v) }),
  );
  const fsT = fn(
    'fs_t',
    { pos: builtin('position', vec4fT) },
    ({ pos }) => InnerT.of(OuterT.of(mkOuter(pos.x)).inner).c,
    { stage: 'fragment', retAttr: location(0, vec4fT) },
  );
  const modT = dslModule({ uses: [InnerT, OuterT], funcs: [mkInner, mkOuter, fsT] });

  it('declares the inner struct the hoisted local is typed by', () => {
    const g = emitKeepingHelpers(modT, 'fragment');
    expect(g).toContain('InnerT _dh0 = make_inner(v);');
    expect(g).toContain('return OuterT(_dh0);');
    expect(g).toContain('struct InnerT {');
    expect(g).toContain('struct OuterT {');
  });
});
