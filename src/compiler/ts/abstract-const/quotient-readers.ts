import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import {
  combined,
  constant,
  integerDivision,
  negated,
  runtime,
  type Quotient,
} from './edited-quotient.js';
import { exportedFunction } from './exported.js';
import { integerOf, provenNonZero } from './number-of.js';
import { constNumber } from './tree-operand.js';
import { heldIn, storesOf, usesOf, type Stores } from './uses-of.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';
import {
  BITWISE,
  scalarOfTypeText,
  skipParenNodes,
  writtenResultText,
  writtenTypeText,
} from './written-syntax.js';

const K = ts.SyntaxKind;
const DEPTH = 64;
const LARGEST = 2147483647;
const LARGEST_F32 = { i32: 2147483520, u32: 4294967040 };

const ARITHMETIC = new Set([
  K.PlusToken,
  K.MinusToken,
  K.AsteriskToken,
  K.SlashToken,
  K.PercentToken,
]);

const COMPARISONS = new Map<ts.SyntaxKind, (a: number, b: number) => boolean>([
  [K.LessThanToken, (a, b) => a < b],
  [K.GreaterThanToken, (a, b) => a > b],
  [K.LessThanEqualsToken, (a, b) => a <= b],
  [K.GreaterThanEqualsToken, (a, b) => a >= b],
  [K.EqualsEqualsToken, (a, b) => a === b],
  [K.EqualsEqualsEqualsToken, (a, b) => a === b],
  [K.ExclamationEqualsToken, (a, b) => a !== b],
  [K.ExclamationEqualsEqualsToken, (a, b) => a !== b],
]);

const WHOLE = new Map<string, (x: number) => number>([
  ['floor', Math.floor],
  ['ceil', Math.ceil],
  ['trunc', Math.trunc],
  ['sign', Math.sign],
  ['abs', Math.abs],
]);

const numberIn = (e: ts.Expression): number | undefined => {
  const n = skipParenNodes(e);
  if (ts.isNumericLiteral(n)) return Number(n.text);
  if (ts.isPrefixUnaryExpression(n) && n.operator === K.MinusToken) {
    const x = numberIn(n.operand);
    return x === undefined ? undefined : -x;
  }
  return integerOf(n) ?? constNumber(n);
};

const agrees = (q: Quotient): boolean =>
  q.known !== undefined
    ? Object.is(q.known.ts, q.known.gpu) || q.known.ts === q.known.gpu
    : q.type === 'f32'
      ? q.roundedByAuthor === true || q.exactLater === true
      : !q.wraps;

const BOUNDS = new Map<string, (...xs: number[]) => number>([
  ['max', Math.max],
  ['min', Math.min],
]);

const sameBits = (q: Quotient): boolean =>
  q.type === 'f32' || q.known === undefined || (q.known.ts | 0) === (q.known.gpu | 0);

const fits = (type: 'i32' | 'u32', x: number): boolean =>
  Number.isInteger(x) && (type === 'i32' ? (x | 0) === x : x >>> 0 === x);

const JUMPS = new Set(['round', 'fract', 'step', 'modf', 'frexp']);

const settled = (q: Quotient): boolean =>
  agrees(q) &&
  (q.type !== 'f32' || (q.known === undefined ? !q.unbounded : Math.abs(q.known.gpu) <= LARGEST));

const F32_INTEGERS = 16777216;

function roundingKeepsOrder(over: number, than: number): boolean {
  let scale = 1;
  while (!Number.isInteger(than * scale) && scale < F32_INTEGERS) scale *= 2;
  return Number.isInteger(than * scale) && Math.abs(than * over) * scale < F32_INTEGERS;
}

function remainderAgrees(q: Quotient, other: number, first: boolean): boolean {
  if (q.known === undefined) return false;
  const turns = (x: number): number => Math.trunc(first ? x / other : other / x);
  return turns(q.known.ts) === turns(q.known.gpu);
}

const rounded = ({ known, ...q }: Quotient): Quotient => ({
  ...q,
  type: 'f32',
  roundedByAuthor: true,
  ...(known && { known: { ts: Math.fround(known.ts), gpu: Math.fround(known.gpu) } }),
});

const asInteger = (type: string, x: number): number => (type === 'u32' ? x >>> 0 : x | 0);

const fromF32 = (type: string, x: number): number =>
  Number.isNaN(x)
    ? 0
    : Math.trunc(
        type === 'u32'
          ? Math.min(Math.max(x, 0), LARGEST_F32.u32)
          : Math.min(Math.max(x, -LARGEST - 1), LARGEST_F32.i32),
      );

