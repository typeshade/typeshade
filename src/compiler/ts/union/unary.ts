// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { PrefixUnaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { dispatchOnTags } from './dispatch.js';
import { isUnion } from './registry.js';

export function lowerUnionUnary(
  node: PrefixUnaryExpression,
  operand: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-union-op' {
  const kind = node.operator;
  const numeric =
    kind === SyntaxKind.MinusToken ||
    kind === SyntaxKind.PlusToken ||
    kind === SyntaxKind.TildeToken;
  if (!numeric || !isUnion(operand.type)) return 'not-a-union-op';
  return dispatchOnTags(
    node,
    [{ node: node.operand, value: operand }],
    {
      prepare: (cases) => cases,
      lower: (out) => scope.lower.expression(node, sourceFile, scope, out),
    },
    scope,
    sourceFile,
    diagnostics,
  );
}
