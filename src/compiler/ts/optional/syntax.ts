import { isFunctionValue } from '../function-values/registry.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Node, TypeNode } from 'typescript/ast';
import {
  isIdentifier,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import { typeKey } from '../../../core/ir/types.js';
import { optionalAbsence } from './registry.js';

export function isUndefinedLiteral(node: Node): boolean {
  let x: Node = node;
  while (isParenthesizedExpression(x)) x = x.expression;
  return isIdentifier(x) && x.text === 'undefined';
}

export function optionalTestOperand(node: BinaryExpression): Expression | undefined {
  const op = node.operatorToken.kind;
  const loose = op === SyntaxKind.EqualsEqualsToken || op === SyntaxKind.ExclamationEqualsToken;
  if (
    !loose &&
    op !== SyntaxKind.EqualsEqualsEqualsToken &&
    op !== SyntaxKind.ExclamationEqualsEqualsToken
  ) {
    return undefined;
  }
  const literal = (e: Expression): boolean => {
    let x = e;
    while (isParenthesizedExpression(x)) x = x.expression;
    return isUndefinedLiteral(x) || x.kind === SyntaxKind.NullKeyword;
  };
  return literal(node.right) ? node.left : literal(node.left) ? node.right : undefined;
}

export function writesUndefinedUnion(type: TypeNode | undefined): boolean {
  let t = type;
  while (t !== undefined && isParenthesizedTypeNode(t)) t = t.type;
  return (
    t !== undefined &&
    isUnionTypeNode(t) &&
    t.types.some((m) => m.kind === SyntaxKind.UndefinedKeyword)
  );
}

export function absentRemedyValue(inner: ShaderType, spell: (t: ShaderType) => string): string {
  const k = typeKey(inner);
  if (k === 'f32') return '0.';
  if (k === 'i32' || k === 'u32') return '0';
  if (k === 'bool') return 'false';
  if (isFunctionValue(inner)) return 'f';
  if (inner.kind === 'vec') return `${spell(inner).replace(/<.*$/, '')}()`;
  return `${spell(inner)}()`;
}

export function absentLiteral(node: Expression): 1 | 2 | undefined {
  let x = node;
  while (isParenthesizedExpression(x)) x = x.expression;
  return isUndefinedLiteral(x) ? 1 : x.kind === SyntaxKind.NullKeyword ? 2 : undefined;
}

export function presenceTest(name: string, type: ShaderType): string {
  const mask = optionalAbsence(type);
  return `${name} ${mask === 3 ? '!= null' : mask === 2 ? '!== null' : '!== undefined'}`;
}
