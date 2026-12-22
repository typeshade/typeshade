import { vec2fT, vec3fT, vec4fT, type StructDecl } from '../../ir/index.js';

export const VEC_F32_T = { 2: vec2fT, 3: vec3fT, 4: vec4fT } as const;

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
