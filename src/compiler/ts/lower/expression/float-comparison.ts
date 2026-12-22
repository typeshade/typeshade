import ts from 'typescript';
import type { CmpOp, Expr } from '../../../../core/ir/nodes.js';
import { boolT } from '../../../../core/ir/types.js';
import { noteWrittenDivisionRead } from '../../abstract-const.js';
import {
  isIntegerQuotient,
  pendingKindlessRefusal,
  readKindlessExactly,
} from '../../lit-coerce.js';
import { refuseHeldComparison } from '../integer-quotient.js';
import { convertedValue } from '../../rounded-float-lit.js';
import { foldNumericLit } from '../../fold-numeric-lit.js';
import { skipParens } from './parentheses.js';

const VERDICT: Readonly<Record<CmpOp, (a: number, b: number) => boolean>> = {
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
};

function isWrittenNumber(e: ts.Expression): boolean {
  const n = skipParens(e);
  if (ts.isNumericLiteral(n)) return true;
  if (ts.isPrefixUnaryExpression(n)) return isWrittenNumber(n.operand);
  return ts.isBinaryExpression(n) && isWrittenNumber(n.left) && isWrittenNumber(n.right);
}

export function compareExactly(
  cmp: CmpOp,
  operands: readonly (readonly [Expr, ts.Expression])[],
  sourceFile: ts.SourceFile,
): Expr | undefined {
  const orders = cmp !== '==' && cmp !== '!=';
  let exact = orders && operands.every(([, n]) => isWrittenNumber(n));
  for (const [e, n] of operands) {
    exact ||= pendingKindlessRefusal(e) === 'quotient';
    readKindlessExactly(e);
    refuseHeldComparison(e);
    if (isIntegerQuotient(e)) noteWrittenDivisionRead(skipParens(n), sourceFile, 'read');
  }
  const [a, b] = operands.map(([e, n]) => {
    const lit = foldNumericLit(e);
    return lit.op === 'lit' && typeof lit.value === 'number'
      ? convertedValue(lit.value, e, n)
      : undefined;
  });
  return exact && a !== undefined && b !== undefined
    ? { op: 'lit', type: boolT, value: VERDICT[cmp](a, b) }
    : undefined;
}
