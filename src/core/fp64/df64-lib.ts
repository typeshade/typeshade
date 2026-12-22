import {
  fn,
  Let,
  vec2,
  floor,
  abs,
  max,
  u32,
  member,
  construct,
  structT,
  f32T,
  vec2fT,
  texture2dfT,
  Node,
  type ReadonlyNode,
  type BindingDecl,
  type FuncDecl,
  type ShaderType,
} from '../ir/index.js';
import { callFn } from '../ir/call-fn.js';
import {
  one,
  df64_twoSum,
  df64_quickTwoSum,
  df64_split,
  df64_twoProd,
  df64_twoSqr,
  df64_add,
  df64_addInRange,
  df64_sub,
  df64_mul,
  df64_mulInRange,
  df64_sqr,
  df64_div,
  df64_sqrt,
  SPLIT_MASK,
} from './df64-lib/arithmetic.js';
import {
  df64_lt,
  df64_gt,
  df64_le,
  df64_ge,
  df64_eq,
  df64_ne,
  df64_abs,
  df64_min,
  df64_max,
} from './df64-lib/compare.js';
import { defMatHelpers } from './df64-lib/matrix.js';
import { VEC_BOOL_T, VEC_F32_T, VEC_U32_T } from './df64-lib/vector-types.js';
import { DF64_TRIG_CONSTANTS, pickByAbsK } from './df64-lib/trig-table.js';
import { planesUnlessPastRange, scaledBack, unlessPastRange } from './df64-lib/past-range.js';
import { scaleLanes, tinyLanes } from './df64-lib/tiny-lanes.js';
import {
  df64_lengthScale,
  df64_mixScale,
  df64_quotientScale,
  df64_rootScale,
  DF64_RANGE,
  lengthUnscale,
  mixUnscale,
} from './df64-lib/range.js';

/** Split a JavaScript double into the high and low f32 pair an {@link f64T} value carries on
 *  the GPU. `hi` is `Math.fround(x)` and `lo` is `Math.fround(x - hi)`, so `hi + lo`
 *  reconstructs `x` to about 48 significand bits.
 *
 *  This is the host side of the packing. An f64 uniform field or vertex attribute occupies one
 *  plain `vec2<f32>` slot, size 8 and align 8, and the host writes `splitF64(value)` into it.
 *
 *  A vertex attribute cannot be a `vecN<f64>`. Pass a vector as two `vecN<f32>` locations, one
 *  carrying every high part and one every low part, and rebuild the components in the shader
 *  with {@link f64FromParts}.
 *
 *  Exported from `typeshade`.
 *
 *  @param x - the double to pack.
 *  @returns the `[hi, lo]` pair, both exactly representable as f32.
 *
 *  @example
 *  ```ts
 *  import { splitF64 } from 'typeshade'
 *
 *  const [hi, lo] = splitF64(originLon)
 *  uniformData.set([hi, lo], offsetOfOrigin / 4)
 *  ```
 *
 *  @see {@link f64T} for the type this packs for.
 */
export function splitF64(x: number): [hi: number, lo: number] {
  const hi = Math.fround(x);
  const lo = Math.fround(x - hi);
  return [hi, lo];
}

/** The fixed name (`'_fp64'`) of the guard texture binding that {@link fp64Lower} adds to
 *  every module whose lowered code calls a guarded df64 helper. A module whose only f64 work is
 *  comparisons, widening and narrowing, negation, or scaling by a power-of-two literal calls
 *  none, and gets no binding. The binding is a 1×1 `texture_2d<f32>` whose
 *  single texel reads exactly 1.0; the emulated arithmetic multiplies its error terms by
 *  that texel so a fast-math compiler cannot fold them away. See {@link fp64Guard} for
 *  why it is a texture.
 *
 *  Use this constant to recognise the binding without hardcoding the string: check
 *  whether a module already declares it (`bindings.find(b => b.name === FP64_GUARD_NAME)`),
 *  or pick the matching binding out of {@link reflect} to know which resource the host must
 *  supply the 1×1 texture for.
 *
 *  Exported from `typeshade`.
 */
