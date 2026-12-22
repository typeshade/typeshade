// Implements: Rule 11.12 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';

export interface ValueRange {
  readonly lo: number;
  readonly hi: number;
}

export interface RangeFacts {
  readonly ofName: (e: Expr & { op: 'varref' | 'constref' }) => ValueRange | undefined;
  readonly declared: ReadonlySet<string>;
  readonly fullPrecision: boolean;
}

type Elem = 'i32' | 'u32' | 'f32';

const TYPE_RANGE: Readonly<Record<'i32' | 'u32', ValueRange>> = {
  i32: { lo: -2147483648, hi: 2147483647 },
  u32: { lo: 0, hi: 4294967295 },
};

const FLOAT_ERROR = 2 ** -20;
const FLOAT_LIMIT = 1e38;
const SMALLEST_NORMAL = 2 ** -126;
const SMALLEST_DIVISOR = 1e-30;

export function elemOf(t: ShaderType): Elem | undefined {
  const elem = t.kind === 'scalar' ? t.scalar : t.kind === 'vec' ? t.elem : undefined;
  return elem === 'i32' || elem === 'u32' || elem === 'f32' ? elem : undefined;
}

export function rangeOfType(t: ShaderType): ValueRange | undefined {
  const elem = elemOf(t);
  return elem === undefined || elem === 'f32' ? undefined : TYPE_RANGE[elem];
}

const largest = (r: ValueRange): number => Math.max(Math.abs(r.lo), Math.abs(r.hi));

const flushed = (r: ValueRange): ValueRange => ({
  lo: r.lo > 0 && r.lo < SMALLEST_NORMAL ? 0 : r.lo,
  hi: r.hi < 0 && r.hi > -SMALLEST_NORMAL ? 0 : r.hi,
});

function exactly(elem: Elem, value: number): ValueRange | undefined {
  return elem === 'f32'
    ? rounded({ lo: Math.fround(value), hi: Math.fround(value) }, 0)
    : { lo: value, hi: value };
}

const within = (r: ValueRange, elem: 'i32' | 'u32'): ValueRange =>
  r.lo >= TYPE_RANGE[elem].lo && r.hi <= TYPE_RANGE[elem].hi ? r : TYPE_RANGE[elem];

const hull = (a: ValueRange, b: ValueRange): ValueRange => ({
  lo: Math.min(a.lo, b.lo),
  hi: Math.max(a.hi, b.hi),
});

const corners = (a: ValueRange, b: ValueRange, f: (x: number, y: number) => number): ValueRange => {
  const at = [f(a.lo, b.lo), f(a.lo, b.hi), f(a.hi, b.lo), f(a.hi, b.hi)];
  return { lo: Math.min(...at), hi: Math.max(...at) };
};

function rounded(r: ValueRange, error: number): ValueRange | undefined {
  const out = { lo: r.lo - error, hi: r.hi + error };
  return largest(out) <= FLOAT_LIMIT ? flushed(out) : undefined;
}

function scaledError(r: ValueRange): ValueRange | undefined {
  const out = {
    lo: r.lo - Math.abs(r.lo) * FLOAT_ERROR,
    hi: r.hi + Math.abs(r.hi) * FLOAT_ERROR,
  };
  return rounded(out, 0);
}

function floatBinop(bop: string, a: ValueRange, b: ValueRange): ValueRange | undefined {
  const error = (largest(a) + largest(b)) * FLOAT_ERROR;
  switch (bop) {
    case '+': {
      const sum = rounded({ lo: a.lo + b.lo, hi: a.hi + b.hi }, error);
      return sum && a.lo >= 0 && b.lo >= 0 ? { lo: Math.max(sum.lo, 0), hi: sum.hi } : sum;
    }
    case '-':
      return rounded({ lo: a.lo - b.hi, hi: a.hi - b.lo }, error);
    case '*':
      return scaledError(corners(a, b, (x, y) => x * y));
    case '/':
      return b.lo >= SMALLEST_DIVISOR ? scaledError(corners(a, b, (x, y) => x / y)) : undefined;
    default:
      return undefined;
  }
}

const allBits = (n: number): number => 2 ** (32 - Math.clz32(n)) - 1;

function intBinop(bop: string, a: ValueRange, b: ValueRange, elem: 'i32' | 'u32'): ValueRange {
  const full = TYPE_RANGE[elem];
  const natural = a.lo >= 0 && b.lo >= 0;
  switch (bop) {
    case '+':
      return within({ lo: a.lo + b.lo, hi: a.hi + b.hi }, elem);
    case '-':
      return within({ lo: a.lo - b.hi, hi: a.hi - b.lo }, elem);
    case '*':
      return within(
        corners(a, b, (x, y) => x * y),
        elem,
      );
    case '/':
      if (!natural) return full;
      return b.lo === 0
        ? { lo: 0, hi: a.hi }
        : { lo: Math.floor(a.lo / b.hi), hi: Math.floor(a.hi / b.lo) };
    case '%':
      return natural ? { lo: 0, hi: Math.min(a.hi, Math.max(b.hi - 1, 0)) } : full;
    case '&':
      if (natural) return { lo: 0, hi: Math.min(a.hi, b.hi) };
      if (a.lo >= 0) return { lo: 0, hi: a.hi };
      return b.lo >= 0 ? { lo: 0, hi: b.hi } : full;
    case '|':
      return natural ? { lo: Math.max(a.lo, b.lo), hi: allBits(Math.max(a.hi, b.hi)) } : full;
    case '^':
      return natural ? { lo: 0, hi: allBits(Math.max(a.hi, b.hi)) } : full;
    case '<<':
      return natural && b.hi <= 31
        ? within({ lo: a.lo * 2 ** b.lo, hi: a.hi * 2 ** b.hi }, elem)
        : full;
    case '>>':
      if (a.lo < 0) return full;
      return b.lo >= 0 && b.hi <= 31
        ? { lo: Math.floor(a.lo / 2 ** b.hi), hi: Math.floor(a.hi / 2 ** b.lo) }
        : { lo: 0, hi: a.hi };
    default:
      return full;
  }
}

