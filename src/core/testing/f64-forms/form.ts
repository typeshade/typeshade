import { splitF64 } from '../../fp64/df64-lib/split.js';
import type { Expr, ShaderType, Stmt } from '../../ir/index.js';
import { f64T } from '../../ir/index.js';

export type Random = () => number;
export type Lanes = 2 | 3 | 4;
export type Value = number | boolean | readonly number[] | readonly boolean[];

export type Tolerance =
  { readonly kind: 'exact' } | { readonly kind: 'relative' | 'absolute'; readonly bits: number };

export interface F64Form {
  readonly name: string;
  readonly params: readonly ShaderType[];
  readonly ret: ShaderType;
  readonly body: (args: readonly Expr[]) => readonly Stmt[];
  readonly sample: (random: Random) => readonly Value[];
  readonly within: Tolerance;
}

export const EXACT: Tolerance = { kind: 'exact' };
export const relative = (bits: number): Tolerance => ({ kind: 'relative', bits });
export const absolute = (bits: number): Tolerance => ({ kind: 'absolute', bits });

export const vec64 = (n: Lanes): ShaderType => ({ kind: 'vec64', n });
export const mat64 = (cols: Lanes, rows: Lanes): ShaderType => ({
  kind: 'mat',
  cols,
  rows,
  elem: 'f64',
});

export const returns =
  (value: (args: readonly Expr[]) => Expr) =>
  (args: readonly Expr[]): readonly Stmt[] => [{ s: 'return', expr: value(args) }];

export const calls = (fn: string, type: ShaderType = f64T) =>
  returns((args) => ({ op: 'call', type, fn, args }));

export const operates = (bop: '+' | '-' | '*' | '/' | '%', type: ShaderType = f64T) =>
  returns(([a, b]) => ({ op: 'binop', type, bop, a: a!, b: b! }));

const sign = (random: Random): number => (random() < 0.5 ? -1 : 1);

export type Sampler = (random: Random) => number;
export const between =
  (low: number, high: number): Sampler =>
  (random) =>
    low + (high - low) * (random() + random() * 2 ** -32);
export const powersFrom =
  (low: number, high: number): Sampler =>
  (random) =>
    (1 + random() + random() * 2 ** -26) * 2 ** (low + Math.floor(random() * (high - low + 1)));
export const signedPowersFrom =
  (low: number, high: number): Sampler =>
  (random) =>
    sign(random) * powersFrom(low, high)(random);
export const UNIT_SIZED: Sampler = (random) => sign(random) * between(0.25, 4)(random);
export const wholeBelow =
  (limit: number): Sampler =>
  (random) =>
    Math.floor(random() * limit);

const asPair = (x: number): number => {
  const [high, low] = splitF64(x);
  return high + low;
};

const lanesOf = (type: ShaderType): number =>
  type.kind === 'vec64' ? type.n : type.kind === 'mat' ? type.cols * type.rows : 1;

export function sampled(type: ShaderType, sampler: Sampler, random: Random): Value {
  const lanes = Array.from({ length: lanesOf(type) }, () => asPair(sampler(random)));
  return type.kind === 'f64' ? lanes[0]! : lanes;
}

const chunk = (words: readonly number[], rows: number, column: number): readonly number[] =>
  words.slice(column * rows, (column + 1) * rows);

export function toWords(type: ShaderType, value: Value): unknown {
  if (type.kind === 'f64') return splitF64(value as number);
  if (type.kind === 'vec64') {
    const pairs = (value as readonly number[]).map((x) => splitF64(x));
    return { hi: pairs.map(([high]) => high), lo: pairs.map(([, low]) => low) };
  }
  if (type.kind !== 'mat' || type.elem !== 'f64') return value;
  const column = (j: number): unknown =>
    toWords({ kind: 'vec64', n: type.rows }, chunk(value as readonly number[], type.rows, j));
  return Object.fromEntries(Array.from({ length: type.cols }, (_, j) => [`c${j}`, column(j)]));
}

type Pair = readonly [high: number, low: number];

function pairsOf(type: ShaderType, words: unknown): readonly Pair[] | undefined {
  if (type.kind === 'f64') return [words as Pair];
  if (type.kind === 'vec64') {
    const { hi, lo } = words as { hi: readonly number[]; lo: readonly number[] };
    return hi.map((high, i) => [high, lo[i]!]);
  }
  if (type.kind !== 'mat' || type.elem !== 'f64') return undefined;
  const columns = words as Readonly<Record<string, unknown>>;
  return Array.from({ length: type.cols }, (_, j) =>
    pairsOf({ kind: 'vec64', n: type.rows }, columns[`c${j}`])!,
  ).flat();
}

const joined = ([high, low]: Pair): number => (low === 0 ? high : high + low);

export const fromWords = (type: ShaderType, words: unknown): readonly number[] =>
  pairsOf(type, words)?.map(joined) ?? [words].flat().map(Number);

const isNormalized = ([high, low]: Pair): boolean =>
  Number.isNaN(high) || (Number.isFinite(high) ? Math.fround(high + low) === high : low === 0);

export const areNormalized = (type: ShaderType, words: unknown): boolean =>
  pairsOf(type, words)?.every(isNormalized) ?? true;
