import type { Expr } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { boolT } from '../ir/index.js';
import { mapChildren } from '../ir/visit.js';

export type Components = readonly number[];
export type ConstValue = (e: Expr) => Components | undefined;

export const UNPROVEN_CONST_CALLS: ReadonlySet<string> = new Set([
  'length',
  'distance',
  'cross',
  'mix',
  'fma',
  'determinant',
  'dot',
  'reflect',
  'faceForward',
  'refract',
  'quantizeToF16',
  'pack2x16float',
  'unpack2x16float',
  'bitcastF32',
]);

const R1_PROVEN = new Set(['exp', 'exp2', 'pow', 'cosh', 'sinh', 'ldexp', 'degrees']);

const envOf = (name: string): string | undefined =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name];

const unprovenOff = (): boolean => envOf('TYPESHADE_0156_NO_UNPROVEN') === '1';

export const reportModuleScope = (): boolean => envOf('TYPESHADE_0156_REPORT') === '1';

const elemOf = (t: ShaderType): string | undefined =>
  t.kind === 'scalar' ? t.scalar : t.kind === 'vec' ? t.elem : undefined;

const isF32 = (t: ShaderType): boolean => elemOf(t) === 'f32';

function zip(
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

const SWIZZLE = 'xyzwrgba';

/** Constant value of `e`, float operations in f32 steps. */
export function f32Const(e: Expr, cv: ConstValue): Components | undefined {
  const rec = (x: Expr): Components | undefined => f32Const(x, cv);
  const leaf = (): Components | undefined => {
    const v = cv(e);
    return v && isF32(e.type) ? v.map(Math.fround) : v;
  };
  switch (e.op) {
    case 'unop':
      return isF32(e.type) ? rec(e.a)?.map((v) => Math.fround(-v)) : leaf();
    case 'binop': {
      if (!isF32(e.type)) return leaf();
      if (!'+-*/%'.includes(e.bop)) return undefined;
      const a = rec(e.a);
      const b = a && rec(e.b);
      if (!a || !b) return undefined;
      return zip(a, b, (x, y) => {
        switch (e.bop) {
          case '+':
            return Math.fround(x + y);
          case '-':
            return Math.fround(x - y);
          case '*':
            return Math.fround(x * y);
          case '/':
            return Math.fround(x / y);
          default:
            return Math.fround(x % y);
        }
      });
    }
    case 'construct': {
      if (e.type.kind !== 'vec' || !isF32(e.type)) return leaf();
      const parts: number[] = [];
      for (const a of e.args) {
        if (elemOf(a.type) !== 'f32') return undefined;
        const v = rec(a);
        if (!v) return undefined;
        parts.push(...v);
      }
      if (parts.length === 1) return Array<number>(e.type.n).fill(parts[0]!);
      return parts.length === e.type.n ? parts : undefined;
    }
    case 'member': {
      if (e.base.type.kind !== 'vec') return leaf();
      const base = rec(e.base);
      if (!base) return undefined;
      const picked = [...e.field].map((ch) => base[SWIZZLE.indexOf(ch) % 4]);
      return picked.every((v) => v !== undefined) ? (picked as number[]) : undefined;
    }
    case 'call':
      return e.declRef === undefined && R1_PROVEN.has(e.fn) ? r1Value(e, rec) : leaf();
    default:
      return leaf();
  }
}

function r1Value(
  e: Extract<Expr, { op: 'call' }>,
  rec: (x: Expr) => Components | undefined,
): Components | undefined {
  const args = e.args.map(rec);
  if (args.some((a) => a === undefined)) return undefined;
  const [a, b] = args as Components[];
  const fr =
    (f: (x: number, y: number) => number) =>
    (x: number, y: number): number =>
      Math.fround(f(x, y));
  switch (e.fn) {
    case 'exp':
      return a!.map((x) => Math.fround(Math.exp(x)));
    case 'exp2':
      return a!.map((x) => Math.fround(2 ** x));
    case 'cosh':
      return a!.map((x) => Math.fround(Math.cosh(x)));
    case 'sinh':
      return a!.map((x) => Math.fround(Math.sinh(x)));
    case 'degrees':
      return a!.map((x) => Math.fround(x * (180 / Math.PI)));
    case 'pow':
      return b && zip(a!, b, fr(Math.pow));
    case 'ldexp':
      return b && zip(a!, b, fr((x, y) => x * 2 ** y));
    default:
      return undefined;
  }
}

const nonFinite = (v: Components): boolean => v.some((x) => !Number.isFinite(x));

function outsideDomain(fn: string, args: readonly Components[]): boolean {
  const width = Math.max(...args.map((c) => c.length));
  if (fn === 'normalize') return args[0]!.every((v) => v === 0);
  for (let i = 0; i < width; i++) {
    const [a, b] = args.map((c) => c[c.length === 1 ? 0 : i]!) as [number, number];
    switch (fn) {
      case 'pow':
        if (a < 0 || (a === 0 && b <= 0)) return true;
        break;
      case 'sqrt':
        if (a < 0) return true;
        break;
      case 'inverseSqrt':
      case 'log':
      case 'log2':
        if (a <= 0) return true;
        break;
      case 'acos':
      case 'asin':
        if (Math.abs(a) > 1) return true;
        break;
      case 'acosh':
        if (a < 1) return true;
        break;
      case 'atanh':
        if (Math.abs(a) >= 1) return true;
        break;
    }
  }
  return false;
}

const DOMAIN_FNS = new Set([
  'pow',
  'sqrt',
  'inverseSqrt',
  'log',
  'log2',
  'acos',
  'asin',
  'acosh',
  'atanh',
  'normalize',
]);

/** The constant operand to bind so that `e` is no constant expression, or undefined. */
export function operandToBind(e: Expr, cv: ConstValue): Expr | undefined {
  switch (e.op) {
    case 'binop': {
      if (!isF32(e.type) || !'+-*/%'.includes(e.bop)) return undefined;
      const v = f32Const(e, cv);
      return v !== undefined && nonFinite(v) ? e.a : undefined;
    }
    case 'unop': {
      if (!isF32(e.type)) return undefined;
      const v = f32Const(e, cv);
      return v !== undefined && nonFinite(v) ? e.a : undefined;
    }
    case 'index': {
      const t = e.base.type;
      const n =
        t.kind === 'vec'
          ? t.n
          : t.kind === 'array' && t.size !== undefined && t.sizeOverride === undefined
            ? t.size
            : undefined;
      if (n === undefined) return undefined;
      const i = cv(e.idx);
      return i?.length === 1 && (i[0]! >= n || i[0]! < 0) ? e.idx : undefined;
    }
    case 'call':
      return e.declRef === undefined ? callOperand(e, cv) : undefined;
    default:
      return undefined;
  }
}

function callOperand(e: Extract<Expr, { op: 'call' }>, cv: ConstValue): Expr | undefined {
  const { fn, args } = e;
  const rec = (x: Expr): Components | undefined => f32Const(x, cv);
  if (DOMAIN_FNS.has(fn) && args.every((a) => isF32(a.type))) {
    const comps = args.map(rec);
    if (comps.every((c) => c !== undefined) && outsideDomain(fn, comps as Components[]))
      return args[0];
  }
  if (fn === 'smoothstep' && args.length === 3) {
    const l = rec(args[0]!);
    const h = rec(args[1]!);
    if (l && h && zip(l, h, (x, y) => (x === y ? 1 : 0))?.includes(1)) return args[0];
  }
  if (fn === 'ldexp' && args.length === 2) {
    const e2 = cv(args[1]!);
    if (e2?.some((x) => x > 128)) return args[1];
  }
  if ((fn === 'extractBits' && args.length === 3) || (fn === 'insertBits' && args.length === 4)) {
    const o = cv(args[args.length - 2]!);
    const c = cv(args[args.length - 1]!);
    if (o?.length === 1 && c?.length === 1 && o[0]! + c[0]! > 32) return args[args.length - 2];
  }
  if (R1_PROVEN.has(fn) && args.length > 0) {
    const v = r1Value(e, rec);
    if (v !== undefined && nonFinite(v)) return args[0];
  }
  if (!unprovenOff() && UNPROVEN_CONST_CALLS.has(fn) && args.length > 0) {
    if (args.every((a) => rec(a) !== undefined)) return args[0];
  }
  return undefined;
}

export function replaceOperand(e: Expr, operand: Expr, by: Expr): Expr {
  return mapChildren(e, (c) => (c === operand ? by : c));
}

/** `smoothstep` with two equal constant edges, as the settled value `x > edge` (decision D5, C2). */
export function settledSmoothstep(e: Expr, cv: ConstValue): Expr | undefined {
  if (e.op !== 'call' || e.fn !== 'smoothstep' || e.declRef !== undefined || e.args.length !== 3)
    return undefined;
  const [lo, hi, x] = e.args as [Expr, Expr, Expr];
  const l = f32Const(lo, cv);
  const h = f32Const(hi, cv);
  if (!l || !h || l.length !== h.length || !l.every((v, i) => v === h[i])) return undefined;
  const t = e.type;
  const boolType: ShaderType = t.kind === 'vec' ? { kind: 'vec', n: t.n, elem: 'bool' } : boolT;
  const cmp: Expr = { op: 'compare', type: boolType, cop: '>', a: x, b: lo };
  return t.kind === 'vec'
    ? { op: 'construct', type: t, args: [cmp] }
    : { op: 'call', type: t, fn: 'f32', args: [cmp] };
}