function convertedAgrees(type: string, q: Quotient): boolean {
  if (q.type !== 'f32') return true;
  if (q.exactLater === true) return type === 'i32';
  if (q.known === undefined) return q.roundedByAuthor === true && !q.unbounded;
  return asInteger(type, q.known.ts) === fromF32(type, q.known.gpu);
}

function builtinName(callee: ts.Expression): string | undefined {
  if (ts.isIdentifier(callee)) return callee.text;
  return ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === 'Math'
    ? callee.name.text
    : undefined;
}

function unreadOf({ known, integerOver: _, exactLater: __, ...q }: Quotient): Quotient {
  const differs = known !== undefined && q.type !== 'f32' && known.ts !== known.gpu;
  return { ...q, wraps: q.wraps || differs };
}

const NEAR_ENOUGH = 1073741824;
const FARTHEST_STEPS = 8388608;
const ROOM = 4194304;
const SMALLEST_STEP = 256;

function leavesRoom(value: number): boolean {
  let scale = 1;
  while (!Number.isInteger(value * scale) && scale < SMALLEST_STEP) scale *= 2;
  return Number.isInteger(value * scale) && Math.abs(value) * scale <= ROOM;
}

function heldLater(q: Quotient, stores: Stores): Quotient {
  if (stores === 'none' || stores === 'replaced') return q;
  if (stores === 'stepped' && q.exactLater === true) return q;
  if (q.type !== 'f32' && q.known !== undefined) {
    const { gpu } = q.known;
    const wrapsBelow = q.type === 'u32' && gpu < FARTHEST_STEPS;
    const near = stores === 'stepped' && Math.abs(gpu) <= NEAR_ENOUGH && !wrapsBelow;
    return { ...unreadOf(q), wraps: q.wraps || !near };
  }
  const exact = q.type === 'f32' && settled(q) && q.known !== undefined;
  return stores === 'stepped' && exact && leavesRoom(q.known!.gpu)
    ? { ...unreadOf(q), exactLater: true }
    : unreadOf(q);
}

function orderedBesideSteps(other: number): boolean {
  const held = Math.fround(other);
  return held === other || !Number.isInteger(held * SMALLEST_STEP);
}

interface Walk {
  readonly seen: ReadonlySet<ts.Node>;
  readonly steps: { left: number };
}

const STEPS = 2000;

function assignmentAgrees(p: ts.BinaryExpression, q: Quotient, first: boolean): boolean {
  const op = p.operatorToken.kind;
  if (!first || q.type === 'f32') return agrees(q);
  if (op !== K.SlashEqualsToken && op !== K.PercentEqualsToken) return true;
  return provenNonZero(p.right) && (q.type === 'u32' || (integerOf(p.right) ?? -1) !== -1);
}

