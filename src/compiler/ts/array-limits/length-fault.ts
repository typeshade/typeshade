import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Node, VariableDeclaration } from 'typescript/ast';
import { isBinaryExpression, isNumericLiteral } from 'typescript/ast/is';
import type { Integer } from '../abstract-const/number-of.js';
import { writtenTypeText } from '../abstract-const/written-syntax.js';
import { constantNamed } from '../lower/array-constructor/constant-named.js';
import { evaluated, holderOfStep, stepped } from '../lower/array-constructor/field-length.js';
import { unparenthesized } from '../lower/array-constructor/form.js';
import { writtenText } from '../written-context.js';

const WHOLE = 'and each step of a length is a whole number';

const unread = (node: Node): string =>
  `"${writtenText(node)}" is not supported yet in the length of a written array type`;

function stepFault(step: BinaryExpression, a: Integer, b: Integer): string {
  const value = stepped(step.operatorToken.kind, a, b);
  if (value === undefined) return unread(step);
  const type = holderOfStep(step.operatorToken.kind, a, b);
  const shown = `${a.value} ${step.operatorToken.getText()} ${b.value}`;
  if (!Number.isFinite(value)) return `${shown} has no value`;
  if (type === undefined && !Number.isInteger(value)) return `${shown} is ${value}, ${WHOLE}`;
  const holder = type === undefined ? 'no integer type holds' : `${type} does not hold`;
  return `${shown} is ${Math.trunc(value)}, which ${holder}`;
}

function faultOf(written: Expression, seen: Set<Node>): string {
  const e = unparenthesized(written);
  if (isNumericLiteral(e)) return `${e.text} is not a whole number that a shader holds`;
  if (e.kind === SyntaxKind.TrueKeyword || e.kind === SyntaxKind.FalseKeyword)
    return `${e.getText()} is a bool`;
  if (isBinaryExpression(e)) {
    const a = evaluated(e.left);
    if (a === undefined) return faultOf(e.left, seen);
    const b = evaluated(e.right);
    return b === undefined ? faultOf(e.right, seen) : stepFault(e, a, b);
  }
  const constant = constantNamed(e);
  return constant === undefined ? unread(e) : constantFault(constant, seen);
}

export function constantFault(constant: VariableDeclaration, seen = new Set<Node>()): string {
  if (seen.has(constant)) return 'it is defined in terms of itself';
  seen.add(constant);
  if (constant.initializer === undefined) return 'it has no value in this file';
  if (evaluated(constant.initializer) === undefined) return faultOf(constant.initializer, seen);
  return `it does not fit in ${writtenTypeText(constant, constant.getSourceFile()) ?? 'an integer'}`;
}
