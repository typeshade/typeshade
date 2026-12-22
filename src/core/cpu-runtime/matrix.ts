import { columnInside, matrixSlot } from './column-element.js';
export function matDeterminant(m: number[]): number {
  const n = Math.round(Math.sqrt(m.length));
  if (n === 1) return m[0]!;
  if (n === 2) return m[0]! * m[3]! - m[2]! * m[1]!;
  let det = 0;
  for (let col = 0; col < n; col++) {
    const minor: number[] = [];
    for (let c = 0; c < n; c++) {
      if (c === col) continue;
      for (let r = 1; r < n; r++) minor.push(m[c * n + r]!);
    }
    det += (col % 2 === 0 ? 1 : -1) * m[col * n]! * matDeterminant(minor);
  }
  return det;
}

export function matVecShaped(m: number[], v: number[], cols: number, rows: number): number[] {
  const out = new Array<number>(rows).fill(0);
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) out[r]! += m[c * rows + r]! * v[c]!;
  return out;
}

export function vecMatShaped(v: number[], m: number[], cols: number, rows: number): number[] {
  const out = new Array<number>(cols).fill(0);
  for (let c = 0; c < cols; c++) {
    let s = 0;
    for (let r = 0; r < rows; r++) s += m[c * rows + r]! * v[r]!;
    out[c] = s;
  }
  return out;
}

export function matMulShaped(
  a: number[],
  b: number[],
  aCols: number,
  aRows: number,
  bCols: number,
): number[] {
  const out = new Array<number>(bCols * aRows).fill(0);
  for (let col = 0; col < bCols; col++)
    for (let row = 0; row < aRows; row++) {
      let s = 0;
      for (let k = 0; k < aCols; k++) s += a[k * aRows + row]! * b[col * aCols + k]!;
      out[col * aRows + row] = s;
    }
  return out;
}

export function matVec(m: number[], v: number[]): number[] {
  const n = v.length;
  return matVecShaped(m, v, n, n);
}

export function matMul(a: number[], b: number[]): number[] {
  const n = Math.round(Math.sqrt(a.length));
  return matMulShaped(a, b, n, n, n);
}

export function matColumn(m: number[], j: number, rows: number): number[] {
  const column = columnInside(m, j, rows);
  return m.slice(column * rows, column * rows + rows);
}

export function setMatColumn(m: number[], j: number, rows: number, v: readonly number[]): void {
  if (matrixSlot(m, j, rows, rows - 1) === undefined) return;
  for (let r = 0; r < rows; r++) m[j * rows + r] = v[r]!;
}

export function setMatElement(m: number[], j: number, rows: number, i: number, v: number): void {
  const at = matrixSlot(m, j, rows, i);
  if (at !== undefined) m[at] = v;
}

export function matTransposeShaped(m: number[], cols: number, rows: number): number[] {
  const out = new Array<number>(cols * rows).fill(0);
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) out[r * cols + c] = m[c * rows + r]!;
  return out;
}

export function matTranspose(m: number[]): number[] {
  const n = Math.round(Math.sqrt(m.length));
  return matTransposeShaped(m, n, n);
}
