import { SyntaxKind } from 'typescript/ast';
import type { Quotient } from './edited-quotient.js';

const K = SyntaxKind;

export type Comparison = (a: number, b: number) => boolean;

export const COMPARISONS = new Map<SyntaxKind, Comparison>([
  [K.LessThanToken, (a, b) => a < b],
  [K.GreaterThanToken, (a, b) => a > b],
  [K.LessThanEqualsToken, (a, b) => a <= b],
  [K.GreaterThanEqualsToken, (a, b) => a >= b],
  [K.EqualsEqualsToken, (a, b) => a === b],
  [K.EqualsEqualsEqualsToken, (a, b) => a === b],
  [K.ExclamationEqualsToken, (a, b) => a !== b],
  [K.ExclamationEqualsEqualsToken, (a, b) => a !== b],
]);

export const SMALLEST_STEP = 256;

const F32_INTEGERS = 16777216;

function roundingKeepsOrder(over: number, than: number): boolean {
  let scale = 1;
  while (!Number.isInteger(than * scale) && scale < F32_INTEGERS) scale *= 2;
  return Number.isInteger(than * scale) && Math.abs(than * over) * scale < F32_INTEGERS;
}

function orderedBesideSteps(other: number): boolean {
  const held = Math.fround(other);
  return held === other || !Number.isInteger(held * SMALLEST_STEP);
}

function truncationKeepsOrder(q: Quotient, compare: Comparison, first: boolean): boolean {
  if (!q.truncates) return true;
  if (q.known === undefined) return false;
  const { exact } = q;
  if (exact === undefined) return true;
  const whole = q.known.gpu;
  const beside = (n: number): boolean =>
    first ? compare(exact, n) === compare(whole, n) : compare(n, exact) === compare(n, whole);
  const [below, above] = [Math.floor(exact), Math.ceil(exact)];
  return [whole, below - 1, below, above, above + 1].every(beside);
}

export function comparisonAgrees(
  q: Quotient,
  compare: Comparison,
  other: number | undefined,
  first: boolean,
  agrees: boolean,
): boolean {
  if (q.reinterprets === 'known') return false;
  if (q.exactLater === true) return other === undefined || orderedBesideSteps(other);
  if (other !== undefined && q.integerOver !== undefined) {
    return roundingKeepsOrder(q.integerOver, other);
  }
  if (other === undefined) return agrees && truncationKeepsOrder(q, compare, first);
  if (q.known === undefined) return agrees && !q.truncates;
  const exact = q.exact ?? q.known.ts;
  const { gpu } = q.known;
  const held = q.type === 'f32' ? Math.fround(other) : other;
  return first
    ? compare(exact, other) === compare(gpu, held)
    : compare(other, exact) === compare(held, gpu);
}
