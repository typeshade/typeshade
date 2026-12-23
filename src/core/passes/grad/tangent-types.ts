import type { Expr, Stmt } from '../../ir/nodes.js';
import { type ShaderType } from '../../ir/types.js';
import { integerExponentOf, withIntegerExponent } from '../../ir/written-power.js';
import { F32, add, bin, call, cmp, lit, neg, pick, scale, sub, zero } from './expr-constructors.js';
import { refuse } from './refusal.js';

export const isDiffType = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar === 'f32') ||
  (t.kind === 'vec' && t.elem === 'f32') ||
  (t.kind === 'mat' && t.elem === 'f32');

export function collectNames(body: readonly Stmt[], into: Set<string>): void {
  for (const s of body) {
    if (s.s === 'let' || s.s === 'var') into.add(s.name);
    else if (s.s === 'if') {
      for (const a of s.arms) collectNames(a.body, into);
      if (s.elseBody) collectNames(s.elseBody, into);
    } else if (s.s === 'for') {
      collectNames([s.init], into);
      collectNames(s.body, into);
    } else if (s.s === 'switch') {
      for (const c of s.cases) collectNames(c.body, into);
      if (s.defaultBody) collectNames(s.defaultBody, into);
    }
  }
}

export function rootOf(e: Expr): string | undefined {
  if (e.op === 'varref' || e.op === 'param') return e.name;
  if (e.op === 'member' || e.op === 'index') return rootOf(e.base);
  return undefined;
}

export function retarget(target: Expr, tangent: Expr): Expr {
  if (target.op === 'varref' || target.op === 'param') return tangent;
  if (target.op === 'member') return { ...target, base: retarget(target.base, tangent) };
  if (target.op === 'index') return { ...target, base: retarget(target.base, tangent) };
  throw refuse('an assignment target grad cannot follow');
}

type Rule = (
  a: readonly Expr[],
  d: readonly (Expr | null)[],
  T: ShaderType,
  of?: Expr,
) => Expr | null;

const unary =
  (dfdx: (x: Expr, T: ShaderType) => Expr): Rule =>
  (a, d, T) =>
    scale(dfdx(a[0]!, T), d[0]!, T);

const c1 = (fn: string) => (x: Expr, T: ShaderType) => call(fn, [x], T);
const sq = (x: Expr, T: ShaderType) => bin('*', x, x, T);
const flat: Rule = () => null;

