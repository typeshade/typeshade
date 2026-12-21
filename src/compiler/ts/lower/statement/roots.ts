import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, SourceFile, ThisExpression } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { LoweringScope, type Binding } from '../../context.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import {
  inheritedPrivateStaticField,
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
  | { binding: Binding; owner: string; written: string; whole: boolean }
  | { refused: string }
  | { said: true }
  | undefined {
  const target = unwrapParens(node);
  let at = target;
  for (;;) {
    if (isPropertyAccessExpression(at)) {
      const owner = staticOwnerOf(at.expression, scope);
      if (owner !== undefined) {
        const binding = staticFieldRead(owner, at.name.text, scope, sourceFile)?.binding;
        if (binding !== undefined) {
          return { binding, owner, written: at.name.text, whole: at === target && !into };
        }
        if (scope.declarationRefused(`${owner}_${emittedMemberName(at.name.text)}`)) {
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
