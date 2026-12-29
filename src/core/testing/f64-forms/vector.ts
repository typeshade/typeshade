import { LANE_LETTERS } from '../../ir/lanes.js';
import { boolT, f64T, i32T, type Expr, type ShaderType, type Stmt } from '../../ir/index.js';
import {
  absolute,
  between,
  calls,
  EXACT,
  operates,
  relative,
  returns,
  sampled,
  signedPowersFrom,
  UNIT_SIZED,
  vec64,
  wholeBelow,
  type F64Form,
  type Lanes,
  type Sampler,
  type Tolerance,
} from './form.js';
import { cancellingVectors } from './cancelling.js';
import { productSums } from './product-sums.js';

export const WIDTHS = [2, 3, 4] as const;

export function shapedForm(
  name: string,
  params: readonly ShaderType[],
  ret: ShaderType,
  body: F64Form['body'],
  within: Tolerance = absolute(42),
  samplers: readonly Sampler[] = [],
): F64Form {
  const sample: F64Form['sample'] = (random) =>
    params.map((t, i) => sampled(t, samplers[i] ?? UNIT_SIZED, random));
  return { name, params, ret, body, sample, within };
}

export const written = (
  type: ShaderType,
  writes: (place: Expr, args: readonly Expr[]) => readonly Stmt[],
): F64Form['body'] => {
  const place: Expr = { op: 'varref', type, name: 'place' };
  return (args) => [
    { s: 'var', name: 'place', type, init: args[0]! },
    ...writes(place, args),
    { s: 'return', expr: place },
  ];
};

const lane = (base: Expr, field: string): Expr => ({ op: 'member', type: f64T, base, field });
const laneAt = (base: Expr, idx: Expr): Expr => ({ op: 'index', type: f64T, base, idx });
const construct = (type: ShaderType, args: Expr[]): Expr => ({ op: 'construct', type, args });
const literal = (value: number): Expr => ({ op: 'lit', type: f64T, value });

const LANEWISE: Readonly<Record<string, readonly [Tolerance, ...(Sampler | undefined)[]]>> = {
  abs: [EXACT, undefined],
  atan2: [relative(44), undefined, undefined],
  ceil: [EXACT, undefined],
  clamp: [EXACT, undefined, between(-1, 0), between(0, 1)],
  cos: [absolute(44), undefined],
  degrees: [relative(44), undefined],
  exp: [relative(44), undefined],
  floor: [EXACT, undefined],
  fma: [absolute(42), undefined, undefined, undefined],
  fract: [absolute(48), undefined],
  max: [EXACT, undefined, undefined],
  min: [EXACT, undefined, undefined],
  mix: [absolute(41), undefined, undefined, between(0, 1)],
  mod: [absolute(40), undefined, undefined],
  round: [EXACT, undefined],
  saturate: [EXACT, undefined],
  sign: [EXACT, undefined],
  sin: [absolute(44), undefined],
  smoothstep: [absolute(43), between(0, 1), between(1.5, 2), undefined],
  sqrt: [relative(47), between(0.25, 4)],
  step: [EXACT, undefined, undefined],
  tanh: [relative(43), undefined],
  trunc: [EXACT, undefined],
};

function lanewise(n: Lanes): readonly F64Form[] {
  const v = vec64(n);
  return Object.entries(LANEWISE).map(([fn, [within, ...samplers]]) => {
    const given = samplers.map((s) => s ?? UNIT_SIZED);
    const params = samplers.map(() => v);
    return shapedForm(`v${n}_${fn}`, params, v, calls(fn, v), within, given);
  });
}

function geometric(n: Lanes): readonly F64Form[] {
  const v = vec64(n);
  const unit = (x: Expr): Expr => ({ op: 'call', type: v, fn: 'normalize', args: [x] });
  const refracted = returns(([i, normal, eta]) => ({
    op: 'call',
    type: v,
    fn: 'refract',
    args: [unit(i!), unit(normal!), eta!],
  }));
  const forms = [
    shapedForm(`v${n}_dot`, [v, v], f64T, calls('dot')),
    shapedForm(`v${n}_length`, [v], f64T, calls('length')),
    shapedForm(`v${n}_distance`, [v, v], f64T, calls('distance')),
    shapedForm(`v${n}_normalize`, [v], v, calls('normalize', v)),
    shapedForm(`v${n}_reflect`, [v, v], v, calls('reflect', v), absolute(39)),
    shapedForm(`v${n}_faceForward`, [v, v, v], v, calls('faceForward', v), EXACT),
    shapedForm(`v${n}_refract`, [v, v, f64T], v, refracted, absolute(40), [
      UNIT_SIZED,
      UNIT_SIZED,
      between(0.5, 0.9),
    ]),
  ];
  return n === 3 ? [...forms, shapedForm('v3_cross', [v, v], v, calls('cross', v))] : forms;
}

function operators(n: Lanes): readonly F64Form[] {
  const v = vec64(n);
  const names = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'rem' } as const;
  return (Object.keys(names) as (keyof typeof names)[]).flatMap((bop) => [
    shapedForm(`v${n}_${names[bop]}`, [v, v], v, operates(bop, v)),
    shapedForm(`v${n}_${names[bop]}_scalar`, [v, f64T], v, operates(bop, v)),
    shapedForm(`scalar_${names[bop]}_v${n}`, [f64T, v], v, operates(bop, v)),
  ]);
}