export function readersAgree(
  e: ts.Node,
  q: Quotient,
  walk: Walk = { seen: new Set(), steps: { left: STEPS } },
): boolean {
  const { seen, steps } = walk;
  if (seen.size > DEPTH || steps.left-- <= 0) return false;
  const past = (d: ts.Node): Walk => ({ seen: new Set([...seen, d]), steps });
  const n = skipParenUp(e);
  const p = n.parent;
  if (!sameBits(q)) return false;
  const unread = unreadOf(q);
  const on = (next: ts.Node, value: Quotient): boolean => readersAgree(next, value, walk);
  if (ts.isPrefixUnaryExpression(p)) {
    if (p.operator === K.MinusToken) return on(p, negated(q));
    return p.operator === K.TildeToken || agrees(q);
  }
  if (ts.isBinaryExpression(p)) {
    const op = p.operatorToken.kind;
    const first = p.left === n;
    if (op === K.GreaterThanGreaterThanToken && first && q.type === 'u32') {
      return q.known !== undefined && q.known.gpu <= LARGEST;
    }
    if (BITWISE.has(op)) return true;
    const other = numberIn(first ? p.right : p.left);
    const compare = COMPARISONS.get(op);
    if (compare !== undefined) {
      if (q.exactLater === true) return other === undefined || orderedBesideSteps(other);
      if (other !== undefined && q.integerOver !== undefined) {
        return roundingKeepsOrder(q.integerOver, other);
      }
      if (other === undefined || q.known === undefined) return agrees(q);
      const { ts: exact, gpu } = q.known;
      const held = q.type === 'f32' ? Math.fround(other) : other;
      return first
        ? compare(exact, other) === compare(gpu, held)
        : compare(other, exact) === compare(held, gpu);
    }
    if (op === K.EqualsToken && first) return true;
    if (!ARITHMETIC.has(op) && !(op === K.EqualsToken && heldIn(n) !== undefined)) {
      return assignmentAgrees(p, q, first);
    }
    if (q.wraps && (op === K.SlashToken || op === K.PercentToken)) return false;
    if (op === K.SlashToken && (q.type === 'i32' || q.type === 'u32')) {
      const peer = other === undefined || !fits(q.type, other) ? runtime(q.type) : constant(other);
      const nonZero = (): boolean => first && provenNonZero(p.right);
      const next = integerDivision(first ? q : peer, first ? peer : q, q.type, nonZero);
      return next !== undefined && on(p, next);
    }
    if (ARITHMETIC.has(op) && other === undefined) {
      return settled(q) || ((q.type !== 'f32' || op !== K.PercentToken) && on(p, unread));
    }
    if (other !== undefined && ARITHMETIC.has(op)) {
      const jumps = op === K.PercentToken && q.type === 'f32' && !remainderAgrees(q, other, first);
      const value = first ? combined(op, q, constant(other)) : combined(op, constant(other), q);
      return !jumps && on(p, value);
    }
  }
  const target = heldIn(n);
  if (target !== undefined) {
    const written = writtenTypeText(target, target.getSourceFile());
    const float = written !== undefined && scalarOfTypeText(written) === 'f32';
    if (written !== undefined && !float) return agrees(q);
    const held = float ? rounded(q) : q;
    if (seen.has(target)) return q.type !== 'f32' && agrees(unread);
    const value = heldLater(held, storesOf(target));
    return usesOf(target).every((id) => readersAgree(id, value, past(target)));
  }
  if (ts.isReturnStatement(p)) {
    const fn = ts.findAncestor(p, ts.isFunctionLike);
    if (fn === undefined) return agrees(q);
    const result = writtenResultText(fn, fn.getSourceFile());
    const float = result !== undefined && scalarOfTypeText(result) === 'f32';
    if (result !== undefined && !float) return agrees(q);
    const held = float ? rounded(q) : q;
    const leaves = q.type === 'f32' && exportedFunction(fn, fn.getSourceFile());
    if (!ts.isFunctionDeclaration(fn) || fn.name === undefined || seen.has(fn)) {
      return float || leaves || agrees(q);
    }
    return identifiersNamed(fn.getSourceFile(), fn.name.text)
      .filter((id) => id !== fn.name && !ts.isExportSpecifier(id.parent))
      .every((id) =>
        ts.isCallExpression(id.parent) && id.parent.expression === id
          ? readersAgree(id.parent, held, past(fn))
          : agrees(held),
      );
  }
  if (ts.isCallExpression(p) && p.expression !== n) {
    const callee = builtinName(p.expression);
    if (callee === undefined) return agrees(q);
    if (callee === 'i32' || callee === 'u32') return convertedAgrees(callee, q);
    if (callee === 'f32') return on(p, rounded(q));
    if (scalarOfTypeText(callee) === 'f32') return true;
    const index = p.arguments.indexOf(n as ts.Expression);
    const fn = calleeAt(callee, p);
    if (fn !== undefined) {
      const param = fn.parameters[index];
      const written = param && writtenTypeText(param, p.getSourceFile());
      if (param === undefined || written === undefined || scalarOfTypeText(written) !== 'f32') {
        return agrees(q);
      }
      if (written !== 'f32' || seen.has(param)) return true;
      const held = heldLater(rounded(q), storesOf(param));
      return usesOf(param).every((id) => readersAgree(id, held, past(param)));
    }
    if (callee === 'select') return index < 2 ? on(p, q) : agrees(q);
    const bound = BOUNDS.get(callee);
    if (bound !== undefined && q.known !== undefined) {
      const others = p.arguments.filter((a) => a !== n).map(numberIn);
      if (others.every((x) => x !== undefined)) {
        const { ts: exact, gpu } = q.known;
        return on(p, { ...q, known: { ts: bound(exact, ...others), gpu: bound(gpu, ...others) } });
      }
    }
    const whole = WHOLE.get(callee);
    if (whole === undefined) return settled(q) || (!JUMPS.has(callee) && on(p, unread));
    if (q.known === undefined)
      return callee === 'abs' ? on(p, q.exactLater ? q : unread) : agrees(q);
    const known = { ts: whole(q.known.ts), gpu: whole(q.known.gpu) };
    if (callee !== 'abs' && Math.fround(known.ts) !== Math.fround(known.gpu)) return false;
    return on(p, { ...q, known });
  }
  if (ts.isConditionalExpression(p) && p.condition !== n) return on(p, q);
  return agrees(q);
}
