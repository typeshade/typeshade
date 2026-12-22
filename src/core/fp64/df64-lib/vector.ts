import {
  abs,
  construct,
  fn,
  Let,
  max,
  Node,
  u32,
  vec2uT,
  vec3uT,
  vec4uT,
  type FuncDecl,
  type ReadonlyNode,
} from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { df64_inverseSqrt, df64_sqrt, df64_twoSum, one, SPLIT_MASK } from './arithmetic.js';
import type { Pair } from './pair.js';
import { planesUnlessPastRange, unlessPastRange } from './past-range.js';
import { df64_lengthScale, df64_splitRounding, lengthUnscale } from './range.js';
import {
  fromPlanes,
  lanesOf,
  laneWord,
  pairVecT,
  planeOf,
  VEC_F32_T,
  type Width,
} from './vector-types.js';

const VEC_U32_T = { 2: vec2uT, 3: vec3uT, 4: vec4uT } as const;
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
  const bits = (bop: '+' | '&', a: ReadonlyNode, b: ReadonlyNode): Node =>
    new Node({ op: 'binop', type: uT, bop, a: a.expr, b: b.expr });
  const split = fn(`df64_v${n}_split`, { a: vT, rounding: uT }, (raw) => {
    const a = asPlane(raw.a);
    const mask = construct(uT, [u32(SPLIT_MASK)]);
    const kept = bits('&', bits('+', callFn(`bitcastVec${n}U32`, uT, a), raw.rounding), mask);
    const h = Let(asPlane(callFn(`bitcastVec${n}F32`, vT, kept)));
    const l = Let(a.mul(one).sub(h));
    return pair(h, l);
  });
  const twoProd = fn(`df64_v${n}_twoProd`, { a: vT, b: vT }, (raw) => {
    const [a, b] = [asPlane(raw.a), asPlane(raw.b)];
    const prod = Let(a.mul(b));
    const roundings = lanes.map((c) => df64_splitRounding({ product: laneWord(prod, c) }));
    const rounding = Let(construct(uT, roundings));
    const aS = Let(split({ a, rounding }));
    const bS = Let(split({ a: b, rounding }));
    const e = Let(
      hi(aS)
        .mul(hi(bS))
        .sub(prod)
        .add(hi(aS).mul(lo(bS)))
        .add(lo(aS).mul(hi(bS)))
        .add(lo(aS).mul(lo(bS))),
    );
    return pair(prod, e);
  });
  const add = fn(`df64_v${n}_add`, { a: sT, b: sT }, (p) => {
    const s1 = Let(twoSum({ a: hi(p.a), b: hi(p.b) }));
    const t = Let(twoSum({ a: lo(p.a), b: lo(p.b) }));
    const s2 = Let(lo(s1).add(hi(t)));
    const r1 = Let(quickTwoSum({ a: hi(s1), b: s2 }));
    const s3 = Let(lo(r1).add(lo(t)));
    return planesUnlessPastRange(n, hi(s1), quickTwoSum({ a: hi(r1), b: s3 }), hi(s1));
  });
  const sub = fn(`df64_v${n}_sub`, { a: sT, b: sT }, (p) =>
    add({ a: p.a, b: pair(hi(p.b).neg(), lo(p.b).neg()) }),
  );
  const mul = fn(`df64_v${n}_mul`, { a: sT, b: sT }, (p) => {
    const p0 = Let(twoProd({ a: hi(p.a), b: hi(p.b) }));
    const r1 = Let(quickTwoSum({ a: hi(p0), b: lo(p0).add(hi(p.a).mul(lo(p.b))) }));
    const corrected = quickTwoSum({
      a: hi(r1),
      b: lo(r1).add(lo(p.a).mul(hi(p.b))),
    });
    return planesUnlessPastRange(n, hi(p0), corrected, hi(p0));
  });

  const dot = fn(`df64_v${n}_dot`, { a: sT, b: sT }, ({ a, b }) => {
    const products = Let(twoProd({ a: hi(a), b: hi(b) }));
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
    return unlessPastRange(sum, df64_twoSum({ a: sum, b: low }), sum);
  });

  const scaledToUnit = (v: ReadonlyNode) => {
    const largest = lanes.map((c) => abs(laneWord(hi(v), c))).reduce((x, y) => max(x, y));
    const scale = Let(df64_lengthScale({ largest }));
    return { scale, scaled: Let(pair(hi(v).mul(scale), lo(v).mul(scale))) };
  };
  const length = fn(`df64_v${n}_length`, { a: sT }, ({ a }) => {
    const { scale, scaled } = scaledToUnit(a);
    const root = df64_sqrt({ a: dot({ a: scaled, b: scaled }) as Pair });
    return Let(root).mul(lengthUnscale(scale));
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
    twoProd,
    add,
    sub,
    mul,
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