export const FP64_GUARD_NAME = '_fp64';
export const FP64_GUARD_TYPE: ShaderType = texture2dfT;

/** The value {@link fp64Guard} returns: a binding declaration for the `_fp64` guard
 *  texture, pinned to the caller's chosen `(group, binding)`. Pass it inside a
 *  module's `uses: [...]` only when the host's bind-group layout is fixed and needs
 *  the guard at a specific slot. Leaving it out is the common case: {@link fp64Lower}
 *  adds the binding at group 0, in the first free slot, to any module whose lowered code
 *  calls a guarded df64 helper. A module that pins a slot here but also declares a
 *  conflicting `_fp64` binding elsewhere (a different type or space) fails emit with `SD0042`.
 *
 *  Exported from `typeshade`.
 */
export interface Fp64GuardHandle {
  /** The binding's shader type: a 2D `f32` texture. */
  readonly type: ShaderType;
  /** The binding declaration, ready for a module's `uses: [...]`. */
  readonly binding: BindingDecl;
}

/** Pin the slot of the fp64 guard texture. Most modules never call this: the guard is
 *  injected for you, and this exists for a fixed bind-group layout that needs it at a chosen
 *  `(group, binding)`.
 *
 *  Every module whose lowered code calls a guarded df64 helper gets a `texture_2d<f32>` binding
 *  named `_fp64` added by {@link fp64Lower}, deterministically at group 0 in the first free
 *  binding. A module whose only f64 work is comparisons, widening and narrowing, negation, or
 *  scaling by a power-of-two literal calls none and gets no binding; a host that binds `_fp64`
 *  unconditionally should look for it in `reflect()` first. The
 *  host must bind a 1 by 1 texture whose single texel reads back exactly 1.0, an RGBA8 white
 *  texel or an R32F 1.0, and the shader multiplies the error-compensation terms by that texel.
 *
 *  It is a texture for a reason. WGSL permits reassociation, and Metal
 *  defaults to fast math, so without a value the compiler cannot see through, a downstream
 *  compiler can legally fold the emulation's terms back to f32 precision. A uniform is not
 *  enough either: some drivers specialize pipelines on observed uniform values and hot-swap a
 *  re-optimized variant that folds the terms anyway. No compiler treats a texel as a
 *  compile-time constant.
 *
 *  Either way the binding appears in {@link reflect} as an ordinary 2D texture, so a host
 *  building its bind group from the reflection creates it without special-casing.
 *
 *  The names around it are reserved. A module declaring its own `_fp64` binding with a
 *  different type or space fails emit with `SD0042`, and a declaration whose name starts with
 *  `df64_` or is one of the emitted `DF64Vec2`, `DF64Vec3`, `DF64Vec4` structs collides with
 *  the emulation and fails with `SD0043`.
 *
 *  Exported from `typeshade`.
 *
 *  @param at - the `group` and `binding` to pin the guard texture to.
 *  @returns the {@link Fp64GuardHandle}: `.binding` for `module({ uses })`, and `.type`.
 *
 *  @example
 *  ```ts
 *  import { fp64Guard } from 'typeshade'
 *  import { module } from 'typeshade/core/ir'
 *
 *  // Only needed when the host's bind-group layout fixes the slot.
 *  const m = module({ uses: [U, fp64Guard({ group: 0, binding: 3 })], funcs: [k] })
 *  ```
 *
 *  @see {@link f64T} for what needs the guard.
 *  @see {@link FP64_GUARD_NAME} for recognising the binding by name.
 */
export function fp64Guard(at: { group: number; binding: number }): Fp64GuardHandle {
  return {
    type: FP64_GUARD_TYPE,
    binding: {
      group: at.group,
      binding: at.binding,
      name: FP64_GUARD_NAME,
      space: 'uniform',
      type: FP64_GUARD_TYPE,
      precision: 'highp',
    },
  };
}

