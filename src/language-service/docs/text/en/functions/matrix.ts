import type { DocTexts } from '../../types.js';

export const MATRIX_TEXTS: DocTexts = {
  mat2x2:
    'Builds a `mat2x2`, 2 columns of 2 components in column-major order, from 2 `vec2` columns (`column0` and `column1`), from 4 components column by column (`c0r0` to `c1r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat2: 'Builds a `mat2x2`, 2 columns of 2 components in column-major order, from 2 `vec2` columns (`column0` and `column1`), from 4 components column by column (`c0r0` to `c1r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat2x3:
    'Builds a `mat2x3`, 2 columns of 3 components in column-major order, from 2 `vec3` columns (`column0` and `column1`), from 6 components column by column (`c0r0` to `c1r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat3x2`.',
  mat2x4:
    'Builds a `mat2x4`, 2 columns of 4 components in column-major order, from 2 `vec4` columns (`column0` and `column1`), from 8 components column by column (`c0r0` to `c1r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat4x2`.',
  mat3x2:
    'Builds a `mat3x2`, 3 columns of 2 components in column-major order, from 3 `vec2` columns (`column0` to `column2`), from 6 components column by column (`c0r0` to `c2r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat2x3`.',
  mat3x3:
    'Builds a `mat3x3`, 3 columns of 3 components in column-major order, from 3 `vec3` columns (`column0` to `column2`), from 9 components column by column (`c0r0` to `c2r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat3: 'Builds a `mat3x3`, 3 columns of 3 components in column-major order, from 3 `vec3` columns (`column0` to `column2`), from 9 components column by column (`c0r0` to `c2r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat3x4:
    'Builds a `mat3x4`, 3 columns of 4 components in column-major order, from 3 `vec4` columns (`column0` to `column2`), from 12 components column by column (`c0r0` to `c2r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat4x3`.',
  mat4x2:
    'Builds a `mat4x2`, 4 columns of 2 components in column-major order, from 4 `vec2` columns (`column0` to `column3`), from 8 components column by column (`c0r0` to `c3r1`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat2x4`.',
  mat4x3:
    'Builds a `mat4x3`, 4 columns of 3 components in column-major order, from 4 `vec3` columns (`column0` to `column3`), from 12 components column by column (`c0r0` to `c3r2`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is not square, so it has no `determinant` and `transpose` gives a `mat3x4`.',
  mat4x4:
    'Builds a `mat4x4`, 4 columns of 4 components in column-major order, from 4 `vec4` columns (`column0` to `column3`), from 16 components column by column (`c0r0` to `c3r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat4: 'Builds a `mat4x4`, 4 columns of 4 components in column-major order, from 4 `vec4` columns (`column0` to `column3`), from 16 components column by column (`c0r0` to `c3r3`), from a larger matrix `value` by truncation, or with no arguments for the zero matrix (§40). It is square, so `determinant` applies and `transpose` maps it to itself.',
  mat2x2f:
    "Builds a `mat2x2f`, the same type as `mat2x2` under WGSL's predeclared alias, in the same four ways: from 2 `vec2` columns, from 4 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat2x3f:
    "Builds a `mat2x3f`, the same type as `mat2x3` under WGSL's predeclared alias, in the same four ways: from 2 `vec3` columns, from 6 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat2x4f:
    "Builds a `mat2x4f`, the same type as `mat2x4` under WGSL's predeclared alias, in the same four ways: from 2 `vec4` columns, from 8 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat3x2f:
    "Builds a `mat3x2f`, the same type as `mat3x2` under WGSL's predeclared alias, in the same four ways: from 3 `vec2` columns, from 6 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat3x3f:
    "Builds a `mat3x3f`, the same type as `mat3x3` under WGSL's predeclared alias, in the same four ways: from 3 `vec3` columns, from 9 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat3x4f:
    "Builds a `mat3x4f`, the same type as `mat3x4` under WGSL's predeclared alias, in the same four ways: from 3 `vec4` columns, from 12 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat4x2f:
    "Builds a `mat4x2f`, the same type as `mat4x2` under WGSL's predeclared alias, in the same four ways: from 4 `vec2` columns, from 8 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat4x3f:
    "Builds a `mat4x3f`, the same type as `mat4x3` under WGSL's predeclared alias, in the same four ways: from 4 `vec3` columns, from 12 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
  mat4x4f:
    "Builds a `mat4x4f`, the same type as `mat4x4` under WGSL's predeclared alias, in the same four ways: from 4 `vec4` columns, from 16 components column by column, from a larger matrix by truncation, or with no arguments for the zero matrix (§40).",
};