function converted(to: Elem, from: Elem | undefined, r: ValueRange): ValueRange | undefined {
  if (to === 'f32') return from === 'f32' ? r : scaledError(r);
  return within(from === 'f32' ? { lo: Math.trunc(r.lo), hi: Math.trunc(r.hi) } : r, to);
}

const monotone = (r: ValueRange, f: (x: number) => number): ValueRange => ({
  lo: f(r.lo),
  hi: f(r.hi),
});

const roundOut = (r: ValueRange): ValueRange => ({ lo: Math.floor(r.lo), hi: Math.ceil(r.hi) });

const BUILTIN_RANGE: Readonly<
  Record<string, (args: readonly ValueRange[]) => ValueRange | undefined>
> = {
  min: ([a, b]) => a && b && { lo: Math.min(a.lo, b.lo), hi: Math.min(a.hi, b.hi) },
  max: ([a, b]) => a && b && { lo: Math.max(a.lo, b.lo), hi: Math.max(a.hi, b.hi) },
  clamp: ([x, lo, hi]) =>
    x && lo && hi && lo.hi <= hi.lo
      ? {
          lo: Math.min(Math.max(x.lo, lo.lo), hi.lo),
          hi: Math.min(Math.max(x.hi, lo.hi), hi.hi),
        }
      : undefined,
  abs: ([a]) =>
    a && { lo: a.lo > 0 ? a.lo : a.hi < 0 ? -a.hi : 0, hi: Math.max(Math.abs(a.lo), a.hi) },
  floor: ([a]) => a && monotone(a, Math.floor),
  ceil: ([a]) => a && monotone(a, Math.ceil),
  trunc: ([a]) => a && monotone(a, Math.trunc),
  round: ([a]) => a && roundOut(a),
};

const CONVERSIONS: ReadonlySet<string> = new Set(['i32', 'u32', 'f32']);

export const writesNoArgument = (fn: string): boolean =>
  CONVERSIONS.has(fn) || Object.hasOwn(BUILTIN_RANGE, fn);

export function rangeOfExpr(e: Expr, facts: RangeFacts): ValueRange | undefined {
  const of = (x: Expr): ValueRange | undefined => rangeOfExpr(x, facts);
  const elem = elemOf(e.type);
  if (elem === undefined || (elem === 'f32' && !facts.fullPrecision)) return undefined;
  const known = ((): ValueRange | undefined => {
    switch (e.op) {
      case 'lit':
        return typeof e.value === 'number' ? exactly(elem, e.value) : undefined;
      case 'varref':
      case 'constref':
        return facts.ofName(e);
      case 'unop': {
        const a = of(e.a);
        if (a === undefined) return undefined;
        const negated = { lo: 0 - a.hi, hi: 0 - a.lo };
        return elem === 'f32' ? negated : within(negated, elem);
      }
      case 'binop': {
        const a = of(e.a);
        const b = of(e.b);
        if (a === undefined || b === undefined) return undefined;
        return elem === 'f32' ? floatBinop(e.bop, a, b) : intBinop(e.bop, a, b, elem);
      }
      case 'select': {
        const a = of(e.ifTrue);
        const b = of(e.ifFalse);
        return a && b && hull(a, b);
      }
      case 'member':
        return e.base.type.kind === 'vec' ? of(e.base) : undefined;
      case 'construct': {
        if (e.args.length === 0) return { lo: 0, hi: 0 };
        const parts = e.args.map((a) => {
          const r = of(a);
          return r && converted(elem, elemOf(a.type), r);
        });
        return parts.reduce((a, b) => a && b && hull(a, b));
      }
      case 'call': {
        if (facts.declared.has(e.fn)) return undefined;
        const args = e.args.map(of);
        if (!args.every((a) => a !== undefined)) return undefined;
        if (CONVERSIONS.has(e.fn))
          return args.length === 1 ? converted(elem, elemOf(e.args[0]!.type), args[0]!) : undefined;
        if (!Object.hasOwn(BUILTIN_RANGE, e.fn)) return undefined;
        const r = BUILTIN_RANGE[e.fn]!(args);
        return r && elem !== 'f32' ? within(r, elem) : r;
      }
      default:
        return undefined;
    }
  })();
  return known ?? rangeOfType(e.type);
}
