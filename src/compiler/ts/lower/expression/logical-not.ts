import type { PrefixUnaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { boolT } from '../../../../core/ir/types.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';

export function lowerLogicalNot(
  operand: Expr,
  node: PrefixUnaryExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (operand.type.kind === 'vec' && operand.type.elem === 'bool') {
    const no: Expr = { op: 'lit', type: boolT, value: false };
    return {
      op: 'compare',
      type: operand.type,
      cop: '==',
      a: operand,
      b: {
        op: 'construct',
        type: operand.type,
        args: Array.from({ length: operand.type.n }, () => no),
      },
    };
  }
  if (typeKey(operand.type) !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Unary "!" requires a bool operand, got ${authorTypeText(operand.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return {
    op: 'compare',
    type: boolT,
    cop: '==',
    a: operand,
    b: { op: 'lit', type: boolT, value: false },
  };
}
