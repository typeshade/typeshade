import type { Expr } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { OUTSIDE_DOMAIN } from '../builtin-domain.js';
import { scalarBin } from '../scalar-arith.js';
import { intElemOf, wrapInt } from './opt/expr-utils.js';

export type Components = readonly number[];

export interface Env {
  readonly consts: ReadonlyMap<string, Components>;
  readonly memo?: WeakMap<Expr, Components | null>;
  readonly floats?: boolean;
}

const SWIZZLE = 'xyzwrgba';
export const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const U32_MAX = 4294967295;
const I32_MAX_F32 = 2147483520;
const U32_MAX_F32 = 4294967040;

function elemOf(t: ShaderType): string | undefined {
  return t.kind === 'scalar' ? t.scalar : t.kind === 'vec' ? t.elem : undefined;
}

export function zip(
  a: Components,
  b: Components,
  f: (x: number, y: number) => number,
): number[] | undefined {
  if (a.length !== b.length && a.length !== 1 && b.length !== 1) return undefined;
  const n = Math.max(a.length, b.length);
  return Array.from({ length: n }, (_, i) =>
    f(a[a.length === 1 ? 0 : i]!, b[b.length === 1 ? 0 : i]!),
  );
}

const LANE: Readonly<Record<string, (...x: number[]) => number>> = Object.assign(
  Object.create(null) as object,
  {
    ...Object.fromEntries(
      'sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh sqrt log log2 exp pow abs sign floor ceil trunc min max'
        .split(' ')
        .map((k) => [k, (Math as unknown as Record<string, (...x: number[]) => number>)[k]]),
    ),
    exp2: (a: number) => 2 ** a,
    inverseSqrt: (a: number) => 1 / Math.sqrt(a),
    round: (a: number) => (a % 1 === 0.5 || a % 1 === -0.5 ? 2 * Math.round(a / 2) : Math.round(a)),
    fract: (a: number) => a - Math.floor(a),
    saturate: (a: number) => Math.min(1, Math.max(0, a)),
    clamp: (a: number, b: number, c: number) => Math.min(Math.max(a, b), c),
    mix: (a: number, b: number, t: number) => a + (b - a) * t,
    step: (e: number, x: number) => +(x >= e),
    smoothstep: (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    },
    fma: (a: number, b: number, c: number) => a * b + c,
    radians: (a: number) => a * (Math.PI / 180),
    degrees: (a: number) => a * (180 / Math.PI),
    ldexp: (a: number, b: number) => a * 2 ** b,
  },
);

const f32 = Math.fround;
const dotOf = (a: Components, b: Components): number =>
  a.reduce((s, x, i) => f32(s + f32(f32(x) * f32(b[i]!))), 0);

function floatBuiltin(fn: string, args: readonly Components[]): number[] | undefined {
  const [a, b, c] = args as [Components, Components, Components];
  const n = Math.max(...args.map((x) => x.length));
  if (args.some((x) => x.length !== 1 && x.length !== n)) return undefined;
  const lane = LANE[fn];
  if (lane) {
    return Array.from({ length: n }, (_, i) =>
      f32(lane(...args.map((x) => f32(x[x.length === 1 ? 0 : i]!)))),
    );
  }
  const len = (v: Components): number => f32(Math.sqrt(dotOf(v, v)));
  switch (fn) {
    case 'f32':
      return args.length === 1 ? [f32(a[0]!)] : undefined;
    case 'dot':
      return [dotOf(a, b)];
    case 'length':
      return [len(a)];
    case 'distance':
      return [len(a.map((x, i) => f32(x - b[i]!)))];
    case 'normalize':
      return a.map((x) => f32(x / len(a)));
    case 'cross':
      return n === 3
        ? [1, 2, 0].map((j, i) => f32(f32(a[j]! * b[(i + 2) % 3]!) - f32(a[(i + 2) % 3]! * b[j]!)))
        : undefined;
    case 'reflect':
      return a.map((x, i) => f32(x - f32(f32(2 * dotOf(b, a)) * b[i]!)));
    case 'faceForward':
      return dotOf(c, b) < 0 ? [...a] : a.map((x) => -x);
    default:
      return undefined;
  }
}

function builtinValue(
  fn: string,
  args: readonly Components[],
  int: 'i32' | 'u32',
): number[] | undefined {
  const [a, b, c] = args;
  switch (fn) {
    case 'abs':
      return args.length === 1 ? a!.map((v) => wrapInt(Math.abs(v), int)) : undefined;
    case 'sign':
      return args.length === 1 ? a!.map((v) => wrapInt(Math.sign(v), int)) : undefined;
    case '~':
      return args.length === 1 ? a!.map((v) => wrapInt(~v, int)) : undefined;
    case 'min':
      return args.length === 2 ? zip(a!, b!, Math.min) : undefined;
    case 'max':
      return args.length === 2 ? zip(a!, b!, Math.max) : undefined;
    case 'clamp': {
      const lo = args.length === 3 ? zip(a!, b!, Math.max) : undefined;
      return lo === undefined ? undefined : zip(lo, c!, Math.min);
    }
    default:
      return undefined;
  }
}

export function constValue(e: Expr, env: Env): Components | undefined {
  const hit = env.memo?.get(e);
  if (hit !== undefined) return hit ?? undefined;
  const v = evaluate(e, env);
  env.memo?.set(e, v ?? null);
  return v;
}