function built(n: Lanes): readonly F64Form[] {
  const v = vec64(n);
  const scalars = LANE_LETTERS.slice(0, n)
    .split('')
    .map(() => f64T);
  const nested = [vec64(2), ...scalars.slice(2)];
  const spread = [f64T, vec64((n - 1) as Lanes)];
  const conversions = (['f32', 'i32', 'u32'] as const).map((elem) => {
    const plain: ShaderType = { kind: 'vec', n, elem };
    return shapedForm(
      `v${n}_to_${elem}`,
      [v],
      plain,
      returns(([a]) => construct(plain, [a!])),
      EXACT,
      [signedPowersFrom(-2, 33)],
    );
  });
  const widened = (['f32', 'i32', 'u32'] as const).map((elem): F64Form => {
    const plain: ShaderType = { kind: 'vec', n, elem };
    const whole = wholeBelow(2 ** 32);
    const word: Sampler = {
      f32: (random: () => number) => Math.fround(UNIT_SIZED(random)),
      i32: (random: () => number) => whole(random) - 2 ** 31,
      u32: whole,
    }[elem];
    return {
      name: `v${n}_from_${elem}`,
      params: [plain],
      ret: v,
      body: returns(([a]) => construct(v, [a!])),
      sample: (random) => [Array.from({ length: n }, () => word(random))],
      within: EXACT,
    };
  });
  return [
    shapedForm(
      `v${n}_of_scalars`,
      scalars,
      v,
      returns((args) => construct(v, [...args])),
      EXACT,
    ),
    shapedForm(
      `v${n}_splat`,
      [f64T],
      v,
      returns(([a]) => construct(v, [a!])),
      EXACT,
    ),
    shapedForm(
      `v${n}_of_v2`,
      nested,
      v,
      returns((args) => construct(v, [...args])),
      EXACT,
    ),
    ...(n === 2
      ? []
      : [
          shapedForm(
            `v${n}_of_tail`,
            spread,
            v,
            returns((args) => construct(v, [...args])),
            EXACT,
          ),
        ]),
    ...conversions,
    ...widened,
  ];
}

function lanes(n: Lanes): readonly F64Form[] {
  const v = vec64(n);
  const at: F64Form['sample'] = (random) => [
    sampled(v, UNIT_SIZED, random),
    wholeBelow(n)(random),
    sampled(f64T, UNIT_SIZED, random),
  ];
  const add = (target: Expr, expr: Expr): Stmt => ({ s: 'assignOp', bop: '+', target, expr });
  const condition: ShaderType = { kind: 'vec', n, elem: 'bool' };
  const chosen = returns(([a, b]) => ({
    op: 'select',
    type: v,
    cond: { op: 'compare', type: condition, cop: '<', a: a!, b: b! },
    ifTrue: a!,
    ifFalse: b!,
  }));
  return [
    shapedForm(
      `v${n}_neg`,
      [v],
      v,
      returns(([a]) => ({ op: 'unop', type: v, a: a! })),
      EXACT,
    ),
    shapedForm(
      `v${n}_lane`,
      [v],
      f64T,
      returns(([a]) => lane(a!, 'y')),
      EXACT,
    ),
    shapedForm(
      `v${n}_swizzle`,
      [v],
      vec64(3),
      returns(([a]) => ({ op: 'member', type: vec64(3), base: a!, field: 'yxx' })),
      EXACT,
    ),
    shapedForm(`v${n}_select`, [v, v], v, chosen, EXACT),
    {
      name: `v${n}_lane_at`,
      params: [v, i32T],
      ret: f64T,
      body: returns(([a, i]) => laneAt(a!, i!)),
      sample: (random) => at(random).slice(0, 2),
      within: EXACT,
    },
    {
      name: `v${n}_write_lane_at`,
      params: [v, i32T, f64T],
      ret: v,
      body: written(v, (place, [, i, x]) => [
        { s: 'assign', target: laneAt(place, i!), expr: x! },
        add(lane(place, 'y'), x!),
      ]),
      sample: at,
      within: absolute(44),
    },
    shapedForm(
      `v${n}_pow_2`,
      [v],
      v,
      returns(([a]) => ({ op: 'call', type: v, fn: 'pow', args: [a!, splat(v, 2)] })),
    ),
    shapedForm(
      `v${n}_any_less`,
      [v, v],
      boolT,
      returns(([a, b]) => ({
        op: 'call',
        type: boolT,
        fn: 'any',
        args: [{ op: 'compare', type: condition, cop: '<', a: a!, b: b! }],
      })),
      EXACT,
    ),
  ];
}

function splat(type: ShaderType, value: number): Expr {
  return construct(type, [literal(value)]);
}

export const VECTOR_FORMS: readonly F64Form[] = WIDTHS.flatMap((n) => [
  ...operators(n),
  ...productSums(vec64(n), `v${n}_`),
  ...lanewise(n),
  ...geometric(n),
  ...cancellingVectors(n),
  ...built(n),
  ...lanes(n),
]);
