import type { NumericLiteral, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { f32T } from '../../../../core/ir/types.js';
import { F32_MAX } from '../../../../core/f32-max.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';

export function lowerNumericLiteral(
  node: NumericLiteral,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const v = Number(node.text);
  if (Math.abs(v) > F32_MAX) {
    const shown = Number.isFinite(v) ? node.text : node.getText(sourceFile);
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${shown} is outside the range of f32 (about ±3.4e38), and there is no wider ` +
        `type here for it to take.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'lit', type: f32T, value: v };
}
