// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import { isIdentifier, isPropertyAccessExpression } from 'typescript/ast/is';
import type { LoweringScope } from '../context.js';
import { declaresParamDefault } from '../lower/param-defaults.js';
import { calleeNamed } from './named.js';

export function declaredOmittable(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): (i: number) => boolean {
  const decl =
    isIdentifier(node) || isPropertyAccessExpression(node)
      ? calleeNamed(node, sourceFile, scope)
      : undefined;
  if (decl === undefined) return () => false;
  const captured = scope.capturesOf(decl.name).length;
  return (i) => declaresParamDefault(decl, captured + i);
}
