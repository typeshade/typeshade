import type { TsDocNamed } from './tsdoc.js';

const MATRIX_COMPONENT: readonly TsDocNamed[] = [
  { name: 'T', text: 'The component type: `f32` (the default) or `f64`.' },
];

const SAMPLED_TEXTURE: readonly TsDocNamed[] = [
  { name: 'E', text: 'The texel component type: `f32` (the default), `i32` or `u32`.' },
];

const STORAGE_TEXTURE: readonly TsDocNamed[] = [
  { name: 'F', text: 'The texel format, a string such as `"rgba8unorm"`.' },
  {
    name: 'A',
    text: 'The access mode: `"write"` (the default), `"read"` or `"read_write"`. A format takes the modes the device gives it.',
  },
];

export const TYPE_PARAMETER_DOCS: Readonly<Record<string, readonly TsDocNamed[]>> = {
  array: [
    { name: 'T', text: 'The type of each element.' },
    { name: 'N', text: 'The number of elements. A storage array can omit it.' },
  ],
  override: [{ name: 'T', text: 'The type of the constant that the pipeline sets.' }],
  mat2x2: MATRIX_COMPONENT,
  mat2: MATRIX_COMPONENT,
  mat3x3: MATRIX_COMPONENT,
  mat3: MATRIX_COMPONENT,
  mat4x4: MATRIX_COMPONENT,
  mat4: MATRIX_COMPONENT,
  atomic: [{ name: 'T', text: 'The integer type: `u32` (the default), `i32` or `vec2u`.' }],
  extern: [{ name: 'T', text: "The type of the value that the host's shader text declares." }],
  workgroup: [{ name: 'T', text: 'The type of the variable that the workgroup shares.' }],
  texture_2d: SAMPLED_TEXTURE,
  texture_2d_array: SAMPLED_TEXTURE,
  texture_cube: SAMPLED_TEXTURE,
  texture_3d: SAMPLED_TEXTURE,
  texture_1d: SAMPLED_TEXTURE,
  texture_cube_array: SAMPLED_TEXTURE,
  texture_multisampled_2d: SAMPLED_TEXTURE,
  texture_storage_2d: STORAGE_TEXTURE,
  texture_storage_2d_array: STORAGE_TEXTURE,
  texture_storage_3d: STORAGE_TEXTURE,
};
