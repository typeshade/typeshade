import ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import { f32T } from '../../../../core/ir/types.js';
import { F32_MAX } from '../../../../core/f32-max.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';

export function lowerNumericLiteral(
  node: ts.NumericLiteral,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const v = Number(node.text);
  if (Number.isFinite(v) && Math.abs(v) > F32_MAX) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${node.text} is outside the range of f32 (about ±3.4e38), and there is no wider ` +
        `type here for it to take.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'lit', type: f32T, value: v };
}
