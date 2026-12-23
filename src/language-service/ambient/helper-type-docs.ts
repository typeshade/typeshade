import { renderTsDoc, type TsDocParts } from './tsdoc.js';

const vectorFor = (n: 2 | 3 | 4): TsDocParts => ({
  summary: `The \`vec${n}\` type whose component type is \`T\`: \`vec${n}u\` for \`u32\`, \`vec${n}i\` for \`i32\`, \`vec${n}f64\` for \`f64\`, \`vec${n}b\` for \`bool\`, and \`vec${n}\` otherwise.`,
  typeParams: [{ name: 'T', text: 'The component type.' }],
});

export const HELPER_TYPE_DOCS: Readonly<Record<string, TsDocParts>> = {
  ScalarOf: {
    summary:
      'The scalar that a builtin returns for scalar arguments: the type of the first of `A`, `B` and `C` that is `f32`, `i32`, `u32` or `f64`, `bool` for a boolean, and `number` when none is, as when every argument is a literal (Rule 12.7).',
    typeParams: [
      { name: 'A', text: 'The type of the first argument.' },
      { name: 'B', text: 'The type of the second argument, if the builtin has one.' },
      { name: 'C', text: 'The type of the third argument, if the builtin has one.' },
    ],
  },
  VecSwizzles: {
    summary:
      'The picks of two, three and four components of one letter family, such as `xy` or `rgb`. A vector extends it once for `xyzw` and once for `rgba`.',
    typeParams: [
      { name: 'L', text: 'The letters of the family that the vector has.' },
      { name: 'V2', text: 'The type of a pick of two components.' },
      { name: 'V3', text: 'The type of a pick of three components.' },
      { name: 'V4', text: 'The type of a pick of four components.' },
    ],
  },
  VecFor2: vectorFor(2),
  VecFor3: vectorFor(3),
  VecFor4: vectorFor(4),
  Numeric: {
    summary:
      'The types that a componentwise builtin takes: a scalar, written `number`, and the vectors `vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` and `vec4u`.',
  },
  Vec64Any: {
    summary:
      'The `f64` vectors as one union: `vec2f64`, `vec3f64` and `vec4f64`. A reduction over lanes widens to it. It stays apart from `Numeric`, which holds the types of every componentwise builtin.',
  },
};

export const helperTypeDoc = (name: string): string | undefined =>
  Object.hasOwn(HELPER_TYPE_DOCS, name) ? renderTsDoc(HELPER_TYPE_DOCS[name]!) : undefined;
