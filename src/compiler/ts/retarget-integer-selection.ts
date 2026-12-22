// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Expression } from 'typescript/ast';
import { isBinaryExpression, isPrefixUnaryExpression } from 'typescript/ast/is';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { isIntegerSelection, isIntegerWrittenValue } from './integer-literal-tree.js';
import { foldNumericLit } from './fold-numeric-lit.js';
import { isIntScalar, retargetIntLitCtx } from './lit-coerce.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { selectArmNodes, stripParens } from './select-arms.js';

const OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
]);

export function retargetIntegerSelection(expr: Expr, node: Expression, target: ShaderType): Expr {
  const inner = stripParens(node);
  if (!isIntegerSelection(inner)) return expr;
  return retypeStructure(expr, inner, target) ?? expr;
}

function literalValue(part: Expr): number | undefined {
  if (part.op === 'unop' && part.a.op !== 'lit') {
    const inner = literalValue(part.a);
    return inner === undefined ? undefined : -inner;
  }
  const folded = foldNumericLit(part);
  return folded.op === 'lit' && typeof folded.value === 'number' ? folded.value : undefined;
}

function retypeLeaf(part: Expr, partNode: Expression, target: ShaderType): Expr {
  const typed = retargetIntLitCtx(part, partNode, target);
  if (typeKey(typed.type) === typeKey(target)) return typed;
  const value = literalValue(part);
  return value !== undefined && Number.isInteger(value) && isIntegerWrittenValue(partNode)
    ? { op: 'lit', type: target, value }
    : typed;
}

function retypeOperand(part: Expr, partNode: Expression, target: ShaderType): Expr {
  return retypeStructure(part, stripParens(partNode), target) ?? retypeLeaf(part, partNode, target);
}

function retypeStructure(expr: Expr, inner: Expression, target: ShaderType): Expr | undefined {
  const holds = (...parts: Expr[]): boolean =>
    parts.every((p) => typeKey(p.type) === typeKey(target));
  if (expr.op === 'binop' && isBinaryExpression(inner) && OPERATORS.has(inner.operatorToken.kind)) {
    const a = retypeOperand(expr.a, inner.left, target);
    const b = retypeOperand(expr.b, inner.right, target);
    return holds(a, b) ? { ...expr, type: target, a, b } : undefined;
  }
  if (
    expr.op === 'unop' &&
    isPrefixUnaryExpression(inner) &&
    inner.operator === SyntaxKind.MinusToken &&
    typeKey(target) !== 'u32'
  ) {
    const a = retypeOperand(expr.a, inner.operand, target);
    return holds(a) ? { ...expr, type: target, a } : undefined;
  }
  const arms = selectArmNodes(expr, inner);
  if (expr.op === 'select' && arms !== undefined) {
    const ifTrue = retypeOperand(expr.ifTrue, arms.whenTrue, target);
    const ifFalse = retypeOperand(expr.ifFalse, arms.whenFalse, target);
    return holds(ifTrue, ifFalse) ? { ...expr, type: target, ifTrue, ifFalse } : undefined;
  }
  return undefined;
}

export function integerTypeOfArms(byUses: ShaderType, value: ShaderType): ShaderType {
  return isIntScalar(byUses) && isIntScalar(value) ? value : byUses;
}
