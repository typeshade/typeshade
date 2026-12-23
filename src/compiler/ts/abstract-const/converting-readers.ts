import { SyntaxKind } from 'typescript/ast';
import type { Node, TypeNode } from 'typescript/ast';
import {
  findAncestor,
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isPrefixUnaryExpression,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { skipParenUp } from './syntax-lookup.js';
import { heldIn, replacedBy, usesOf } from './uses-of.js';
import { scalarOfTypeText, writtenTypeText } from './written-syntax.js';

const BIT_READERS = new Set([
  SyntaxKind.BarToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.CaretToken,
]);

const SHIFT_READERS = new Set([
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

export function readAsI32Bits(division: Node): boolean {
  const use = skipParenUp(division);
  const p = use.parent;
  if (isPrefixUnaryExpression(p)) return p.operator === SyntaxKind.TildeToken;
  if (!isBinaryExpression(p)) return false;
  const kind = p.operatorToken.kind;
  return BIT_READERS.has(kind) || (SHIFT_READERS.has(kind) && p.left === use);
}

export function writtenConversionReads(division: Node): boolean {
  const use = skipParenUp(division);
  const p = use.parent;
  return (
    isCallExpression(p) &&
    isIdentifier(p.expression) &&
    (p.expression.text === 'i32' || p.expression.text === 'u32') &&
    p.arguments.length === 1 &&
    p.arguments[0] === use
  );
}

const integerText = (type: TypeNode | undefined): boolean => {
  const scalar = type === undefined ? undefined : scalarOfTypeText(type.getText());
  return scalar === 'i32' || scalar === 'u32';
};

export function declaredIntegerReads(division: Node): boolean {
  const use = skipParenUp(division);
  const p = use.parent;
  if (isVariableDeclaration(p)) return p.initializer === use && integerText(p.type);
  if (!isReturnStatement(p)) return false;
  const fn = findAncestor(p, isCodeSignature);
  return fn !== undefined && integerText(fn.type);
}

export function onlyConverted(
  division: Node,
  type: 'i32' | 'u32',
  seen: Set<Node> = new Set(),
): boolean {
  if (writtenConversionReads(division) || declaredIntegerReads(division)) return true;
  if (type === 'i32' && readAsI32Bits(division)) return true;
  const held = heldIn(division);
  if (held === undefined || writtenTypeText(held, held.getSourceFile()) !== undefined) return false;
  if (seen.has(held)) return true;
  seen.add(held);
  const reads = usesOf(held).filter((id) => replacedBy(id) === undefined);
  return reads.length > 0 && reads.every((id) => onlyConverted(id, type, seen));
}
