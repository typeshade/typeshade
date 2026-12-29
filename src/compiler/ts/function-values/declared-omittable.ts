// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { NodeFlags, type Expression, type SourceFile } from 'typescript/ast';
import { isIdentifier, isPropertyAccessExpression, isVariableDeclaration } from 'typescript/ast/is';
import type { LoweringScope } from '../context.js';
import { declarationNamed } from '../lower/closures.js';
import { declaresParamDefault } from '../lower/param-defaults.js';
import { unparenthesized } from './made-function.js';
import { calleeNamed } from './named.js';

function behindConstants(node: Expression, scope: LoweringScope): Expression {
  if (!isIdentifier(node) || scope.resolve(node.text) === undefined) return node;
  const decl = declarationNamed(node.text, node);
  if (decl === undefined || !isVariableDeclaration(decl) || decl.type !== undefined) return node;
  const constant = (decl.parent.flags & NodeFlags.Const) !== 0;
  if (!constant || decl.initializer === undefined) return node;
  return behindConstants(unparenthesized(decl.initializer), scope);
}

export function declaredOmittable(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): (i: number) => boolean {
  const named = behindConstants(node, scope);
  const decl =
    isIdentifier(named) || isPropertyAccessExpression(named)
      ? calleeNamed(named, sourceFile, scope)
      : undefined;
  if (decl === undefined) return () => false;
  const captured = scope.capturesOf(decl.name).length;
  return (i) => declaresParamDefault(decl, captured + i);
}
