import { fieldLanes } from '../ir/lanes.js';
import type { Expr } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { BIT_COUNTS, TYPED_BIT_BUILTINS, bitBuiltin } from '../cpu-runtime/bit-builtins.js';
import { OUTSIDE_DOMAIN } from '../builtin-domain.js';
import { isPlaceholder } from '../host-spelling.js';
import { scalarBin } from '../scalar-arith.js';
import { involvesMatrix, matrixBinop, transposed } from './const-matrix.js';
import { intElemOf, wrapInt } from './opt/expr-utils.js';
import { integerCastOf } from '../ir/cast-of.js';

export type Components = readonly number[];

export interface Env {
  readonly consts: ReadonlyMap<string, Components>;
  readonly locals?: ReadonlyMap<string, Components>;
  readonly memo?: WeakMap<Expr, Components | null>;
  readonly round?: ((x: number) => number) | undefined;
  readonly readsIntegerVectors?: boolean;
}

const SAME =
  'abs,acos,acosh,asin,asinh,atan,atan2,atanh,ceil,cos,floor,log,log2,max,min,sign,sin,sqrt,tan,tanh,trunc'.split(
    ',',
  );

type Lane = (a: number, b: number) => number;

const modOf = (a: number, b: number, quotient: number): number =>
  Number.isFinite(quotient) ? a - Math.fround(b * Math.floor(quotient)) : Infinity;

const R1: Readonly<Record<string, Lane | undefined>> = Object.assign(
  Object.create(null) as object,
  {
    exp: Math.exp,
    exp2: (a: number) => 2 ** a,
    pow: Math.pow,
    cosh: Math.cosh,
    sinh: Math.sinh,
    ldexp: (a: number, b: number) => a * 2 ** b,
    mod: (a: number, b: number) => modOf(a, b, Math.fround(a / b)),
    f32: Number,
    degrees: (a: number) => a * (180 / Math.PI),
  },
);

export const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const U32_MAX = 4294967295;
const I32_MAX_F32 = 2147483520;
const U32_MAX_F32 = 4294967040;

function elemOf(t: ShaderType): string | undefined {
  return t.kind === 'scalar' ? t.scalar : t.kind === 'vec' ? t.elem : undefined;
}

