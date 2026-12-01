// Why: ANGLE's D3D11 backend miscompiles a GLSL ES 3.00 fragment shader whose struct
// constructor argument calls a function that executes `discard` (X-GIS #1840). Compile and
// link status both report success, and the shader fails at the first draw.

import { describe, it, expect } from 'vitest';
import { emitGlslModule, emitGlslStages, emitModule, compileModule } from 'typeshade';
import { vec4fT, f32T, boolT, arrayT, structT } from 'typeshade/core/ir';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from 'typeshade';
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
  Let,
  Loop,
  Switch,
  toF32,
  toI32,
  Var,
} from 'typeshade/core/ir';
import { inline, obfuscate } from 'typeshade/emit-prod';
import { hoistDiscardingCtorArgs, transitivelyDiscardingFns } from './glsl-legalize.js';
import { keepHelpers } from '../testing/keep-helpers.js';

function ctorSpans(text: string, names: readonly string[]): string[] {
  const spans: string[] = [];
  for (const n of names) {
    for (let i = text.indexOf(`${n}(`); i >= 0; i = text.indexOf(`${n}(`, i + 1)) {
      let depth = 0;
      let j = i + n.length;
      for (; j < text.length; j++) {
        if (text[j] === '(') depth++;
        else if (text[j] === ')' && --depth === 0) {
          j++;
          break;
        }
      }
      spans.push(text.slice(i, j));
    }
  }
  return spans;
}

const emitKept = keepHelpers(emitGlslModule);

const discardingHelper = (name: string) =>
  fn(name, { v: f32T }, ({ v }) => {
    If(v.lt(0), () => {
      Discard();
    });
    return vec4(v, v, v, 1);
  });

const OutA = ioStruct('OutA', { color: location(0, vec4fT) });
const helperA = discardingHelper('helper_a');
const fsA = fn(
  'fs_a',
  { pos: builtin('position', vec4fT) },
  OutA.type,
  ({ pos }) => OutA.construct({ color: helperA(pos.x) }),
  { stage: 'fragment' },
);
const modA = dslModule({ uses: [OutA], funcs: [helperA, fsA] });

