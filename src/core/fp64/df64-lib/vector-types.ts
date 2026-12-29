import { LANE_LETTERS } from '../../ir/lanes.js';
import {
  construct,
  f32T,
  member,
  structT,
  vec2,
  vec2bT,
  vec2fT,
  vec2uT,
  vec3bT,
  vec3fT,
  vec3uT,
  vec4bT,
  vec4fT,
  vec4uT,
  type Node,
  type ReadonlyNode,
  type ShaderType,
  type StructDecl,
} from '../../ir/index.js';
import type { Pair, Word } from './pair.js';

export type Width = 2 | 3 | 4;
export const WIDTHS = [2, 3, 4] as const;

export const VEC_F32_T = { 2: vec2fT, 3: vec3fT, 4: vec4fT } as const;
export const VEC_U32_T = { 2: vec2uT, 3: vec3uT, 4: vec4uT } as const;
export const VEC_BOOL_T = { 2: vec2bT, 3: vec3bT, 4: vec4bT } as const;

export const pairVecT = (n: Width): ShaderType => structT(`DF64Vec${n}`);

export const DF64_VEC_STRUCTS: ReadonlyMap<Width, StructDecl> = new Map(
  WIDTHS.map((n) => [
    n,
    {
      name: `DF64Vec${n}`,
      fields: [
        { name: 'hi', type: VEC_F32_T[n] },
        { name: 'lo', type: VEC_F32_T[n] },
      ],
    },
  ]),
);

export const lanesOf = (n: Width): readonly string[] => [...LANE_LETTERS.slice(0, n)];
export const laneWord = (plane: ReadonlyNode, lane: string): Word =>
  member(plane, lane, f32T) as Word;

export const planeOf = (n: Width, v: ReadonlyNode, plane: 'hi' | 'lo'): Pair =>
  member(v, plane, VEC_F32_T[n]) as unknown as Pair;
export const lanePair = (n: Width, v: ReadonlyNode, lane: string): Pair =>
  vec2(laneWord(planeOf(n, v, 'hi'), lane), laneWord(planeOf(n, v, 'lo'), lane));

export const fromPlanes = (n: Width, hi: ReadonlyNode, lo: ReadonlyNode): Node =>
  construct(pairVecT(n), [hi, lo]);
export const fromPairs = (n: Width, pairs: readonly ReadonlyNode[]): Node =>
  fromPlanes(
    n,
    construct(
      VEC_F32_T[n],
      pairs.map((p) => laneWord(p, 'x')),
    ),
    construct(
      VEC_F32_T[n],
      pairs.map((p) => laneWord(p, 'y')),
    ),
  );
