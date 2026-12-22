import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  PropertyAccessExpression,
  SourceFile,
  ThisExpression,
} from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { LoweringScope, type Binding } from '../../context.js';
import { staticName } from '../../class-names/static-fields.js';
import {
  inheritedPrivateStaticField,
  namespaceOwnerOf,
  staticFieldRead,
  staticOwnerOf,
} from '../static-field-access.js';

export function rootLValueName(node: Expression): Identifier | ThisExpression | undefined {
  if (isIdentifier(node)) return node;
  if (node.kind === SyntaxKind.ThisKeyword) return node as ThisExpression;
  if (isParenthesizedExpression(node)) return rootLValueName(node.expression);
  if (isPropertyAccessExpression(node) || isElementAccessExpression(node)) {
    return rootLValueName(node.expression);
  }
  return undefined;
}

export function staticRootOf(
  node: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
  into = false,
):
  | { binding: Binding; owner: string; at: PropertyAccessExpression; whole: boolean }
  | { refused: string }
  | { said: true }
  | undefined {
  const target = unwrapParens(node);
  let at = target;
  for (;;) {
    if (isPropertyAccessExpression(at)) {
      const owner = staticOwnerOf(at.expression, scope) ?? namespaceOwnerOf(at, scope);
      if (owner !== undefined) {
        const binding = staticFieldRead(owner, at, scope, sourceFile)?.binding;
        if (binding !== undefined) {
          return { binding, owner, at, whole: at === target && !into };
        }
        if (scope.declarationRefused(staticName(owner, at.name.text, sourceFile))) {
          return { said: true };
        }
        const refused = inheritedPrivateStaticField(owner, at.name.text, scope, sourceFile);
        return refused === undefined ? undefined : { refused };
      }
      at = unwrapParens(at.expression);
      continue;
    }
    if (isElementAccessExpression(at)) {
      at = unwrapParens(at.expression);
      continue;
    }
    return undefined;
  }
}

export function unwrapParens(node: Expression): Expression {
  return isParenthesizedExpression(node) ? unwrapParens(node.expression) : node;
}
