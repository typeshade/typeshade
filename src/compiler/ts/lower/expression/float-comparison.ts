import type ts from 'typescript';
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
import { skipParens } from './parentheses.js';

const VERDICT: Readonly<Record<CmpOp, (a: number, b: number) => boolean>> = {
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
};

export function compareExactly(
  cmp: CmpOp,
  operands: readonly (readonly [Expr, ts.Expression])[],
  sourceFile: ts.SourceFile,
): Expr | undefined {
  let exact = false;
  for (const [e, n] of operands) {
    exact ||= pendingKindlessRefusal(e) === 'quotient';
    readKindlessExactly(e);
    refuseHeldComparison(e);
    if (isIntegerQuotient(e)) noteWrittenDivisionRead(skipParens(n), sourceFile, 'read');
  }
  const [a, b] = operands.map(([e, n]) =>
    e.op === 'lit' && typeof e.value === 'number' ? convertedValue(e.value, e, n) : undefined,
  );
  return exact && a !== undefined && b !== undefined
    ? { op: 'lit', type: boolT, value: VERDICT[cmp](a, b) }
    : undefined;
}
