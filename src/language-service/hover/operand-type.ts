import { SyntaxKind, type Expression } from 'typescript/ast';
import {
  isBinaryExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection/erasing-operators.js';
import type { ProgramView } from '../session/program-view.js';
import { checkerTypeName } from './checker-type.js';

export const LITERAL = 'literal';

const VECTOR = /^vec([234])(i|u|b|f64)?$/;
const MATRIX = /^mat([234])x([234])$/;

const ELEMENT_OF_SUFFIX: Readonly<Record<string, string>> = {
  '': 'f32',
  i: 'i32',
  u: 'u32',
  f64: 'f64',
};

const elementOf = (vector: RegExpExecArray): string | undefined =>
  ELEMENT_OF_SUFFIX[vector[2] ?? ''];

function combined(left: string, right: string, operator: SyntaxKind): string | undefined {
  const times = operator === SyntaxKind.AsteriskToken;
  if (left === LITERAL || right === LITERAL) {
    const other = left === LITERAL ? right : left;
    return other === LITERAL || other === 'bool' ? undefined : other;
  }
  const [leftMatrix, rightMatrix] = [MATRIX.exec(left), MATRIX.exec(right)];
  if (left === right) {
    return times && leftMatrix !== null && leftMatrix[1] !== leftMatrix[2] ? undefined : left;
  }
  const matrix = leftMatrix ?? rightMatrix;
  if (matrix !== null) {
    const other = leftMatrix === null ? left : right;
    if (other === 'f32') return matrix[0];
    const square = matrix[1] === matrix[2];
    return times && square && other === `vec${matrix[1]!}` ? other : undefined;
  }
  const [leftVector, rightVector] = [VECTOR.exec(left), VECTOR.exec(right)];
  const vector = leftVector ?? rightVector;
  const scalar = leftVector === null ? left : right;
  return vector !== null && elementOf(vector) === scalar ? vector[0] : undefined;
}

function compared(left: string, right: string): string | undefined {
  const side = left === LITERAL ? right : left;
  const vector = VECTOR.exec(side);
  if (vector === null) return 'bool';
  return left === right ? `vec${vector[1]!}b` : undefined;
}

export function operandType(view: ProgramView, expression: Expression): string | undefined {
  if (isParenthesizedExpression(expression)) return operandType(view, expression.expression);
  if (isNumericLiteral(expression)) return LITERAL;
  if (isPrefixUnaryExpression(expression) && ERASING_UNARY_OPERATORS.has(expression.operator)) {
    return operandType(view, expression.operand);
  }
  if (isBinaryExpression(expression)) {
    const kind = expression.operatorToken.kind;
    const result = ERASING_OPERATORS.get(kind);
    if (result !== undefined) {
      const left = operandType(view, expression.left);
      const right = operandType(view, expression.right);
      if (left === undefined || right === undefined) return undefined;
      return result === 'bool' ? compared(left, right) : combined(left, right, kind);
    }
  }
  const type = view.checker.getTypeAtLocation(expression);
  return checkerTypeName(view, type, expression);
}
