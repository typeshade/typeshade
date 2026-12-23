export type VecCtorElem = 'f32' | 'i32' | 'u32' | 'f64' | 'bool';

export const VEC_CTOR: Readonly<Record<string, { n: 2 | 3 | 4; elem: VecCtorElem }>> = {
  vec2: { n: 2, elem: 'f32' },
  vec2f: { n: 2, elem: 'f32' },
  vec2i: { n: 2, elem: 'i32' },
  vec2u: { n: 2, elem: 'u32' },
  vec2f64: { n: 2, elem: 'f64' },
  vec3: { n: 3, elem: 'f32' },
  vec3f: { n: 3, elem: 'f32' },
  vec3i: { n: 3, elem: 'i32' },
  vec3u: { n: 3, elem: 'u32' },
  vec3f64: { n: 3, elem: 'f64' },
  vec4: { n: 4, elem: 'f32' },
  vec4f: { n: 4, elem: 'f32' },
  vec4i: { n: 4, elem: 'i32' },
  vec4u: { n: 4, elem: 'u32' },
  vec4f64: { n: 4, elem: 'f64' },
  vec2b: { n: 2, elem: 'bool' },
  vec3b: { n: 3, elem: 'bool' },
  vec4b: { n: 4, elem: 'bool' },
};

export const MAT_CTOR: Readonly<Record<string, { cols: 2 | 3 | 4; rows: 2 | 3 | 4 }>> =
  Object.fromEntries(
    ([2, 3, 4] as const).flatMap((cols) =>
      ([2, 3, 4] as const).flatMap((rows) => [
        [`mat${cols}x${rows}`, { cols, rows }] as const,
        [`mat${cols}x${rows}f`, { cols, rows }] as const,
        ...(cols === rows ? [[`mat${cols}`, { cols, rows }] as const] : []),
      ]),
    ),
  );