const lanesOf = (t: ShaderType): number => (t.kind === 'vec' ? t.n : 1);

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
    case 'min':
      return args.length === 2 ? zip(a!, b!, Math.min) : undefined;
    case 'max':
      return args.length === 2 ? zip(a!, b!, Math.max) : undefined;
    case 'clamp': {
      const lo = args.length === 3 ? zip(a!, b!, Math.max) : undefined;
      return lo === undefined ? undefined : zip(lo, c!, Math.min);
    }
    default: {
      const count = Object.hasOwn(BIT_COUNTS, fn) ? BIT_COUNTS[fn] : undefined;
      if (count !== undefined) return a!.map(count);
      if (!TYPED_BIT_BUILTINS.has(fn)) return undefined;
      const lanes = a!.length;
      const perLane = args.map((v) => (v.length === 1 ? Array<number>(lanes).fill(v[0]!) : [...v]));
      return bitBuiltin(fn, perLane, int) as number[];
    }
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
    case 'varref':
      return env.locals?.get(e.name);
    case 'construct': {
      const t = e.type;
      if (t.kind !== 'vec' && !(t.kind === 'mat' && env.round)) return undefined;
      const n = t.kind === 'vec' ? t.n : t.kind === 'mat' ? t.cols * t.rows : 0;
      const from = e.args.length === 1 ? e.args[0]!.type : undefined;
      if (int !== undefined && from?.kind === 'vec' && from.elem === 'f32' && from.n === n)
        return converted(e.args[0]!, int, env);
      if (
        env.readsIntegerVectors &&
        elemOf(t) === 'f32' &&
        from &&
        intElemOf(from) &&
        lanesOf(from) === n
      )
        return env.round && constValue(e.args[0]!, env)?.map(env.round);
      const parts: number[] = [];
      for (const a of e.args) {
        const reinterprets = int !== undefined && intElemOf(a.type) !== undefined;
        if (!reinterprets && elemOf(a.type) !== t.elem) return undefined;
        const v = constValue(a, env);
        if (v === undefined) return undefined;
        parts.push(...(reinterprets ? v.map((x) => wrapInt(x, int)) : v));
      }
      if (parts.length === 1 && t.kind === 'vec') return Array<number>(n).fill(parts[0]!);
      return parts.length === n ? parts : undefined;
    }
    case 'unop': {
      const a = constValue(e.a, env);
      return a?.map((v) => (int === undefined ? -v : wrapInt(-v, int)));
    }
    case 'binop': {
      const R = int === undefined ? env.round : Number;
      if (!R) return undefined;
      const a = constValue(e.a, env);
      const b = a && constValue(e.b, env);
      if (involvesMatrix(e)) return a && b && matrixBinop(e, a, b, R);
      if (e.type.kind === 'mat') return undefined;
      return (
        a &&
        b &&
        zip(a, b, (x, y) => {
          const v = scalarBin(e.bop, R(x), R(y), int);
          return v !== v ? Infinity : R(v);
        })
      );
    }
    case 'member': {
      if (e.base.type.kind !== 'vec') return undefined;
      const base = constValue(e.base, env);
      if (base === undefined) return undefined;
      const picked = fieldLanes(e.field).map((lane) => base[lane]);
      return picked.every((v) => v !== undefined) ? (picked as number[]) : undefined;
    }
    case 'index': {
      if (e.base.op === 'construct' && e.base.type.kind === 'array') {
        const elements = e.base.args.map((a) => constValue(a, env));
        const at = constValue(e.idx, env)?.[0];
        return at === undefined || elements.includes(undefined) ? undefined : elements[at];
      }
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
      if (e.declRef !== undefined || isPlaceholder(e.fn)) return undefined;
      if (e.fn === 'transpose' && e.args.length === 1) {
        const m = constValue(e.args[0]!, env);
        return m && transposed(m, e.args[0]!.type);
      }
      if (int === undefined) return env.round && floatCall(e, env.round, env);
      const cast = integerCastOf(e);
      if (cast !== undefined && e.args.length === 1 && e.type.kind === 'scalar') {
        const arg = e.args[0]!;
        if (arg.type.kind === 'scalar' && arg.type.scalar === 'f32')
          return converted(arg, int, env);
      }
      const args: Components[] = [];
      for (const a of e.args) {
        if (intElemOf(a.type) === undefined) return undefined;
        const v = constValue(a, env);
        if (v === undefined) return undefined;
        args.push(v);
      }
      if (cast !== undefined && args.length === 1 && e.type.kind === 'scalar')
        return args[0]!.length === 1 ? [wrapInt(args[0]![0]!, int)] : undefined;
      return builtinValue(e.fn, args, int);
    }
    default:
      return undefined;
  }
}

function floatCall(
  e: Extract<Expr, { op: 'call' }>,
  R: (x: number) => number,
  env: Env,
): Components | undefined {
  const args = e.args.map((a) => constValue(a, env));
  const [a, second] = args as Components[];
  if (!a || args.includes(undefined)) return undefined;
  const b = second ?? a;
  const { fn } = e;
  const d = OUTSIDE_DOMAIN[fn] as ((a: number, b: number) => boolean) | undefined;
  const f =
    R1[fn] ?? (SAME.includes(fn) ? (Math as unknown as Record<string, Lane>)[fn] : undefined);
  if (fn === 'normalize') return a.map(() => (a.every((x) => !R(x)) ? Infinity : NaN));
  return zip(a, b, (x, y) => {
    x = R(x);
    y = R(y);
    const unknown = x !== x || y !== y;
    return (unknown ? d || R1[fn] : d?.(x, y)) ? Infinity : f ? R(f(x, y)) : NaN;
  });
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

function converted(arg: Expr, int: 'i32' | 'u32', env: Env): Components | undefined {
  const literal =
    arg.type.kind === 'scalar' && (arg.op === 'lit' || (arg.op === 'unop' && arg.a.op === 'lit'));
  const out = constValue(arg, env)?.map((x) => floatToInt(x, int, literal));
  return out?.includes(undefined) ? undefined : (out as number[]);
}