export const RULES: Readonly<Record<string, Rule>> = {
  f32: (_a, d) => d[0]!,
  sin: unary(c1('cos')),
  cos: unary((x, T) => neg(call('sin', [x], T))),
  tan: unary((x, T) => bin('/', lit(1), sq(call('cos', [x], T), T), T)),
  asin: unary((x, T) => bin('/', lit(1), call('sqrt', [bin('-', lit(1), sq(x, T), T)], T), T)),
  acos: unary((x, T) => neg(bin('/', lit(1), call('sqrt', [bin('-', lit(1), sq(x, T), T)], T), T))),
  atan: unary((x, T) => bin('/', lit(1), bin('+', lit(1), sq(x, T), T), T)),
  sinh: unary(c1('cosh')),
  cosh: unary(c1('sinh')),
  tanh: unary((x, T) => bin('-', lit(1), sq(call('tanh', [x], T), T), T)),
  asinh: unary((x, T) => bin('/', lit(1), call('sqrt', [bin('+', sq(x, T), lit(1), T)], T), T)),
  acosh: unary((x, T) => bin('/', lit(1), call('sqrt', [bin('-', sq(x, T), lit(1), T)], T), T)),
  atanh: unary((x, T) => bin('/', lit(1), bin('-', lit(1), sq(x, T), T), T)),
  exp: unary(c1('exp')),
  exp2: unary((x, T) => bin('*', call('exp2', [x], T), lit(Math.LN2), T)),
  log: unary((x, T) => bin('/', lit(1), x, T)),
  log2: unary((x, T) => bin('/', lit(1), bin('*', x, lit(Math.LN2), T), T)),
  sqrt: unary((x, T) => bin('/', lit(0.5), call('sqrt', [x], T), T)),
  inverseSqrt: unary((x, T) => bin('/', bin('*', lit(-0.5), call('inverseSqrt', [x], T), T), x, T)),
  abs: unary(c1('sign')),
  fract: (_a, d) => d[0]!,
  radians: unary(() => lit(Math.PI / 180)),
  degrees: unary(() => lit(180 / Math.PI)),
  floor: flat,
  ceil: flat,
  round: flat,
  trunc: flat,
  sign: flat,
  step: flat,
  saturate: (a, d, T) => {
    const [d0] = d as [Expr | null];
    return d0 === null
      ? null
      : pick(cmp('>', call('abs', [bin('-', a[0]!, lit(0.5), T)], T), splat(0.5, T)), zero(T), d0);
  },
  clamp: (a, d, T) => {
    const [x, lo, hi] = a as [Expr, Expr, Expr];
    const inner = pick(cmp('>', x, hi), d[2] ?? zero(T), d[0] ?? zero(T));
    return pick(cmp('<', x, lo), d[1] ?? zero(T), inner);
  },
  min: (a, d, T) => pick(cmp('<', a[0]!, a[1]!), d[0] ?? zero(T), d[1] ?? zero(T)),
  max: (a, d, T) => pick(cmp('>', a[0]!, a[1]!), d[0] ?? zero(T), d[1] ?? zero(T)),
  mix: (a, d, T) => {
    const [x, y, s] = a as [Expr, Expr, Expr];
    return add(
      add(scale(bin('-', lit(1), s, s.type), d[0]!, T), scale(s, d[1]!, T), T),
      scale(bin('-', y, x, T), d[2]!, T),
      T,
    );
  },
  smoothstep: (a, d, T) => {
    const [e0, e1, x] = a as [Expr, Expr, Expr];
    const w = bin('-', e1, e0, e1.type);
    const t = bin('/', bin('-', x, e0, T), w, T);
    const dt = sub(sub(d[2]!, d[0]!, T), scale(t, sub(d[1]!, d[0]!, T), T), T);
    if (dt === null) return null;
    const u = call('saturate', [t], T);
    const k = bin('*', bin('*', lit(6), u, T), bin('-', lit(1), u, T), T);
    return pick(
      cmp('>', call('abs', [w], T), zero(T)),
      bin('*', k, bin('/', dt, w, T), T),
      zero(T),
    );
  },
  pow: (a, d, T, of) => {
    const [x, y] = a as [Expr, Expr];
    const n = of && integerExponentOf(of);
    const lower = call('pow', [x, bin('-', y, lit(1), T)], T) as Extract<Expr, { op: 'call' }>;
    const power = withIntegerExponent(lower, n === undefined ? undefined : n - 1);
    return add(
      scale(bin('*', y, power, T), d[0]!, T),
      scale(bin('*', call('pow', [x, y], T), call('log', [x], T), T), d[1]!, T),
      T,
    );
  },
  atan2: (a, d, T) => {
    const [y, x] = a as [Expr, Expr];
    const num = sub(scale(x, d[0]!, T), scale(y, d[1]!, T), T);
    return num === null ? null : bin('/', num, bin('+', sq(x, T), sq(y, T), T), T);
  },
  fma: (a, d, T) => {
    const [x, y] = a as [Expr, Expr, Expr];
    return add(add(scale(y, d[0]!, T), scale(x, d[1]!, T), T), d[2]!, T);
  },
  mod: (a, d, T) => {
    const [x, y] = a as [Expr, Expr];
    return sub(d[0]!, scale(call('floor', [bin('/', x, y, T)], T), d[1]!, T), T);
  },
  dot: (a, d, T) => {
    const [x, y] = a as [Expr, Expr];
    const [d0, d1] = d as [Expr | null, Expr | null];
    return add(
      d0 === null ? null : call('dot', [d0, y], T),
      d1 === null ? null : call('dot', [x, d1], T),
      T,
    );
  },
  cross: (a, d, T) => {
    const [x, y] = a as [Expr, Expr];
    const [d0, d1] = d as [Expr | null, Expr | null];
    return add(
      d0 === null ? null : call('cross', [d0, y], T),
      d1 === null ? null : call('cross', [x, d1], T),
      T,
    );
  },
  length: (a, d, T) => {
    const [v] = a as [Expr];
    if (v.type.kind === 'scalar') return scale(call('sign', [v], T), d[0]!, T);
    return bin('/', call('dot', [v, d[0]!], T), call('length', [v], T), T);
  },
  distance: (a, d, T) => {
    const [x, y] = a as [Expr, Expr];
    const dd = sub(d[0]!, d[1]!, x.type);
    if (dd === null) return null;
    const diff = bin('-', x, y, x.type);
    if (x.type.kind === 'scalar') return bin('*', call('sign', [diff], T), dd, T);
    return bin('/', call('dot', [diff, dd], T), call('distance', [x, y], T), T);
  },
  normalize: (a, d, T) => {
    const [v] = a as [Expr];
    const dv = d[0]!;
    const n = call('normalize', [v], T);
    const along = bin('*', n, call('dot', [n, dv], F32), T);
    return bin('/', bin('-', dv, along, T), call('length', [v], F32), T);
  },
  reflect: (a, d, T) => {
    const [i, n] = a as [Expr, Expr];
    const [d0, d1] = d as [Expr | null, Expr | null];
    const dDot = add(
      d1 === null ? null : call('dot', [d1, i], F32),
      d0 === null ? null : call('dot', [n, d0], F32),
      F32,
    );
    return sub(
      sub(d[0]!, dDot === null ? null : bin('*', bin('*', lit(2), dDot, F32), n, T), T),
      scale(bin('*', lit(2), call('dot', [n, i], F32), F32), d[1]!, T),
      T,
    );
  },
  transpose: (_a, d, T) => call('transpose', [d[0]!], T),
  select: (a, d, T) => call('select', [d[0] ?? zero(T), d[1] ?? zero(T), a[2]!], T),
};

export const hasZeroDerivative = (fn: string): boolean => RULES[fn] === flat;

const BETWEEN_LANES: ReadonlySet<string> = new Set([
  'dot',
  'cross',
  'length',
  'distance',
  'normalize',
  'reflect',
  'transpose',
]);

export const isLanewise = (fn: string): boolean =>
  RULES[fn] !== undefined && !BETWEEN_LANES.has(fn);

function splat(v: number, T: ShaderType): Expr {
  return T.kind === 'vec' ? { op: 'construct', type: T, args: [lit(v)] } : lit(v);
}
