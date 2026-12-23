import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { CmpOp, Expr } from '../../../../core/ir/nodes.js';
import { boolT, i32T } from '../../../../core/ir/types.js';
import { noteWrittenDivisionRead } from '../../abstract-const.js';
import {
  isIntegerQuotient,
  pendingKindlessRefusal,
  readKindlessExactly,
} from '../../lit-coerce.js';
import { refuseHeldComparison } from '../integer-quotient.js';
import { convertedValue } from '../../rounded-float-lit.js';
import { foldNumericLit } from '../../fold-numeric-lit.js';
import type { LoweringScope } from '../../context.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { skipParens } from './parentheses.js';
import { isInLoopCondition, isWrittenNumber } from './written-number.js';

const VERDICT: Readonly<Record<CmpOp, (a: number, b: number) => boolean>> = {
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
};

const comparisonThatGives = (verdict: boolean): Expr => ({
  op: 'compare',
  type: boolT,
  cop: verdict ? '==' : '!=',
  a: { op: 'lit', type: i32T, value: 1 },
  b: { op: 'lit', type: i32T, value: 1 },
});

export function compareExactly(
  cmp: CmpOp,
  node: BinaryExpression,
  operands: readonly (readonly [Expr, Expression])[],
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const orders = cmp !== '==' && cmp !== '!=';
  const written = orders && operands.every(([, n]) => isWrittenNumber(n));
  let quotient = false;
  for (const [e, n] of operands) {
    quotient ||= pendingKindlessRefusal(e) === 'quotient';
    readKindlessExactly(e);
    refuseHeldComparison(e);
    if (isIntegerQuotient(e)) noteWrittenDivisionRead(skipParens(n), sourceFile, 'read');
  }
  const inLoop = isInLoopCondition(node);
  if (!quotient && (!written || inLoop)) return undefined;
  const [a, b] = operands.map(([e, n]) => {
    if (written) return foldConstNumber(e, scope);
    const lit = foldNumericLit(e);
    return lit.op === 'lit' && typeof lit.value === 'number'
      ? convertedValue(lit.value, e, n)
      : undefined;
  });
  if (a === undefined || b === undefined) return undefined;
  const verdict = VERDICT[cmp](a, b);
  return inLoop ? comparisonThatGives(verdict) : { op: 'lit', type: boolT, value: verdict };
}
