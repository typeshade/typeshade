// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, PrefixUnaryExpression } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { castOf } from '../../core/ir/cast-of.js';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { abstractLiteralOf, abstractTreeOf } from './abstract-const.js';
import {
  besideOverriddenStatic,
  readsOverriddenStatic,
} from './abstract-const/overridden-static.js';
import { operatorValue } from './abstract-const/operator-value.js';
import { writeRules, type Binding } from './binding-model.js';
import { fitsTarget } from './int-range.js';
import { namedReadsHeld } from './named-read.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { stripParens } from './select-arms.js';

const reads = new WeakMap<Expr, number>();

export function markUntypedIntegerRead<E extends Expr>(expr: E, binding: Binding): E {
  const value = writeRules(binding).untypedInteger;
  if (value !== undefined) reads.set(expr, value);
  return expr;
}

export function untypedIntegerConst(
  type: ShaderType,
  init: Expr,
  initializer: Expression,
): Pick<Binding, 'untypedInteger'> {
  const value = typeKey(type) === 'i32' ? untypedIntegerOf(init, initializer) : undefined;
  return value === undefined ? {} : { untypedInteger: value };
}

export function readsUntypedInteger(expr: Expr): boolean {
  if (reads.has(expr)) return true;
  if (expr.op === 'select') {
    return readsUntypedInteger(expr.ifTrue) || readsUntypedInteger(expr.ifFalse);
  }
  if (expr.op === 'binop') return readsUntypedInteger(expr.a) || readsUntypedInteger(expr.b);
  return expr.op === 'unop' ? readsUntypedInteger(expr.a) : false;
}

const SHIFTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
  SyntaxKind.LessThanLessThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanEqualsToken,
]);

const OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.BarToken,
  SyntaxKind.CaretToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

type Folded = Expr | undefined;

const isFolded = (expr: Folded): boolean => expr === undefined || expr.op === 'lit';

function prefixValue(expr: Folded, node: PrefixUnaryExpression): number | undefined {
  const operand =
    expr?.op === 'unop'
      ? expr.a
      : expr?.op === 'call' && expr.fn === '~'
        ? expr.args[0]
        : undefined;
  if (operand === undefined && !isFolded(expr)) return undefined;
  const a = untypedIntegerOf(operand, node.operand);
  if (a === undefined) return undefined;
  if (node.operator === SyntaxKind.MinusToken) return 0 - a;
  return node.operator === SyntaxKind.TildeToken ? ~a : undefined;
}

function binaryValue(expr: Folded, node: BinaryExpression): number | undefined {
  const kind = node.operatorToken.kind;
  const operands = expr?.op === 'binop' ? expr : undefined;
  if (!OPERATORS.has(kind) || (operands === undefined && !isFolded(expr))) return undefined;
  const amount = operands?.b;
  const converted = SHIFTS.has(kind) && amount?.op === 'call' && castOf(amount) === 'u32';
  const a = untypedIntegerOf(operands?.a, node.left);
  const b = untypedIntegerOf(converted ? amount.args[0] : amount, node.right);
  return a === undefined || b === undefined ? undefined : operatorValue(kind, a, b, false);
}

export function untypedIntegerOf(expr: Folded, node: Expression): number | undefined {
  const read = expr === undefined ? undefined : reads.get(expr);
  if (read !== undefined) return read;
  const inner = stripParens(node);
  const written = abstractTreeOf(inner);
  if (written !== undefined && readsOverriddenStatic(inner)) return undefined;
  const value =
    written !== undefined
      ? written.integerWritten
        ? written.value
        : undefined
      : isPrefixUnaryExpression(inner)
        ? prefixValue(expr, inner)
        : isBinaryExpression(inner)
          ? binaryValue(expr, inner)
          : undefined;
  if (value === undefined || !Number.isSafeInteger(value)) return undefined;
  if (expr === undefined || (written === undefined && expr.op !== 'lit')) return value;
  const lowered = expr.op === 'lit' ? expr : abstractLiteralOf(expr);
  return lowered?.op === 'lit' && lowered.value === value ? value : undefined;
}

function isShiftOperand(node: Expression): boolean {
  const parent = node.parent;
  if (parent === undefined) return false;
  if (isBinaryExpression(parent)) return SHIFTS.has(parent.operatorToken.kind);
  const passesOn =
    isParenthesizedExpression(parent) ||
    (isConditionalExpression(parent) && parent.condition !== node) ||
    (isCallExpression(parent) &&
      isIdentifier(parent.expression) &&
      parent.expression.text === 'select');
  return passesOn && isShiftOperand(parent);
}

export function untypedIntegerAt(expr: Expr, node: Expression, peer: ShaderType): Expr {
  if (
    namedReadsHeld() ||
    typeKey(expr.type) !== 'i32' ||
    typeKey(peer) !== 'u32' ||
    isShiftOperand(node)
  ) {
    return expr;
  }
  const value = untypedIntegerOf(expr, node);
  return value !== undefined &&
    fitsTarget(value, expr.type) &&
    fitsTarget(value, peer) &&
    !besideOverriddenStatic(node)
    ? { op: 'lit', type: peer, value }
    : expr;
}

export const isUntypedArm = (arm: Expr, node: Expression): boolean =>
  !namedReadsHeld() && untypedIntegerOf(arm, node) !== undefined;
