import type { Expr, ShaderType } from '../ir/index.js';
import type { CpuValue } from './values.js';
import { isList } from './element-write.js';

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

export function matrixSlot(
  m: readonly number[],
  column: number,
  rows: number,
  row: number,
): number | undefined {
  const at = column * rows + row;
  const inside =
    Number.isInteger(column) && Number.isInteger(row) && column >= 0 && row >= 0 && row < rows;
  return inside && isList(m) && at < m.length ? at : undefined;
}

const inside = (i: number, count: number): number =>
  Number.isInteger(i) && i >= 0 && i < count ? i : count - 1;

export function columnInside(m: readonly number[], column: number, rows: number): number {
  return inside(column, m.length / rows);
}

export function matrixElement(m: number[], column: number, rows: number, row: number): Place {
  const at = matrixSlot(m, column, rows, row);
  return {
    get: () => m[at ?? columnInside(m, column, rows) * rows + inside(row, rows)]!,
    set: (v) => {
      if (at !== undefined) m[at] = v as number;
    },
  };
}
