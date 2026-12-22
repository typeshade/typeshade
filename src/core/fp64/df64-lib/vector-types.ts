import {
  vec2fT,
  vec3fT,
  vec4fT,
  vec2bT,
  vec3bT,
  vec4bT,
  vec2uT,
  vec3uT,
  vec4uT,
  type StructDecl,
} from '../../ir/index.js';

export const VEC_F32_T = { 2: vec2fT, 3: vec3fT, 4: vec4fT } as const;
export const VEC_U32_T = { 2: vec2uT, 3: vec3uT, 4: vec4uT } as const;
export const VEC_BOOL_T = { 2: vec2bT, 3: vec3bT, 4: vec4bT } as const;

export const DF64_VEC_STRUCTS: ReadonlyMap<2 | 3 | 4, StructDecl> = new Map(
  ([2, 3, 4] as const).map((n) => [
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
