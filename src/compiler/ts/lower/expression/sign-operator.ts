import type { PrefixUnaryExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { authorTypeText } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isKindlessBitwise } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { refuseIdentityKind, refuseNegationKind } from '../operator-kinds.js';
import { pushDiag } from '../push-diag.js';
import { refuseKeyOperand } from './key-operands.js';
import { foldKindlessOrRefuse } from './kindless-division.js';

export function lowerNegation(
  operand: Expr,
  node: PrefixUnaryExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (refuseKeyOperand(operand.type, '-', node, sourceFile, diagnostics)) return undefined;
  if (isKindlessBitwise(operand)) {
    const negated: Expr = { op: 'unop', type: operand.type, a: operand };
    return foldKindlessOrRefuse(negated, node, sourceFile, diagnostics);
  }
  const k = operand.type.kind === 'vec' ? operand.type.elem : typeKey(operand.type);
  if (k === 'u32') {
    const n = operand.type.kind === 'vec' ? operand.type.n : 0;
    const zero = n === 0 ? '0u' : `vec${String(n)}u(0u)`;
    const signed = n === 0 ? 'i32(x)' : `vec${String(n)}i(x)`;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Unary "-" is not defined on ${authorTypeText(operand.type)}; WGSL has no negation for an ` +
        `unsigned integer. Write ${zero} - x to wrap, or ${signed} to change kind first.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (refuseNegationKind(operand.type, node, sourceFile, diagnostics)) return undefined;
  return { op: 'unop', type: operand.type, a: operand };
}

export function lowerIdentity(
  operand: Expr,
  node: PrefixUnaryExpression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const k = operand.type.kind === 'vec' ? operand.type.elem : typeKey(operand.type);
  if (refuseKeyOperand(operand.type, '+', node, sourceFile, diagnostics)) return undefined;
  if (k === 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Unary "+" requires a numeric operand, got ${authorTypeText(operand.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (refuseIdentityKind(operand.type, node, sourceFile, diagnostics)) return undefined;
  return operand;
}
