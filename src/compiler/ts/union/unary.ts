// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { dispatchOnTags } from './dispatch.js';
import { isUnion } from './registry.js';

export function lowerUnionUnary(
  node: ts.PrefixUnaryExpression,
  operand: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-union-op' {
  const kind = node.operator;
  const numeric =
    kind === ts.SyntaxKind.MinusToken ||
    kind === ts.SyntaxKind.PlusToken ||
    kind === ts.SyntaxKind.TildeToken;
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
