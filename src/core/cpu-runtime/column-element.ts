import type { Expr, ShaderType } from '../ir/index.js';
import type { CpuValue } from './values.js';

export interface Place {
  readonly get: () => CpuValue;
  readonly set: (v: CpuValue) => void;
}

type MatrixExpr = Expr & { readonly type: Extract<ShaderType, { kind: 'mat' }> };

type ColumnElementTarget = Extract<Expr, { op: 'member' | 'index' }> & {
  readonly base: Extract<Expr, { op: 'index' }> & { readonly base: MatrixExpr };
};

export function isColumnElement(target: Expr): target is ColumnElementTarget {
  return (
    (target.op === 'member' || target.op === 'index') &&
    target.base.op === 'index' &&
    target.base.base.type.kind === 'mat'
  );
}

export function columnElement(column: Place, row: number): Place {
  return {
    get: () => (column.get() as number[])[row] as CpuValue,
    set: (v) => {
      const values = column.get() as number[];
      values[row] = v as number;
      column.set(values);
    },
  };
}
