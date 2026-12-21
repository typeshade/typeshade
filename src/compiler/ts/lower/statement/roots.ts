import { ts } from '../../api/index.js';
import { LoweringScope, type Binding } from '../../context.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import {
  inheritedPrivateStaticField,
  staticFieldRead,
  staticOwnerOf,
} from '../static-field-access.js';

export function rootLValueName(node: ts.Expression): ts.Identifier | ts.ThisExpression | undefined {
  if (ts.isIdentifier(node)) return node;
  if (node.kind === ts.SyntaxKind.ThisKeyword) return node as ts.ThisExpression;
  if (ts.isParenthesizedExpression(node)) return rootLValueName(node.expression);
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return rootLValueName(node.expression);
  }
  return undefined;
}

export function staticRootOf(
  node: ts.Expression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
  into = false,
):
  | { binding: Binding; owner: string; written: string; whole: boolean }
  | { refused: string }
  | { said: true }
  | undefined {
  const target = unwrapParens(node);
  let at = target;
  for (;;) {
    if (ts.isPropertyAccessExpression(at)) {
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
    if (ts.isElementAccessExpression(at)) {
      at = unwrapParens(at.expression);
      continue;
    }
    return undefined;
  }
}

export function unwrapParens(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? unwrapParens(node.expression) : node;
}