describe('glsl-legalize — direct discarding call as a struct ctor arg (X-GIS #1840 case A)', () => {
  it('hoists the argument into a named local before the return', () => {
    const g = emitGlslModule(modA, 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_a(pos.x);');
    expect(g).toContain('color = _dh0;');
  });

  it('leaves NO struct ctor spelling the discarding call inline', () => {
    const g = emitGlslModule(modA, 'fragment');
    expect(g).not.toContain('OutA(helper_a(');
    expect(ctorSpans(g, ['OutA']).filter((s) => s.includes('helper_a('))).toEqual([]);
  });

  it('hoists a discarding fn that inline() declines to inline', () => {
    const g = emitGlslModule(modA, 'fragment', { plugins: [inline()] });
    expect(g).toContain('helper_a');
    expect(g).toContain('vec4 _dh0 = helper_a(pos.x);');
    expect(ctorSpans(g, ['OutA']).filter((s) => s.includes('helper_a('))).toEqual([]);
  });
});

describe('glsl-legalize — transitively discarding callee', () => {
  const OutB = ioStruct('OutB', { color: location(0, vec4fT) });
  const fDisc = discardingHelper('f_disc');
  const gWrap = fn('g_wrap', { v: f32T }, ({ v }) => fDisc(v));
  const fsB = fn(
    'fs_b',
    { pos: builtin('position', vec4fT) },
    OutB.type,
    ({ pos }) => OutB.construct({ color: gWrap(pos.x) }),
    { stage: 'fragment' },
  );
  const modB = dslModule({ uses: [OutB], funcs: [fDisc, gWrap, fsB] });

  it('the analysis admits the wrapper AND its caller', () => {
    expect([...transitivelyDiscardingFns(modB)].sort()).toEqual(['f_disc', 'fs_b', 'g_wrap']);
  });

  it('hoists the wrapper call out of the ctor', () => {
    const g = emitKept(modB, 'fragment');
    expect(g).toContain('vec4 _dh0 = g_wrap(pos.x);');
    expect(g).toContain('color = _dh0;');
  });

  it('survives the inline() plugin rebuilding the call site', () => {
    const g = emitGlslModule(modB, 'fragment', { plugins: [inline()] });
    expect(g).toContain('vec4 _dh0 = f_disc(pos.x);');
    expect(g).not.toContain('g_wrap');
    expect(ctorSpans(g, ['OutB']).filter((s) => s.includes('f_disc('))).toEqual([]);
  });
});

describe('glsl-legalize — discarding call nested inside the ctor argument', () => {
  const OutC = ioStruct('OutC', { color: location(0, vec4fT) });
  const helperC = discardingHelper('helper_c');
  const fsC = fn(
    'fs_c',
    { pos: builtin('position', vec4fT) },
    OutC.type,
    ({ pos }) => OutC.construct({ color: vec4(helperC(pos.x).x.mul(2), 0, 0, 1) }),
    { stage: 'fragment' },
  );
  const modC = dslModule({ uses: [OutC], funcs: [helperC, fsC] });

  it('hoists the WHOLE argument, leaving the call inside a legal vector ctor', () => {
    const g = emitGlslModule(modC, 'fragment');
    expect(g).toContain('vec4 _dh0 = vec4((helper_c(pos.x).x * 2.0), 0.0, 0.0, 1.0);');
    expect(g).toContain('color = _dh0;');
    expect(ctorSpans(g, ['OutC']).filter((s) => s.includes('helper_c('))).toEqual([]);
  });
});

describe('glsl-legalize — nested struct constructors', () => {
  const InnerD = structDecl('InnerD', { c: vec4fT });
  const OutD = ioStruct('OutD', { color: location(0, vec4fT) });
  const helperD = discardingHelper('helper_d');
  const mkD = fn('mk_d', { v: f32T }, InnerD.type, ({ v }) => InnerD.construct({ c: helperD(v) }));
  const fsD = fn(
    'fs_d',
    { pos: builtin('position', vec4fT) },
    OutD.type,
    ({ pos }) => OutD.construct({ color: InnerD.of(mkD(pos.x)).c }),
    { stage: 'fragment' },
  );
  const modD = dslModule({ uses: [OutD, InnerD], funcs: [helperD, mkD, fsD] });

  it('binds the inner argument and leaves the inner ctor holding a local', () => {
    const g = emitKept(modD, 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_d(v);');
    expect(g).toContain('return InnerD(_dh0);');
  });

  it('leaves NO struct ctor anywhere holding a call to a discarding fn', () => {
    const g = emitGlslModule(modD, 'fragment');
    const offending = ctorSpans(g, ['InnerD', 'OutD']).filter(
      (s) => s.includes('helper_d(') || s.includes('mk_d('),
    );
    expect(offending).toEqual([]);
  });
});

describe('glsl-legalize — multi-field struct ctor', () => {
  const OutG = ioStruct('OutG', { a: location(0, vec4fT), b: location(1, vec4fT) });
  const helperG = discardingHelper('helper_g');
  const fsG = fn(
    'fs_g',
    { pos: builtin('position', vec4fT) },
    OutG.type,
    ({ pos }) => OutG.construct({ a: helperG(pos.x), b: vec4(1, 1, 1, 1) }),
    { stage: 'fragment' },
  );
  const modG = dslModule({ uses: [OutG], funcs: [helperG, fsG] });

  it('hoists ONLY the argument carrying the discarding call', () => {
    const g = emitGlslModule(modG, 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_g(pos.x);');
    expect(g).toContain('a = _dh0;');
    expect(g).toContain('b = vec4(1.0, 1.0, 1.0, 1.0);');
    expect(g).not.toContain('_dh1');
  });
});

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
    const g = emitKept(modN, 'fragment');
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
    const g = emitKept(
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
    const g = emitKept(modT, 'fragment');
    expect(g).toContain('InnerT _dh0 = make_inner(v);');
    expect(g).toContain('return OuterT(_dh0);');
    expect(g).toContain('struct InnerT {');
    expect(g).toContain('struct OuterT {');
  });
});

