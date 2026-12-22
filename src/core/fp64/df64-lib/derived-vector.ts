import {
  construct,
  dot,
  f64T,
  fn,
  Let,
  Node,
  sqrt,
  u32T,
  type FuncDecl,
  type ReadonlyNode,
  type ShaderType,
} from '../../ir/index.js';
import { laneOf, literal, vec64Of, type F64, type Vec64 } from './f64-terms.js';
import { lanesOf, VEC_BOOL_T, type Width } from './vector-types.js';

const lanesT = (lanes: number): ShaderType => (lanes === 1 ? f64T : vec64Of(lanes as Width));

function gathered(n: Width, name: string, widths: readonly number[]): FuncDecl {
  const params = Object.fromEntries(widths.map((lanes, i) => [`p${i}`, lanesT(lanes)]));
  return fn(name, params, (args) => construct(vec64Of(n), Object.values(args))).decl;
}

const picked = (n: Width, name: string, lanes: string): FuncDecl =>
  fn(
    name,
    { a: vec64Of(n) },
    ({ a }) => new Node({ op: 'member', type: lanesT(lanes.length), base: a.expr, field: lanes }),
  ).decl;

const VECTOR: Readonly<Record<string, (n: Width) => FuncDecl>> = {
  neg: (n) => fn(`df64_v${n}_neg`, { a: vec64Of(n) }, ({ a }) => (a as Vec64).neg()).decl,
  lane: (n) =>
    fn(
      `df64_v${n}_lane`,
      { a: vec64Of(n), at: u32T },
      ({ a, at }) => new Node({ op: 'index', type: f64T, base: a.expr, idx: at.expr }),
    ).decl,
  select: (n) =>
    fn(
      `df64_v${n}_select`,
      { no: vec64Of(n), yes: vec64Of(n), chosen: VEC_BOOL_T[n] },
      ({ no, yes, chosen }) =>
        new Node({
          op: 'select',
          type: vec64Of(n),
          cond: chosen.expr,
          ifTrue: yes.expr,
          ifFalse: no.expr,
        }),
    ).decl,
  cross: (n) =>
    fn(`df64_v${n}_cross`, { a: vec64Of(n), b: vec64Of(n) }, ({ a, b }) =>
      construct(
        vec64Of(n),
        ['yz', 'zx', 'xy'].map((axes) => {
          const [c, d] = [axes[0]!, axes[1]!];
          return laneOf(a, c)
            .mul(laneOf(b, d))
            .sub(laneOf(a, d).mul(laneOf(b, c)));
        }),
      ),
    ).decl,
  reflect: (n) =>
    fn(`df64_v${n}_reflect`, { i: vec64Of(n), normal: vec64Of(n) }, (p) => {
      const [i, normal] = [p.i as Vec64, p.normal as Vec64];
      return i.sub(normal.mul(dot(normal, i).mul(2)));
    }).decl,
  refract: (n) =>
    fn(`df64_v${n}_refract`, { i: vec64Of(n), normal: vec64Of(n), eta: f64T }, (p) => {
      const [i, normal, eta] = [p.i as Vec64, p.normal as Vec64, p.eta as F64];
      const along = Let(dot(normal, i));
      const k = Let(literal(1).sub(eta.mul(eta).mul(literal(1).sub(along.mul(along)))));
      const bent: Vec64 = Let(i.mul(eta).sub(normal.mul(eta.mul(along).add(sqrt(k)))));
      const none = construct(
        vec64Of(n),
        lanesOf(n).map(() => literal(0)),
      ) as unknown as Vec64;
      return k.lt(0).select(none, bent);
    }).decl,
  faceForward: (n) =>
    fn(
      `df64_v${n}_faceForward`,
      { normal: vec64Of(n), i: vec64Of(n), reference: vec64Of(n) },
      (p) => {
        const [normal, i, reference] = [p.normal as Vec64, p.i as Vec64, p.reference as Vec64];
        const away: ReadonlyNode<'bool'> = dot(reference, i).lt(0);
        return away.select(normal, normal.neg());
      },
    ).decl,
};

export function derivedVector(n: Width, name: string): FuncDecl | undefined {
  const [, widths, lanes] = /^(?:of(\d+)|pick_(\w+))$/.exec(name) ?? [];
  const helper = `df64_v${n}_${name}`;
  if (widths !== undefined) return gathered(n, helper, [...widths].map(Number));
  if (lanes !== undefined) return picked(n, helper, lanes);
  return VECTOR[name]?.(n);
}
