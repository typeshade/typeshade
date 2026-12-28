import {
  construct,
  dot,
  f64T,
  fn,
  Let,
  Node,
  u32,
  u32T,
  type FuncDecl,
  type ReadonlyNode,
  type ShaderType,
} from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { columnOf, laneOf, mat64Of, vec64Of, type F64, type Vec64 } from './f64-terms.js';
import { shapeName, type Shape } from './matrix.js';
import { lanesOf, VEC_F32_T, type Width } from './vector-types.js';

const columnsOf = (m: ReadonlyNode, { cols, rows }: Shape): Vec64[] =>
  Array.from({ length: cols }, (_, j) => columnOf(m, j, rows));

const rowsOf = (m: ReadonlyNode, shape: Shape): Vec64[] => {
  const columns = columnsOf(m, shape);
  return lanesOf(shape.rows).map(
    (c) =>
      construct(
        vec64Of(shape.cols),
        columns.map((column) => laneOf(column, c)),
      ) as unknown as Vec64,
  );
};

const helperName = (shape: Shape, name: string): string => `df64_m${shapeName(shape)}_${name}`;

const columnwise = (name: string, op: (a: Vec64, b: Vec64) => ReadonlyNode) => (shape: Shape) =>
  fn(helperName(shape, name), { a: mat64Of(shape), b: mat64Of(shape) }, ({ a, b }) => {
    const others = columnsOf(b, shape);
    return construct(
      mat64Of(shape),
      columnsOf(a, shape).map((column, j) => op(column, others[j]!)),
    );
  }).decl;

const plainMat = ({ cols, rows }: Shape): ShaderType => ({ kind: 'mat', cols, rows, elem: 'f32' });

const plainColumn = (m: ReadonlyNode, j: number, rows: Width): ReadonlyNode =>
  new Node({ op: 'index', type: VEC_F32_T[rows], base: m.expr, idx: u32(j).expr });

const minor = (a: Vec64, b: Vec64, c: string, d: string): F64 =>
  Let(
    laneOf(a, c)
      .mul(laneOf(b, d))
      .sub(laneOf(a, d).mul(laneOf(b, c))),
  );

const DETERMINANT: Readonly<Record<Width, (columns: readonly Vec64[]) => F64>> = {
  2: ([a, b]) => minor(a!, b!, 'x', 'y'),
  3: ([a, b, c]) => dot(a!, callFn('cross', vec64Of(3), b!, c!) as unknown as Vec64),
  4: ([a, b, c, d]) => {
    const terms = ['xyzw', 'xzwy', 'xwyz', 'yzxw', 'ywzx', 'zwxy'].map(([p, q, r, s]) =>
      minor(a!, b!, p!, q!).mul(minor(c!, d!, r!, s!)),
    );
    return terms.reduce((sum, term) => sum.add(term));
  },
};

const MATRIX: Readonly<Record<string, (shape: Shape) => FuncDecl>> = {
  widen: (shape) =>
    fn(helperName(shape, 'widen'), { m: plainMat(shape) }, ({ m }) =>
      construct(
        mat64Of(shape),
        lanesOf(shape.cols).map((_, j) =>
          construct(vec64Of(shape.rows), [plainColumn(m, j, shape.rows)]),
        ),
      ),
    ).decl,
  narrow: (shape) =>
    fn(helperName(shape, 'narrow'), { m: mat64Of(shape) }, ({ m }) =>
      construct(
        plainMat(shape),
        columnsOf(m, shape).map((column) => construct(VEC_F32_T[shape.rows], [column])),
      ),
    ).decl,
  add: columnwise('add', (a, b) => a.add(b)),
  sub: columnwise('sub', (a, b) => a.sub(b)),
  settle: (shape) =>
    fn(helperName(shape, 'settle'), { m: mat64Of(shape) }, ({ m }) => {
      const column = vec64Of(shape.rows);
      const settled = `df64_v${shape.rows}_settle`;
      return construct(
        mat64Of(shape),
        columnsOf(m, shape).map((c) => callFn(settled, column, c)),
      );
    }).decl,
  scale: (shape) =>
    fn(helperName(shape, 'scale'), { m: mat64Of(shape), s: f64T }, ({ m, s }) =>
      construct(
        mat64Of(shape),
        columnsOf(m, shape).map((column) => column.mul(s as F64)),
      ),
    ).decl,
  matvec: (shape) =>
    fn(helperName(shape, 'matvec'), { m: mat64Of(shape), v: vec64Of(shape.cols) }, ({ m, v }) =>
      construct(
        vec64Of(shape.rows),
        rowsOf(m, shape).map((row) => dot(row, v as Vec64)),
      ),
    ).decl,
  vecmat: (shape) =>
    fn(helperName(shape, 'vecmat'), { v: vec64Of(shape.rows), m: mat64Of(shape) }, ({ v, m }) =>
      construct(
        vec64Of(shape.cols),
        columnsOf(m, shape).map((column) => dot(v as Vec64, column)),
      ),
    ).decl,
  transpose: (shape) =>
    fn(helperName(shape, 'transpose'), { m: mat64Of(shape) }, ({ m }) =>
      construct(mat64Of({ cols: shape.rows, rows: shape.cols }), rowsOf(m, shape)),
    ).decl,
  determinant: (shape) =>
    fn(helperName(shape, 'determinant'), { m: mat64Of(shape) }, ({ m }) =>
      DETERMINANT[shape.cols](columnsOf(m, shape)),
    ).decl,
  column: (shape) =>
    fn(helperName(shape, 'column'), { m: mat64Of(shape), at: u32T }, ({ m, at }) =>
      columnsOf(m, shape).reduceRight(
        (rest: ReadonlyNode, column, j) =>
          new Node({
            op: 'select',
            type: vec64Of(shape.rows),
            cond: (at as ReadonlyNode<'u32'>).eq(j).expr,
            ifTrue: column.expr,
            ifFalse: rest.expr,
          }),
      ),
    ).decl,
};

export function derivedMatrix(shape: Shape, name: string): FuncDecl | undefined {
  const times = /^matmul(\d)$/.exec(name);
  if (times === null) return MATRIX[name]?.(shape);
  const cols = Number(times[1]) as Width;
  const right: Shape = { cols, rows: shape.cols };
  return fn(helperName(shape, name), { a: mat64Of(shape), b: mat64Of(right) }, ({ a, b }) =>
    construct(
      mat64Of({ cols, rows: shape.rows }),
      columnsOf(b, right).map(
        (column) =>
          new Node({
            op: 'binop',
            type: vec64Of(shape.rows),
            bop: '*',
            a: a.expr,
            b: column.expr,
          }),
      ),
    ),
  ).decl;
}
