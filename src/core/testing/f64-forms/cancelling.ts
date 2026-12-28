import { boolT, f64T, type Expr, type ShaderType } from '../../ir/index.js';
import {
  absolute,
  between,
  calls,
  EXACT,
  mat64,
  operates,
  relative,
  returns,
  sampled,
  signedPowersFrom,
  UNIT_SIZED,
  vec64,
  type F64Form,
  type Lanes,
  type Random,
  type Value,
} from './form.js';

type Numbers = readonly number[];

const ANY = signedPowersFrom(-30, 30);

const near =
  (x: number) =>
  (random: Random): number =>
    x * (1 + between(-1, 1)(random) * 2 ** -(5 + Math.floor(random() * 44)));

const binop = (type: ShaderType, bop: '-' | '*' | '/', a: Expr, b: Expr): Expr => ({
  op: 'binop',
  type,
  bop,
  a,
  b,
});
const call = (fn: string, ...args: readonly Expr[]): Expr => ({ op: 'call', type: f64T, fn, args });

function twoNear(random: Random): readonly [number, number] {
  const a = sampled(f64T, ANY, random) as number;
  return [a, sampled(f64T, near(a), random) as number];
}

const withDifference = (random: Random): readonly Value[] => {
  const [a, b] = twoNear(random);
  return [a, b, a - b];
};

export const CANCELLING_SCALARS: readonly F64Form[] = [
  {
    name: 'sub_near',
    params: [f64T, f64T],
    ret: f64T,
    body: operates('-'),
    sample: twoNear,
    within: EXACT,
  },
  {
    name: 'add_near',
    params: [f64T, f64T],
    ret: f64T,
    body: operates('+'),
    sample: (random) => {
      const [a, b] = twoNear(random);
      return [a, -b];
    },
    within: EXACT,
  },
  {
    name: 'difference_equals',
    params: [f64T, f64T, f64T],
    ret: boolT,
    body: returns(([a, b, c]) => ({
      op: 'compare',
      type: boolT,
      cop: '==',
      a: binop(f64T, '-', a!, b!),
      b: c!,
    })),
    sample: withDifference,
    within: EXACT,
  },
  {
    name: 'over_difference',
    params: [f64T, f64T, f64T],
    ret: f64T,
    body: returns(([a, b, c]) => binop(f64T, '/', c!, binop(f64T, '-', a!, b!))),
    sample: withDifference,
    within: relative(46),
  },
];

const dot = (a: Numbers, b: Numbers): number => a.reduce((sum, x, i) => sum + x * b[i]!, 0);
const vectorOf = (n: Lanes, random: Random): Numbers =>
  sampled(vec64(n), UNIT_SIZED, random) as Numbers;

function across(n: Lanes, random: Random): readonly [Numbers, Numbers] {
  const [v, other] = [vectorOf(n, random), vectorOf(n, random)];
  const along = dot(v, other) / dot(v, v);
  let lane = 0;
  const rest = (): number => other[lane]! - along * v[lane++]!;
  return [v, sampled(vec64(n), rest, random) as Numbers];
}

export const cancellingVectors = (n: Lanes): readonly F64Form[] => {
  const v = vec64(n);
  return [
    {
      name: `v${n}_dot_across`,
      params: [v, v],
      ret: f64T,
      body: calls('dot'),
      sample: (random) => across(n, random),
      within: absolute(41),
    },
    {
      name: `v${n}_distance_near`,
      params: [v, v],
      ret: f64T,
      body: calls('distance'),
      sample: (random) => {
        const a = vectorOf(n, random);
        let lane = 0;
        return [a, sampled(v, (r) => near(a[lane++]!)(r), random)];
      },
      within: relative(43),
    },
  ];
};

export const cancellingMatrices = (n: Lanes): readonly F64Form[] => {
  const [m, v] = [mat64(n, n), vec64(n)];
  return [
    {
      name: `m${n}x${n}_turned_length`,
      params: [m, v],
      ret: f64T,
      body: returns(([a, b]) => call('length', binop(v, '*', a!, b!))),
      sample: (random) => {
        const angle = between(-Math.PI, Math.PI)(random);
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const turn = Array.from({ length: n * n }, (_, i): number => (i % (n + 1) === 0 ? 1 : 0));
        [turn[0], turn[1], turn[n], turn[n + 1]] = [c, -s, s, c];
        const size = between(0.25, 4)(random);
        const point = Array.from({ length: n }, (_, i) => [size * c, size * s][i] ?? 0);
        let [entry, lane] = [0, 0];
        return [sampled(m, () => turn[entry++]!, random), sampled(v, () => point[lane++]!, random)];
      },
      within: relative(43),
    },
  ];
};

export const CANCELLING_FORMS: readonly F64Form[] = [
  ...CANCELLING_SCALARS,
  ...([2, 3, 4] as const).flatMap((n) => [...cancellingVectors(n), ...cancellingMatrices(n)]),
];