const df64_mix = fn('df64_mix', { a: vec2fT, b: vec2fT, t: f32T }, (p) => {
  const scale = Let(df64_mixScale({ a: p.a.x, b: p.b.x }));
  const a = Let(p.a.mul(scale));
  const span = df64_sub({ a: p.b.mul(scale), b: a });
  const mixed = df64_add({ a, b: df64_mul({ a: span, b: vec2(p.t, 0.0) }) });
  return scaledBack(mixed, mixUnscale(scale));
});

const df64_floor = fn(
  'df64_floor',
  { a: vec2fT },
  (p) => {
    const fhi = Let(floor(p.a.x));
    const whole = df64_quickTwoSum({ a: fhi, b: floor(p.a.y) });
    return fhi.eq(p.a.x).select(unlessPastRange([fhi], whole, fhi), vec2(fhi, 0.0));
  },
  { lintDisable: ['no-float-eq'] }, // exact integrality test, not a tolerance bug
);

const df64_fract = fn('df64_fract', { a: vec2fT }, (p) =>
  df64_sub({ a: p.a, b: df64_floor({ a: p.a }) }),
);

const parityF32 = (x: ReadonlyNode<'f32'>): Node<'f32'> => x.sub(floor(x.mul(0.5)).mul(2.0));

const df64_round = fn(
  'df64_round',
  { a: vec2fT },
  (p) => {
    const f = Let(df64_floor({ a: p.a }));
    const d = Let(df64_sub({ a: p.a, b: f }));
    const half = vec2(0.5, 0.0);
    const odd = Let(parityF32(f.x).add(parityF32(f.y)).eq(1.0));
    return df64_gt({ a: d, b: half })
      .or(df64_eq({ a: d, b: half }).and(odd))
      .select(df64_add({ a: f, b: vec2(1.0, 0.0) }), f);
  },
  { lintDisable: ['no-float-eq'] }, // exact tie and parity tests, not tolerances
);

const df64_narrow = fn('df64_narrow', { a: vec2fT }, (p) => p.a.x.add(p.a.y));

const dfLit = (x: number): ReadonlyNode<'vec2<f32>'> =>
  vec2(...splitF64(x)) as ReadonlyNode<'vec2<f32>'>;

const TWO_PI = dfLit(DF64_TRIG_CONSTANTS.TWO_PI);
const PI_2 = dfLit(DF64_TRIG_CONSTANTS.PI_2);
const PI_16 = dfLit(DF64_TRIG_CONSTANTS.PI_16);
const INV_FACT_3 = dfLit(DF64_TRIG_CONSTANTS.INV_FACT_3);
const INV_FACT_4 = dfLit(DF64_TRIG_CONSTANTS.INV_FACT_4);
const INV_FACT_5 = dfLit(DF64_TRIG_CONSTANTS.INV_FACT_5);
const INV_FACT_6 = dfLit(DF64_TRIG_CONSTANTS.INV_FACT_6);
const COS_TABLE = DF64_TRIG_CONSTANTS.COS_TABLE.map(dfLit);
const SIN_TABLE = DF64_TRIG_CONSTANTS.SIN_TABLE.map(dfLit);
const PI_2_HI = Math.fround(DF64_TRIG_CONSTANTS.PI_2);
const PI_16_HI = Math.fround(DF64_TRIG_CONSTANTS.PI_16);

const nintF32 = (x: ReadonlyNode<'f32'>): ReadonlyNode<'f32'> => floor(x.add(0.5));

const df64_nint = fn(
  'df64_nint',
  { a: vec2fT },
  (p) => {
    const hi = Let(nintF32(p.a.x));
    const loArm = df64_quickTwoSum({ a: hi, b: nintF32(p.a.y) });
    const tie = Let(abs(hi.sub(p.a.x)).eq(0.5).and(p.a.y.lt(0.0)).select(hi.sub(1.0), hi));
    return hi.eq(p.a.x).select(loArm, vec2(tie, 0.0));
  },
  { lintDisable: ['no-float-eq'] }, // exact integrality / x.5-tie tests
);

