import type { Expr, LogOp } from '../../../core/ir/nodes.js';
import { boolT } from '../../../core/ir/types.js';

const FALSE: Expr = { op: 'lit', type: boolT, value: false };

export const runsTheRight = (lop: LogOp, left: Expr): Expr =>
  lop === '&&' ? left : { op: 'compare', type: boolT, cop: '==', a: left, b: { ...FALSE } };
