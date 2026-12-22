import {
  abs,
  construct,
  f32T,
  fn,
  Let,
  max,
  Node,
  u32,
  type FuncDecl,
  type ReadonlyNode,
} from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import {
  df64_inverseSqrt,
  df64_sqrt,
  df64_twoSum,
  one,
  opaqueZero,
  SPLIT_MASK,
} from './arithmetic.js';
import type { Pair } from './pair.js';
import { ONE_STEP_PAST, planesUnlessPastRange, scaledBack, unlessPastRange } from './past-range.js';
import { DF64_RANGE, unitScale } from './range.js';
import { scaleLanes, tinyLanes } from './tiny-lanes.js';
import {
  fromPlanes,
  lanesOf,
  laneWord,
  pairVecT,
  planeOf,
  VEC_F32_T,
  VEC_U32_T,
  type Width,
} from './vector-types.js';

type Plane = Pair;
const asPlane = (x: ReadonlyNode): Plane => x as unknown as Plane;

export function vectorHelpers(n: Width) {
  const vT = VEC_F32_T[n];
  const uT = VEC_U32_T[n];
  const sT = pairVecT(n);
  const lanes = lanesOf(n);
  const pair = (hi: ReadonlyNode, lo: ReadonlyNode) => fromPlanes(n, hi, lo);
  const hi = (x: ReadonlyNode): Plane => planeOf(n, x, 'hi');
  const lo = (x: ReadonlyNode): Plane => planeOf(n, x, 'lo');

  const twoSum = fn(`df64_v${n}_twoSum`, { a: vT, b: vT }, (raw) => {
    const [a, b] = [asPlane(raw.a), asPlane(raw.b)];
    const s = Let(a.add(b));
    const v = Let(s.mul(one).sub(a).mul(one));
    const e = Let(a.sub(s.sub(v).mul(one)).mul(one).add(b.sub(v)));
    return pair(s, e);
  });
  const quickTwoSum = fn(`df64_v${n}_quickTwoSum`, { a: vT, b: vT }, (raw) => {
    const [a, b] = [asPlane(raw.a), asPlane(raw.b)];
    const s = Let(a.add(b).mul(one));
    const e = Let(b.sub(s.sub(a).mul(one)));
    return pair(s, e);
  });
  const split = fn(`df64_v${n}_split`, { a: vT }, (raw) => {
    const a = asPlane(raw.a);
    const kept = new Node({
      op: 'binop',
      type: uT,
      bop: '&',
      a: callFn(`bitcastVec${n}U32`, uT, a).expr,
      b: construct(uT, [u32(SPLIT_MASK)]).expr,
    });
    const h = Let(asPlane(callFn(`bitcastVec${n}F32`, vT, kept)));
    const l = Let(a.mul(one).sub(h));
    return pair(h, l);
  });
  // Why: a device that flushes gives 0 for the low part of a factor below 2^-102. The high part is
  // read back from the low one, so it is then the whole factor.
  const twoProdInRange = fn(`df64_v${n}_twoProdInRange`, { a: vT, b: vT }, (raw) => {
    const [a, b] = [asPlane(raw.a), asPlane(raw.b)];
    const prod = Let(a.mul(b));
    const [aLow, bLow] = [Let(lo(split({ a }))), Let(lo(split({ a: b })))];
    const [aHigh, bHigh] = [Let(a.sub(aLow)), Let(b.sub(bLow))];
    const e = Let(
      aHigh.mul(bHigh).sub(prod).add(aHigh.mul(bLow)).add(aLow.mul(bHigh)).add(aLow.mul(bLow)),
    );
    return pair(prod, e);
  });
  const twoProd = fn(`df64_v${n}_twoProd`, { a: vT, b: vT }, (raw) => {
    const [tinyA, tinyB] = [Let(tinyLanes(n, raw.a)), Let(tinyLanes(n, raw.b))];
    const { up } = DF64_RANGE.factor;
    const scaled = (x: ReadonlyNode, tiny: ReadonlyNode): Plane =>
      asPlane(x).mul(asPlane(scaleLanes(n, tiny, up)));
    const r = Let(twoProdInRange({ a: scaled(raw.a, tinyA), b: scaled(raw.b, tinyB) }));
    const back = Let(
      asPlane(scaleLanes(n, tinyA, 1 / up)).mul(asPlane(scaleLanes(n, tinyB, 1 / up))),
    );
    return pair(hi(r).mul(back), lo(r).mul(back));
  });
  const add = fn(`df64_v${n}_add`, { a: sT, b: sT }, (p) => {
    const s1 = Let(twoSum({ a: hi(p.a), b: hi(p.b) }));
    const t = Let(twoSum({ a: lo(p.a), b: lo(p.b) }));
    const r1 = Let(quickTwoSum({ a: hi(s1), b: lo(s1).add(hi(t)) }));
    const sum = quickTwoSum({ a: hi(r1), b: lo(r1).add(lo(t)) });
    return planesUnlessPastRange(n, sum, hi(s1).mul(ONE_STEP_PAST));
  });
  const sub = fn(`df64_v${n}_sub`, { a: sT, b: sT }, (p) =>
    add({ a: p.a, b: pair(hi(p.b).neg(), lo(p.b).neg()) }),
  );
  const settle = fn(`df64_v${n}_settle`, { a: sT }, ({ a }) => {
    const zeros = (): ReadonlyNode => construct(vT, [opaqueZero()]);
    return add({ a, b: pair(zeros(), zeros()) });
  });
  const scale = fn(`df64_v${n}_scale`, { a: sT, by: f32T }, ({ a, by }) => {
    const high = Let(hi(a).mul(by));
    return planesUnlessPastRange(n, pair(high, lo(a).mul(by)), high);
  });
  const mul = fn(`df64_v${n}_mul`, { a: sT, b: sT }, (p) => {
    const p0 = Let(twoProd({ a: hi(p.a), b: hi(p.b) }));
    const r1 = Let(quickTwoSum({ a: hi(p0), b: lo(p0).add(hi(p.a).mul(lo(p.b))) }));
    const product = quickTwoSum({ a: hi(r1), b: lo(r1).add(lo(p.a).mul(hi(p.b))) });
    return planesUnlessPastRange(n, product, hi(p0).mul(2.0));
  });

  const narrow = fn(`df64_v${n}_narrow`, { a: sT }, ({ a }) => hi(a).add(lo(a)));

  const dot = fn(`df64_v${n}_dot`, { a: sT, b: sT }, ({ a, b }) => {
    const products = Let(twoProdInRange({ a: hi(a), b: hi(b) }));
    const cross = hi(a)
      .mul(lo(b))
      .add(lo(a).mul(hi(b)));
    const lows = Let(lo(products).add(cross.mul(one)).mul(one));
    const [first, ...others] = lanes;
    let sum = laneWord(hi(products), first!);
    let low = laneWord(lows, first!);
    for (const c of others) {
      const next = Let(df64_twoSum({ a: sum, b: laneWord(hi(products), c) }));
      sum = next.x;
      low = Let(low.add(next.y.add(laneWord(lows, c))));
    }
    return unlessPastRange(df64_twoSum({ a: sum, b: low }), sum.mul(2.0));
  });

  const scaledToUnit = (v: ReadonlyNode) => {
    const { down, up } = unitScale(
      lanes.map((c) => abs(laneWord(hi(v), c))).reduce((x, y) => max(x, y)),
    );
    return { up, scaled: Let(pair(hi(v).mul(down), lo(v).mul(down))) };
  };
  const length = fn(`df64_v${n}_length`, { a: sT }, ({ a }) => {
    const { up, scaled } = scaledToUnit(a);
    return scaledBack(df64_sqrt({ a: dot({ a: scaled, b: scaled }) as Pair }), up);
  });
  const normalize = fn(`df64_v${n}_normalize`, { a: sT }, ({ a }) => {
    const { scaled } = scaledToUnit(a);
    const inverse = Let(df64_inverseSqrt({ a: dot({ a: scaled, b: scaled }) as Pair }));
    const splat = (x: ReadonlyNode) => construct(vT, [x]);
    return mul({ a: scaled, b: pair(splat(inverse.x), splat(inverse.y)) });
  });

  return {
    twoSum,
    quickTwoSum,
    split,
    twoProdInRange,
    twoProd,
    add,
    sub,
    settle,
    scale,
    mul,
    narrow,
    dot,
    length,
    normalize,
  };
}

const MADE = new Map<Width, ReadonlyMap<string, FuncDecl>>();
export function vectorHelper(n: Width, name: string): FuncDecl | undefined {
  let made = MADE.get(n);
  if (made === undefined) {
    made = new Map(Object.values(vectorHelpers(n)).map(({ decl }) => [decl.name, decl]));
    MADE.set(n, made);
  }
  return made.get(name);
}
