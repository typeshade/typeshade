import type { BinaryExpression, SourceFile } from 'typescript/ast';
import type { BinOp, Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { isF64, isVec64 } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { TsCompilerDiagnostic } from '../../source-file.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { refuseLiteralPastPeer } from '../refuse-numeric-mismatch.js';

export function isFloatBitOperand(t: ShaderType): boolean {
  if (t.kind === 'vec') return t.elem === 'f32';
  return typeKey(t) === 'f32' || isF64(t) || isVec64(t);
}

export function bitwiseFloatMessage(bit: BinOp, t: ShaderType): string {
  const unsigned = t.kind === 'vec' || t.kind === 'vec64' ? `vec${String(t.n)}u` : 'u32';
  const bits = typeKey(t) === 'f32' ? ', or reinterpret the bits with bitcast<u32>(a)' : '';
  return (
    `Bitwise "${bit}" needs i32 or u32 operands, got ${authorTypeText(t)}. ` +
    `Convert first, e.g. ${unsigned}(a) ${bit} ${unsigned}(b)${bits}.`
  );
}

export function refuseBitwiseFloat(
  bit: BinOp,
  float: ShaderType,
  left: Expr,
  right: Expr,
  node: BinaryExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (refuseLiteralPastPeer(left, node.left, right, node.right, sourceFile, diagnostics)) return;
  pushDiag(diagnostics, sourceFile, node, bitwiseFloatMessage(bit, float), TS_CODES.TYPE_MISMATCH);
}
