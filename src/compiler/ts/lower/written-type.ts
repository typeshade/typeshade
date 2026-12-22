import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  PropertyDeclaration,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { hasNoWrittenType } from '../abstract-const.js';
import { isIntegerSelection, isIntegerWrittenValue } from '../integer-literal-tree.js';
import { untypedListOf } from './expression-array/untyped-list.js';
import { isIntegerWritten } from '../integer-written.js';

const namesAbstractInteger =
  (scope: LoweringScope) =>
  (id: Identifier): boolean =>
    scope.resolve(id.text)?.abstract?.integerWritten === true;

export function writtenIntegerTree(node: Expression, scope: LoweringScope): boolean {
  return isIntegerWrittenValue(node, namesAbstractInteger(scope));
}

export function writtenIntegerSelection(node: Expression, scope: LoweringScope): boolean {
  return isIntegerSelection(node, namesAbstractInteger(scope));
}

export function writtenTypeOf(
  decl: VariableDeclaration | PropertyDeclaration,
  sourceFile: SourceFile,
): TypeNode | undefined {
  const projectedList =
    decl.type !== undefined &&
    decl.initializer !== undefined &&
    untypedListOf(decl.initializer, true) !== undefined &&
    hasNoWrittenType(decl, sourceFile);
  if (projectedList || decl.type?.kind === SyntaxKind.NumberKeyword) return undefined;
  return decl.type;
}

export function writesFloatLiteral(node: Expression): boolean {
  if (isParenthesizedExpression(node)) return writesFloatLiteral(node.expression);
  if (isPrefixUnaryExpression(node)) return writesFloatLiteral(node.operand);
  if (isBinaryExpression(node)) {
    return writesFloatLiteral(node.left) || writesFloatLiteral(node.right);
  }
  return isNumericLiteral(node) && !isIntegerWritten(node);
}

export function takesIntLiteral(
  folded: Expr,
  node: Expression,
): folded is Expr & { readonly op: 'lit'; readonly value: number } {
  return (
    folded.op === 'lit' &&
    typeof folded.value === 'number' &&
    Number.isInteger(folded.value) &&
    !writesFloatLiteral(node)
  );
}