const df64_sin_taylor = fn('df64_sin_taylor', { a: vec2fT }, (p) => {
  const x = Let(df64_mul({ a: p.a, b: p.a }).neg());
  const r1 = Let(df64_mul({ a: p.a, b: x }));
  const s1 = Let(df64_add({ a: p.a, b: df64_mul({ a: r1, b: INV_FACT_3 }) }));
  const r2 = Let(df64_mul({ a: r1, b: x }));
  return df64_add({ a: s1, b: df64_mul({ a: r2, b: INV_FACT_5 }) });
});

const df64_cos_taylor = fn('df64_cos_taylor', { a: vec2fT }, (p) => {
  const x = Let(df64_mul({ a: p.a, b: p.a }).neg());
  const s0 = Let(df64_add({ a: dfLit(1), b: df64_mul({ a: x, b: dfLit(0.5) }) }));
  const r1 = Let(df64_mul({ a: x, b: x }));
  const s1 = Let(df64_add({ a: s0, b: df64_mul({ a: r1, b: INV_FACT_4 }) }));
  const r2 = Let(df64_mul({ a: r1, b: x }));
  return df64_add({ a: s1, b: df64_mul({ a: r2, b: INV_FACT_6 }) });
});

const reduceSinCos = (
  a: ReadonlyNode<'vec2<f32>'>,
): {
  qj: ReadonlyNode<'f32'>;
  sinPhi: ReadonlyNode<'vec2<f32>'>;
  cosPhi: ReadonlyNode<'vec2<f32>'>;
} => {
  const z = Let(df64_nint({ a: df64_div({ a, b: TWO_PI }) }));
  const r = Let(df64_sub({ a, b: df64_mul({ a: TWO_PI, b: z }) }));
  const qj = Let(floor(r.x.div(PI_2_HI).add(0.5)));
  const t1 = Let(df64_sub({ a: r, b: df64_mul({ a: PI_2, b: vec2(qj, 0.0) }) }));
  const qk = Let(floor(t1.x.div(PI_16_HI).add(0.5)));
  const t = Let(df64_sub({ a: t1, b: df64_mul({ a: PI_16, b: vec2(qk, 0.0) }) }));
  const sinT = Let(df64_sin_taylor({ a: t }));
  const cosT = Let(df64_cos_taylor({ a: t }));
  const kk = Let(abs(qk));
  const u = Let(pickByAbsK(kk, COS_TABLE, dfLit(1)));
  const vAbs = Let(pickByAbsK(kk, SIN_TABLE, dfLit(0)));
  const v = Let(qk.ge(0.0).select(vAbs, vAbs.neg()));
  const sinPhi = Let(df64_add({ a: df64_mul({ a: u, b: sinT }), b: df64_mul({ a: v, b: cosT }) }));
  const cosPhi = Let(df64_sub({ a: df64_mul({ a: u, b: cosT }), b: df64_mul({ a: v, b: sinT }) }));
  return { qj, sinPhi, cosPhi };
};

const df64_sin = fn(
  'df64_sin',
  { a: vec2fT },
  (p) => {
    const { qj, sinPhi, cosPhi } = reduceSinCos(p.a);
    return qj
      .eq(0.0)
      .select(sinPhi, qj.eq(1.0).select(cosPhi, qj.eq(-1.0).select(cosPhi.neg(), sinPhi.neg())));
  },
  { lintDisable: ['no-float-eq'] }, // exact integer-quadrant tests
);

const df64_cos = fn(
  'df64_cos',
  { a: vec2fT },
  (p) => {
    const { qj, sinPhi, cosPhi } = reduceSinCos(p.a);
    return qj
      .eq(0.0)
      .select(cosPhi, qj.eq(1.0).select(sinPhi.neg(), qj.eq(-1.0).select(sinPhi, cosPhi.neg())));
  },
  { lintDisable: ['no-float-eq'] },
);

