// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Expr } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { scalarBin } from '../scalar-arith.js';
import type { Components } from './const-value.js';

type Round = (x: number) => number;
type Shape = { cols: number; rows: number };

const isF32Matrix = (t: ShaderType): t is Extract<ShaderType, { kind: 'mat' }> =>
  t.kind === 'mat' && t.elem === 'f32';

const shapeOf = (t: ShaderType): Shape | undefined =>
  t.kind === 'mat'
    ? { cols: t.cols, rows: t.rows }
    : t.kind === 'vec'
      ? { cols: 1, rows: t.n }
      : undefined;

function product(a: Components, b: Components, left: ShaderType, right: ShaderType, R: Round) {
  const l = shapeOf(left);
  const r = shapeOf(right);
  if (!l || !r) return undefined;
  const rowVector = left.kind === 'vec';
  const inner = rowVector ? l.rows : l.cols;
  const outRows = rowVector ? 1 : l.rows;
  if (inner !== r.rows || a.length !== l.cols * l.rows || b.length !== r.cols * r.rows)
    return undefined;
  const out: number[] = [];
  for (let j = 0; j < r.cols; j++)
    for (let i = 0; i < outRows; i++) {
      let sum = 0;
      for (let k = 0; k < inner; k++) {
        const x = rowVector ? a[k]! : a[k * outRows + i]!;
        sum = R(sum + R(R(x) * R(b[j * r.rows + k]!)));
      }
      out.push(sum !== sum ? Infinity : sum);
    }
  return out;
}

export function matrixBinop(
  e: Extract<Expr, { op: 'binop' }>,
  a: Components,
  b: Components,
  R: Round,
): Components | undefined {
  const [at, bt] = [e.a.type, e.b.type];
  const lane = (x: number, y: number): number => {
    const v = scalarBin(e.bop, R(x), R(y), 'f32');
    return v !== v ? Infinity : R(v);
  };
  if (e.bop === '*' && at.kind !== 'scalar' && bt.kind !== 'scalar')
    return product(a, b, at, bt, R);
  if (at.kind === 'scalar') return b.map((y) => lane(a[0]!, y));
  if (bt.kind === 'scalar') return a.map((x) => lane(x, b[0]!));
  return a.length === b.length ? a.map((x, i) => lane(x, b[i]!)) : undefined;
}

export const involvesMatrix = (e: Extract<Expr, { op: 'binop' }>): boolean =>
  isF32Matrix(e.a.type) || isF32Matrix(e.b.type);

export function transposed(a: Components, t: ShaderType): Components | undefined {
  if (!isF32Matrix(t) || a.length !== t.cols * t.rows) return undefined;
  const out: number[] = [];
  for (let i = 0; i < t.rows; i++) for (let j = 0; j < t.cols; j++) out.push(a[j * t.rows + i]!);
  return out;
}
