import { SyntaxKind } from 'typescript/ast';
import {
  CONGRUENT,
  EXACT_CONGRUENT,
  INCONGRUENT,
  UNPROVEN,
  widthOf,
  type Reading,
} from './reading.js';

const EXACT_BITS = 53;

export const incongruentReading = (x: Reading): boolean =>
  x.incongruent === true ||
  (x.tree &&
    x.unknown !== true &&
    x.unproven !== true &&
    x.agreeing !== true &&
    Number.isFinite(x.ts) &&
    x.ts >>> 0 !== x.u32 >>> 0);

const bitLength = (n: number): number => (n === 0 ? 0 : Math.floor(Math.log2(n)) + 1);

function oddBits(n: number): number {
  let m = Math.abs(n);
  while (m > 0 && m % 2 === 0) m /= 2;
  return m <= 1 ? 0 : bitLength(m);
}

const bitsOf = (x: Reading): number | undefined =>
  x.incongruent === true || x.unknown === true
    ? undefined
    : x.agreeing === true
      ? x.bound === undefined
        ? undefined
        : bitLength(x.bound)
      : x.unproven === true
        ? (x.bits ?? EXACT_BITS)
        : Number.isInteger(x.ts)
          ? oddBits(x.ts)
          : undefined;

const exactWith = (xs: readonly Reading[], extra: number): boolean => {
  let sum = extra;
  for (const x of xs) {
    const bits = bitsOf(x);
    if (bits === undefined) return false;
    sum += bits;
  }
  return sum <= EXACT_BITS;
};

export const productStaysExact = (a: Reading, b: Reading): boolean => exactWith([a, b], 0);

const peerBits = (peer: string | undefined): number => (peer === 'i32' ? 31 : 32);

export const productBesideTypedStaysExact = (x: Reading, peer: string | undefined): boolean =>
  exactWith([x], peerBits(peer));

const INT32_RESULT = new Set([
  SyntaxKind.BarToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.CaretToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

function widthAfter(k: SyntaxKind, xs: readonly Reading[]): number | undefined {
  if (INT32_RESULT.has(k)) return 32;
  const widths = xs.map(widthOf);
  if (!widths.every((w) => w !== undefined)) return undefined;
  return k === SyntaxKind.AsteriskToken
    ? widths.reduce((a, b) => a + b, 0)
    : Math.max(...widths) + 1;
}

const unprovenAfter = (k: SyntaxKind, xs: readonly Reading[]): Reading => {
  const bits = widthAfter(k, xs);
  return bits === undefined ? UNPROVEN : bits > EXACT_BITS ? INCONGRUENT : { ...UNPROVEN, bits };
};

export const unprovenPair = (k: SyntaxKind, a: Reading, b: Reading): Reading =>
  a.incongruent === true ||
  b.incongruent === true ||
  (k === SyntaxKind.AsteriskToken && !productStaysExact(a, b))
    ? INCONGRUENT
    : unprovenAfter(k, [a, b]);

export const unprovenBesideTyped = (k: SyntaxKind, xs: readonly Reading[]): Reading =>
  xs.some(
    (x) =>
      x.incongruent === true ||
      (k === SyntaxKind.AsteriskToken && !productBesideTypedStaysExact(x, undefined)),
  )
    ? INCONGRUENT
    : INT32_RESULT.has(k)
      ? { ...UNPROVEN, bits: 32 }
      : UNPROVEN;

export function incongruentReadings(
  xs: readonly Reading[],
): { readonly u32: number; readonly ts: number; readonly unproven?: boolean } | undefined {
  const own = xs.filter(incongruentReading);
  if (own.length === 0) return undefined;
  const proven = own[0]!;
  const stated =
    xs.length === 1 && proven.unproven !== true && proven.signed !== true && !proven.reassigned;
  return stated ? { u32: proven.u32, ts: proven.ts } : { u32: NaN, ts: NaN, unproven: true };
}

export const widestOf = (xs: readonly Reading[]): number =>
  Math.max(
    0,
    ...xs
      .filter((x) => x.unproven !== true || x.bits !== undefined)
      .map(bitsOf)
      .filter((w): w is number => w !== undefined),
  );

const GEOMETRIC_BITS_PER_ROUND = 1 / 3;
const SLOPE_ROUNDS = 12;

const TRIP_BITS = 31;
const STEPPED: Reading = { ...UNPROVEN, stepped: true };

export interface Span {
  readonly width: number;
  readonly magnitude: number;
}

const magnitudeOf = (x: Reading): number =>
  x.agreeing === true
    ? (x.bound ?? 0)
    : x.unproven === true || x.unknown === true || !Number.isFinite(x.ts)
      ? 0
      : Math.abs(x.ts);

export const spanOf = (xs: readonly Reading[]): Span => ({
  width: widestOf(xs),
  magnitude: Math.max(0, ...xs.map(magnitudeOf)),
});

function accumulated(spans: readonly Span[], back: number, executions: number): Reading {
  const recent = spans.slice(-back - 1);
  const steps = recent.slice(1).map((s, i) => s.magnitude - recent[i]!.magnitude);
  const step = steps[0]!;
  if (step <= 0 || steps.some((s) => s !== step)) return UNPROVEN;
  const inexact = Number.isFinite(executions)
    ? spans[0]!.magnitude + (executions - 1) * step >= 2 ** EXACT_BITS
    : bitLength(step) + TRIP_BITS > EXACT_BITS;
  return inexact ? INCONGRUENT : STEPPED;
}

export function unsettled(spans: readonly Span[], executions: number): Reading {
  const widths = spans.map((s) => s.width);
  const back = Math.min(SLOPE_ROUNDS, widths.length - 1);
  if (back <= 0) return UNPROVEN;
  const last = widths[widths.length - 1]!;
  const slope = (last - widths[widths.length - 1 - back]!) / back;
  if (slope < GEOMETRIC_BITS_PER_ROUND) return accumulated(spans, back, executions);
  const remaining = executions - widths.length;
  return Number.isFinite(remaining) && last + slope * remaining <= EXACT_BITS
    ? UNPROVEN
    : INCONGRUENT;
}

export const incongruentBesideTyped = (
  k: SyntaxKind,
  besideTyped: readonly Reading[],
  differing: boolean,
  peer: string | undefined,
): boolean =>
  peer !== 'f32' &&
  besideTyped.some(
    (x) =>
      incongruentReading(x) ||
      (k === SyntaxKind.AsteriskToken && differing && !productBesideTypedStaysExact(x, peer)),
  );

export const sharesExactLowBits = (x: Reading): boolean =>
  x.unknown !== true &&
  (!x.tree ||
    x.agreeing === true ||
    x.exactLowBits === true ||
    (x.unproven !== true && !incongruentReading(x)));

export const congruentAfter = (k: SyntaxKind, xs: readonly Reading[]): Reading =>
  INT32_RESULT.has(k) && xs.every(sharesExactLowBits) ? EXACT_CONGRUENT : CONGRUENT;

export const congruentPair = (k: SyntaxKind, a: Reading, b: Reading): Reading =>
  k === SyntaxKind.AsteriskToken && !productStaysExact(a, b)
    ? INCONGRUENT
    : congruentAfter(k, [a, b]);

export function withoutUnverifiedEdit<T extends { readonly readings: object }>(
  info: T,
  readings: readonly Reading[],
): T {
  return readings.some(incongruentReading)
    ? { ...info, readings: { ...info.readings, noEdit: true } }
    : info;
}
