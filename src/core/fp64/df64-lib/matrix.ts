import {
  fn,
  Let,
  vec2,
  member,
  construct,
  structT,
  f32T,
  type ReadonlyNode,
  type StructDecl,
  type FuncDecl,
  type ShaderType,
} from '../../ir/index.js';
import { df64_add, df64_mul } from './arithmetic.js';
import { VEC_F32_T } from './vector-types.js';

export const DF64_MAT_STRUCTS: ReadonlyMap<2 | 3 | 4, StructDecl> = new Map(
  ([2, 3, 4] as const).map((n) => [
    n,
    {
      name: `DF64Mat${n}`,
      fields: Array.from({ length: n }, (_, j) => ({
        name: `c${j}`,
        type: structT(`DF64Vec${n}`),
      })),
    },
  ]),
);

export function defMatHelpers(n: 2 | 3 | 4): FuncDecl[] {
  const mT = structT(`DF64Mat${n}`);
  const vT = structT(`DF64Vec${n}`);
  const vecFT: ShaderType = VEC_F32_T[n];
  const LANES = 'xyzw'.slice(0, n).split('');
  type P = ReadonlyNode<'vec2<f32>'>;
  const col = (m: ReadonlyNode, j: number) => member(m, `c${j}`, vT);
  const laneOf = (v: ReadonlyNode, c: string): P =>
    vec2(member(member(v, 'hi', vecFT), c, f32T), member(member(v, 'lo', vecFT), c, f32T)) as P;
  const gatherVec = (ls: readonly ReadonlyNode[]) =>
    construct(vT, [
      construct(
        vecFT,
        ls.map((l) => member(l, 'x', f32T)),
      ),
      construct(
        vecFT,
        ls.map((l) => member(l, 'y', f32T)),
      ),
    ]);

  const matVec = fn(`df64_m${n}_matvec`, { m: mT, v: vT }, (p) => {
    const cols = LANES.map((_, j) => Let(col(p.m, j)));
    const vl = LANES.map((c) => Let(laneOf(p.v, c)));
    const out = LANES.map((ci) => {
      let acc: P = df64_mul({ a: laneOf(cols[0]!, ci), b: vl[0]! });
      for (let j = 1; j < n; j++)
        acc = df64_add({ a: acc, b: df64_mul({ a: laneOf(cols[j]!, ci), b: vl[j]! }) });
      return Let(acc);
    });
    return gatherVec(out);
  });
  const matMul = fn(`df64_m${n}_matmul`, { a: mT, b: mT }, (p) =>
    construct(
      mT,
      LANES.map((_, k) => Let(matVec({ m: p.a, v: col(p.b, k) }))),
    ),
  );
  const transpose = fn(`df64_m${n}_transpose`, { m: mT }, (p) =>
    construct(
      mT,
      LANES.map((_, i) => gatherVec(LANES.map((_, j) => Let(laneOf(col(p.m, j), LANES[i]!))))),
    ),
  );
  return [matVec.decl, matMul.decl, transpose.decl];
}
