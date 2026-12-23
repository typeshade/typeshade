import type { Expression } from 'typescript/ast';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { fitsTarget, isIntScalar } from './int-range.js';
import { isIntegerLiteralNode } from './integer-literal-tree.js';
import { retargetLengthArithmetic } from './length-read.js';
import { statesType } from './written-literal.js';

export function retargetWrittenIntLit(expr: Expr, node: Expression, peer: ShaderType): Expr {
  const folded = foldNumericLit(expr);
  if (folded.op !== 'lit' || typeof folded.value !== 'number') {
    return retargetLengthArithmetic(folded, peer);
  }
  if (!isIntScalar(peer)) return folded;
  if (statesType(node)) return folded;
  if (!isIntegerLiteralNode(node) && folded === expr) return folded;
  if (!isIntegerLiteralNode(node) && !Number.isInteger(folded.value)) return folded;
  if (!isIntegerLiteralNode(node) && expr.op !== 'unop' && expr.op !== 'binop') return folded;
  if (!isIntegerLiteralNode(node) && expr.op === 'lit') return folded;
  if (!fitsTarget(folded.value, peer)) return expr;
  return { op: 'lit', type: peer, value: folded.value };
}