function defVecHelpers(n: 2 | 3 | 4): FuncDecl[] {
  const vT: ShaderType = VEC_F32_T[n];
  const sT = structT(`DF64Vec${n}`);
  const LANES = 'xyzw'.slice(0, n).split('');
  type V = ReadonlyNode<'vec2<f32>'>;
  const asV = (x: ReadonlyNode): V => x as unknown as V;
  const pair = (hi: ReadonlyNode, lo: ReadonlyNode) => construct(sT, [hi, lo]);
  const hi = (x: ReadonlyNode): V => asV(member(x, 'hi', vT));
  const lo = (x: ReadonlyNode): V => asV(member(x, 'lo', vT));

  const twoSum = fn(`df64_v${n}_twoSum`, { a: vT, b: vT }, (raw) => {
    const [a, b] = [asV(raw.a), asV(raw.b)];
    const s = Let(a.add(b));
    const v = Let(s.mul(one).sub(a).mul(one));
    const e = Let(a.sub(s.sub(v).mul(one)).mul(one).add(b.sub(v)));
    return pair(s, e);
  });
  const quickTwoSum = fn(`df64_v${n}_quickTwoSum`, { a: vT, b: vT }, (raw) => {
    const [a, b] = [asV(raw.a), asV(raw.b)];
    const s = Let(a.add(b).mul(one));
    const e = Let(b.sub(s.sub(a).mul(one)));
    return pair(s, e);
  });
  const uT = VEC_U32_T[n];
  const split = fn(`df64_v${n}_split`, { a: vT }, (raw) => {
    const a = asV(raw.a);
    const words = callFn(`bitcastVec${n}U32`, uT, a).expr;
    const mask = construct(uT, [u32(SPLIT_MASK)]).expr;
    const kept = new Node({ op: 'binop', type: uT, bop: '&', a: words, b: mask });
    const h = Let(asV(callFn(`bitcastVec${n}F32`, vT, kept)));
    const l = Let(a.mul(one).sub(h));
    return pair(h, l);
  });
  const twoProd = fn(`df64_v${n}_twoProd`, { a: vT, b: vT }, (raw) => {
    const [tinyA, tinyB] = [Let(tinyLanes(n, raw.a)), Let(tinyLanes(n, raw.b))];
    const { up } = DF64_RANGE.factor;
    const a = Let(asV(raw.a).mul(asV(scaleLanes(n, tinyA, up))));
    const b = Let(asV(raw.b).mul(asV(scaleLanes(n, tinyB, up))));
    const prod = Let(a.mul(b));
    const aS = Let(split({ a }));
    const bS = Let(split({ a: b }));
    const e = Let(
      hi(aS)
        .mul(hi(bS))
        .sub(prod)
        .add(hi(aS).mul(lo(bS)))
        .add(lo(aS).mul(hi(bS)))
        .add(lo(aS).mul(lo(bS))),
    );
    const back = Let(asV(scaleLanes(n, tinyA, 1 / up)).mul(asV(scaleLanes(n, tinyB, 1 / up))));
    return pair(prod.mul(back), e.mul(back));
  });
  const sumOf = (a: ReadonlyNode, b: ReadonlyNode) => {
    const s1 = Let(twoSum({ a: hi(a), b: hi(b) }));
    const t = Let(twoSum({ a: lo(a), b: lo(b) }));
    const s2 = Let(lo(s1).add(hi(t)));
    const r1 = Let(quickTwoSum({ a: hi(s1), b: s2 }));
    const s3 = Let(lo(r1).add(lo(t)));
    return { first: hi(s1), pair: Let(quickTwoSum({ a: hi(r1), b: s3 })) };
  };
  const productOf = (a: ReadonlyNode, b: ReadonlyNode) => {
    const p0 = Let(twoProd({ a: hi(a), b: hi(b) }));
    const r1 = Let(quickTwoSum({ a: hi(p0), b: lo(p0).add(hi(a).mul(lo(b))) }));
    const second = lo(r1).add(lo(a).mul(hi(b)));
    return { first: hi(p0), pair: Let(quickTwoSum({ a: hi(r1), b: second })) };
  };
  const checked = ({ first, pair: r }: { first: V; pair: ReadonlyNode }) =>
    planesUnlessPastRange(n, [first, hi(r)], r, first.mul(2.0));
  const operands = { a: sT, b: sT };
  const add = fn(`df64_v${n}_add`, operands, (p) => checked(sumOf(p.a, p.b)));
  const sub = fn(`df64_v${n}_sub`, operands, (p) =>
    add({ a: p.a, b: pair(hi(p.b).neg(), lo(p.b).neg()) }),
  );
  const mul = fn(`df64_v${n}_mul`, operands, (p) => checked(productOf(p.a, p.b)));
  const addInRange = fn(`df64_v${n}_addInRange`, operands, (p) => sumOf(p.a, p.b).pair);
  const mulInRange = fn(`df64_v${n}_mulInRange`, operands, (p) => productOf(p.a, p.b).pair);
  const div = fn(`df64_v${n}_div`, operands, (p) => {
    const scales = LANES.map((c) =>
      Let(df64_quotientScale({ a: member(hi(p.a), c, f32T), b: member(hi(p.b), c, f32T) })),
    );
    const scaled = (x: ReadonlyNode, which: 'x' | 'y' | 'z') => {
      const by = Let(
        asV(
          construct(
            vT,
            scales.map((scale) => scale[which]),
          ),
        ),
      );
      return Let(pair(hi(x).mul(by), lo(x).mul(by)));
    };
    const [a, b] = [scaled(p.a, 'x'), scaled(p.b, 'y')];
    const xn = Let(one.div(hi(b)));
    const yn = Let(pair(hi(a).mul(xn), lo(a).mul(xn)));
    const back = Let(mulInRange({ a: b, b: yn }));
    const diff = Let(hi(addInRange({ a, b: pair(hi(back).neg(), lo(back).neg()) })));
    const near = Let(addInRange({ a: yn, b: twoProd({ a: xn, b: diff }) }));
    const q = scaled(planesUnlessPastRange(n, [diff, hi(yn)], near, hi(yn)), 'z');
    return planesUnlessPastRange(n, [hi(q)], q, hi(q));
  });

  type P = ReadonlyNode<'vec2<f32>'>;
  const laneOf = (x: ReadonlyNode, c: string): P =>
    vec2(member(member(x, 'hi', vT), c, f32T), member(member(x, 'lo', vT), c, f32T)) as P;
  const gather = (ls: readonly ReadonlyNode[]): Node =>
    pair(
      construct(
        vT,
        ls.map((l) => member(l, 'x', f32T)),
      ),
      construct(
        vT,
        ls.map((l) => member(l, 'y', f32T)),
      ),
    );

  const vAbs = fn(`df64_v${n}_abs`, { a: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_abs({ a: laneOf(p.a, c) })))),
  );
  const vMin = fn(`df64_v${n}_min`, { a: sT, b: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_min({ a: laneOf(p.a, c), b: laneOf(p.b, c) })))),
  );
  const vMax = fn(`df64_v${n}_max`, { a: sT, b: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_max({ a: laneOf(p.a, c), b: laneOf(p.b, c) })))),
  );
  const vMix = fn(`df64_v${n}_mix`, { a: sT, b: sT, t: f32T }, (p) =>
    gather(LANES.map((c) => Let(df64_mix({ a: laneOf(p.a, c), b: laneOf(p.b, c), t: p.t })))),
  );
  const vFloor = fn(`df64_v${n}_floor`, { a: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_floor({ a: laneOf(p.a, c) })))),
  );
  const vFract = fn(`df64_v${n}_fract`, { a: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_fract({ a: laneOf(p.a, c) })))),
  );
  const vRound = fn(`df64_v${n}_round`, { a: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_round({ a: laneOf(p.a, c) })))),
  );
  const vSin = fn(`df64_v${n}_sin`, { a: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_sin({ a: laneOf(p.a, c) })))),
  );
  const vCos = fn(`df64_v${n}_cos`, { a: sT }, (p) =>
    gather(LANES.map((c) => Let(df64_cos({ a: laneOf(p.a, c) })))),
  );
  const scaledLength = (v: ReadonlyNode) => {
    const raw = LANES.map((c) => Let(laneOf(v, c)));
    const largest = raw.map((l) => abs(l.x)).reduce((x, y) => max(x, y));
    const scale = Let(df64_lengthScale({ largest }));
    const lanes = raw.map((l) => Let(l.mul(scale)));
    const squares = lanes.map((a): P => df64_sqr({ a }));
    const length = Let(df64_sqrt({ a: squares.reduce((x, y) => df64_add({ a: x, b: y })) }));
    return { lanes, length, scale };
  };
  const vLength = fn(`df64_v${n}_length`, { a: sT }, (p) => {
    const { length, scale } = scaledLength(p.a);
    return scaledBack(length, lengthUnscale(scale));
  });
  const vNormalize = fn(`df64_v${n}_normalize`, { a: sT }, (p) => {
    const { lanes, length } = scaledLength(p.a);
    return gather(lanes.map((a) => Let(df64_div({ a, b: length }))));
  });

  const compareLanes = (name: string, lane: typeof df64_lt) =>
    fn(`df64_v${n}_${name}`, { a: sT, b: sT }, (p) =>
      construct(
        VEC_BOOL_T[n],
        LANES.map((c) => lane({ a: laneOf(p.a, c), b: laneOf(p.b, c) })),
      ),
    );
  const vLt = compareLanes('lt', df64_lt);
  const vGt = compareLanes('gt', df64_gt);
  const vLe = compareLanes('le', df64_le);
  const vGe = compareLanes('ge', df64_ge);
  const vEq = compareLanes('eq', df64_eq);
  const vNe = compareLanes('ne', df64_ne);

  return [
    twoSum.decl,
    quickTwoSum.decl,
    split.decl,
    twoProd.decl,
    add.decl,
    addInRange.decl,
    sub.decl,
    mul.decl,
    mulInRange.decl,
    div.decl,
    vAbs.decl,
    vMin.decl,
    vMax.decl,
    vMix.decl,
    vFloor.decl,
    vFract.decl,
    vRound.decl,
    vSin.decl,
    vCos.decl,
    vLength.decl,
    vNormalize.decl,
    vLt.decl,
    vGt.decl,
    vLe.decl,
    vGe.decl,
    vEq.decl,
    vNe.decl,
  ];
}