describe('glsl-legalize — WGSL emit is byte-untouched', () => {
  it('keeps the inline call in the struct ctor and mints no local', () => {
    const w = emitModule(modA);
    expect(w).toContain('return OutA(helper_a(pos.x));');
    expect(w).not.toContain('_dh');
  });
});

describe('glsl-legalize — deterministic across emits and across the stages entry', () => {
  it('emits identical fragment bytes twice, and agrees with emitGlslStages', () => {
    const once = emitGlslModule(modA, 'fragment');
    expect(emitGlslModule(modA, 'fragment')).toBe(once);
    expect(emitGlslStages(modA).fragment).toBe(once);
  });
});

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
    const g = emitKept(dslModule({ uses: [OutK, BoxK], funcs: [helperK, takeK, fsK] }), 'fragment');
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
    const g = emitKept(dslModule({ uses: [OutF, GateF], funcs: [helperF, fsCond] }), 'fragment');
    expect(g).toMatch(/for \(int \w+ = [^;\n]+; [^\n]*GateF\(helper_f\(/);
    expect(g).not.toContain('_dh');
  });
});

// Why: the optimizer's `dce-fns` deletes these shapes (mutual recursion, an unresolvable
// callee, an uncalled discarding fn) before an emit reaches the analysis, so the modules
// are built by hand.
describe('glsl-legalize — transitivelyDiscardingFns over hand-built call graphs', () => {
  const noArgCall = (fnName: string): Expr => ({ op: 'call', type: f32T, fn: fnName, args: [] });
  const zero: Expr = { op: 'lit', type: f32T, value: 0 };
  const irFn = (name: string, body: readonly Stmt[]): FuncDecl => ({
    name,
    params: [],
    ret: f32T,
    body,
  });
  const irMod = (...funcs: FuncDecl[]): ModuleDecl => ({
    consts: [],
    structs: [],
    bindings: [],
    funcs,
  });

  it('admits BOTH sides of a mutual recursion when one of them discards', () => {
    const m = irMod(
      irFn('m_a', [{ s: 'return', expr: noArgCall('m_b') }]),
      irFn('m_b', [{ s: 'discard' }, { s: 'return', expr: noArgCall('m_a') }]),
    );
    expect([...transitivelyDiscardingFns(m)].sort()).toEqual(['m_a', 'm_b']);
  });

  it('admits every link of a 3-level wrapper chain', () => {
    const m = irMod(
      irFn('w_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('w_1', [{ s: 'return', expr: noArgCall('w_d') }]),
      irFn('w_2', [{ s: 'return', expr: noArgCall('w_1') }]),
      irFn('w_3', [{ s: 'return', expr: noArgCall('w_2') }]),
    );
    expect([...transitivelyDiscardingFns(m)].sort()).toEqual(['w_1', 'w_2', 'w_3', 'w_d']);
  });

  it('does NOT admit a callee that is no module function (intrinsic / extern / df64)', () => {
    const m = irMod(
      irFn('i_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('i_user', [{ s: 'return', expr: noArgCall('sqrt') }]),
    );
    expect([...transitivelyDiscardingFns(m)]).toEqual(['i_d']);
  });

  it('leaves a ctor argument built only from such calls untouched', () => {
    const S = structT('SI');
    const m = irMod(irFn('i_d', [{ s: 'discard' }, { s: 'return', expr: zero }]), {
      name: 'i_mk',
      params: [],
      ret: S,
      body: [
        {
          s: 'return',
          expr: { op: 'construct', type: S, args: [noArgCall('sqrt')] },
        },
      ],
    });
    expect(transitivelyDiscardingFns(m).size).toBe(1);
    expect(hoistDiscardingCtorArgs(m).funcs.find((f) => f.name === 'i_mk')!.body).toEqual(
      m.funcs.find((f) => f.name === 'i_mk')!.body,
    );
  });

  it('admits an UNCALLED discarding fn, and still hoists nothing in its non-callers', () => {
    const S = structT('SU');
    const m = irMod(
      irFn('orphan_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('plain', [{ s: 'return', expr: zero }]),
      {
        name: 'u_mk',
        params: [],
        ret: S,
        body: [{ s: 'return', expr: { op: 'construct', type: S, args: [noArgCall('plain')] } }],
      },
    );
    expect([...transitivelyDiscardingFns(m)]).toEqual(['orphan_d']);
    expect(hoistDiscardingCtorArgs(m).funcs.find((f) => f.name === 'u_mk')!.body).toEqual(
      m.funcs.find((f) => f.name === 'u_mk')!.body,
    );
  });

  it('admits only the JOIN caller, never the clean sibling it also calls', () => {
    const m = irMod(
      irFn('j_d', [{ s: 'discard' }, { s: 'return', expr: zero }]),
      irFn('j_clean', [{ s: 'return', expr: zero }]),
      irFn('j_caller', [
        { s: 'let', name: 'a', expr: noArgCall('j_d') },
        { s: 'return', expr: noArgCall('j_clean') },
      ]),
    );
    expect([...transitivelyDiscardingFns(m)].sort()).toEqual(['j_caller', 'j_d']);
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
    const g = emitKept(mkMod(lhsL), 'fragment');
    expect(g).toContain('vec4 _dh0 = helper_l(v);');
    expect(g).toContain('return ((GateL(_dh0).c.x > 0.0) && (v > 0.0));');
    expect(ctorSpans(g, ['GateL']).filter((s) => s.includes('helper_l('))).toEqual([]);
  });

  it('leaves the RHS of && inline (short-circuit guarded)', () => {
    const g = emitKept(mkMod(rhsL), 'fragment');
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
    const g = emitKept(dslModule({ uses: [GateC], funcs: [helperSc, pickSc, fsSc] }), 'fragment');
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
    const g = emitKept(dslModule({ uses: [BoxN], funcs: [helperN, mkN, fsN] }), 'fragment');
    expect(g).toMatch(/BoxN o = BoxN\(_dh0\);\n\s+o\.c\.w = \(o\.c\.w \* 2\.0\);/);
    expect(g).not.toContain('_dh1');
  });
});

describe('glsl-legalize — runs after the whole IR plugin stack', () => {
  it('keeps the hoist through obfuscate(), with `_dh0` unmangled as the ctor argument', () => {
    const renames = new Map<string, string>();
    const g = emitGlslModule(modA, 'fragment', { plugins: obfuscate({ renames }) });
    const call = renames.get('helper_a')!;
    expect(call).toBeDefined();
    expect(g).toContain('_dh0');
    expect(g).toMatch(new RegExp(`_dh0=${call}\\(`));
    expect(g).toContain('color=_dh0');
  });
});

describe('glsl-legalize — CPU oracle differential across the hoist', () => {
  const OutO = ioStruct('OutO', { color: location(0, vec4fT) });
  const helperO = discardingHelper('helper_o');
  const mkO = fn('mk_o', { v: f32T }, OutO.type, ({ v }) => OutO.construct({ color: helperO(v) }));
  const modO = dslModule({ uses: [OutO], funcs: [helperO, mkO] });
  const hoisted = hoistDiscardingCtorArgs(modO);

  it('actually rewrites the fixture (so the differential below is not vacuous)', () => {
    expect([...transitivelyDiscardingFns(modO)].sort()).toEqual(['helper_o', 'mk_o']);
    expect(modO.funcs.find((f) => f.name === 'mk_o')!.body).toHaveLength(1);
    expect(hoisted.funcs.find((f) => f.name === 'mk_o')!.body).toHaveLength(2);
  });

  it('produces identical values on BOTH sides of the discard threshold', () => {
    const before = compileModule(modO);
    const after = compileModule(hoisted);
    expect(after.fns.mk_o(2)).toEqual({ color: [2, 2, 2, 1] });
    expect(after.fns.mk_o(2)).toEqual(before.fns.mk_o(2));
    expect((before.fns.mk_o(-1) as Record<string, unknown>).color).toBeUndefined();
    expect(after.fns.mk_o(-1)).toEqual(before.fns.mk_o(-1));
  });
});