function evaluate(e: Expr, env: Env): Components | undefined {
  const int = intElemOf(e.type);
  switch (e.op) {
    case 'lit':
      if (typeof e.value !== 'number') return undefined;
      return e.type.kind === 'vec' ? Array<number>(e.type.n).fill(e.value) : [e.value];
    case 'constref':
      return env.consts.get(e.name);
    case 'construct': {
      const t = e.type;
      if (t.kind !== 'vec' && !(t.kind === 'mat' && env.floats)) return undefined;
      const n = t.kind === 'vec' ? t.n : t.kind === 'mat' ? t.cols * t.rows : 0;
      const from = e.args.length === 1 ? e.args[0]!.type : undefined;
      if (int !== undefined && from?.kind === 'vec' && from.elem === 'f32' && from.n === n)
        return convertedVector(e.args[0]!, int, env);
      const parts: number[] = [];
      for (const a of e.args) {
        if (elemOf(a.type) !== t.elem) return undefined;
        const v = constValue(a, env);
        if (v === undefined) return undefined;
        parts.push(...v);
      }
      if (parts.length === 1 && t.kind === 'vec') return Array<number>(n).fill(parts[0]!);
      return parts.length === n ? parts : undefined;
    }
    case 'unop': {
      const a = constValue(e.a, env);
      return a?.map((v) => (int === undefined ? -v : wrapInt(-v, int)));
    }
    case 'binop': {
      if (e.type.kind === 'mat' || (int === undefined && !env.floats)) return undefined;
      const a = constValue(e.a, env);
      const b = a && constValue(e.b, env);
      return a && b && zip(a, b, (x, y) => scalarBin(e.bop, x, y, int));
    }
    case 'member': {
      if (e.base.type.kind !== 'vec') return undefined;
      const base = constValue(e.base, env);
      if (base === undefined) return undefined;
      const picked = [...e.field].map((ch) => base[SWIZZLE.indexOf(ch) % 4]);
      return picked.every((v) => v !== undefined) ? (picked as number[]) : undefined;
    }
    case 'index': {
      if (e.base.type.kind !== 'vec') return undefined;
      const base = constValue(e.base, env);
      const i = base && constValue(e.idx, env);
      const v = base !== undefined && i?.length === 1 ? base[i[0]!] : undefined;
      return v === undefined ? undefined : [v];
    }
    case 'select': {
      if (e.cond.op !== 'lit' || typeof e.cond.value !== 'boolean') return undefined;
      const t = constValue(e.ifTrue, env);
      const f = t && constValue(e.ifFalse, env);
      return t && f && (e.cond.value ? t : f);
    }
    case 'call': {
      if (e.declRef !== undefined) return undefined;
      if (int === undefined) {
        const args = env.floats ? e.args.map((a) => constValue(a, env)) : [undefined];
        if (args.includes(undefined)) return undefined;
        const [a, b = a] = args as Components[];
        const outsideArgs = args as Components[];
        const d = OUTSIDE_DOMAIN[e.fn];
        const outside =
          e.fn === 'normalize'
            ? a!.every((x) => x === 0)
            : d &&
              zip(a!, b, (x, y) => +(d(x, y) || d(Math.fround(x), Math.fround(y))))?.includes(1);
        return outside ? [NaN] : floatBuiltin(e.fn, outsideArgs);
      }
      if ((e.fn === 'i32' || e.fn === 'u32') && e.args.length === 1 && e.type.kind === 'scalar') {
        const arg = e.args[0]!;
        if (arg.type.kind === 'scalar' && arg.type.scalar === 'f32')
          return truncated(arg, int, env);
      }
      const args: Components[] = [];
      for (const a of e.args) {
        if (intElemOf(a.type) === undefined) return undefined;
        const v = constValue(a, env);
        if (v === undefined) return undefined;
        args.push(v);
      }
      if ((e.fn === 'i32' || e.fn === 'u32') && args.length === 1 && e.type.kind === 'scalar')
        return args[0]!.length === 1 ? [wrapInt(args[0]![0]!, int)] : undefined;
      return builtinValue(e.fn, args, int);
    }
    default:
      return undefined;
  }
}

function floatToInt(v: number, int: 'i32' | 'u32', literal: boolean): number | undefined {
  if (!Number.isFinite(v)) return undefined;
  const lo = int === 'i32' ? I32_MIN : 0;
  const held = (x: number, hi: number): number => Math.min(hi, Math.max(lo, Math.trunc(x) + 0));
  if (literal) return held(v, int === 'i32' ? I32_MAX : U32_MAX);
  const hi = int === 'i32' ? I32_MAX_F32 : U32_MAX_F32;
  const t = held(v, hi);
  return held(Math.fround(v), hi) === t ? t : undefined;
}

function truncated(arg: Expr, int: 'i32' | 'u32', env: Env): Components | undefined {
  const v = constValue(arg, env);
  if (v === undefined || v.length !== 1) return undefined;
  const literal = arg.op === 'lit' || (arg.op === 'unop' && arg.a.op === 'lit');
  const t = floatToInt(v[0]!, int, literal);
  return t === undefined ? undefined : [t];
}

function convertedVector(arg: Expr, int: 'i32' | 'u32', env: Env): Components | undefined {
  const v = constValue(arg, env);
  if (v === undefined) return undefined;
  const out: number[] = [];
  for (const x of v) {
    const t = floatToInt(x, int, false);
    if (t === undefined) return undefined;
    out.push(t);
  }
  return out;
}