export const DF64_ORDER: readonly FuncDecl[] = [
  df64_quotientScale.decl,
  df64_rootScale.decl,
  df64_lengthScale.decl,
  df64_mixScale.decl,
  df64_twoSum.decl,
  df64_quickTwoSum.decl,
  df64_split.decl,
  df64_twoProd.decl,
  df64_twoSqr.decl,
  df64_add.decl,
  df64_addInRange.decl,
  df64_sub.decl,
  df64_mul.decl,
  df64_mulInRange.decl,
  df64_sqr.decl,
  df64_div.decl,
  df64_sqrt.decl,
  df64_lt.decl,
  df64_gt.decl,
  df64_le.decl,
  df64_ge.decl,
  df64_eq.decl,
  df64_ne.decl,
  df64_abs.decl,
  df64_min.decl,
  df64_max.decl,
  df64_mix.decl,
  df64_floor.decl,
  df64_fract.decl,
  df64_round.decl,
  df64_narrow.decl,
  df64_nint.decl,
  df64_sin_taylor.decl,
  df64_cos_taylor.decl,
  df64_sin.decl,
  df64_cos.decl,
  ...defVecHelpers(2),
  ...defVecHelpers(3),
  ...defVecHelpers(4),
  ...defMatHelpers(2),
  ...defMatHelpers(3),
  ...defMatHelpers(4),
];

export const DF64_FNS: ReadonlyMap<string, FuncDecl> = new Map(DF64_ORDER.map((d) => [d.name, d]));
