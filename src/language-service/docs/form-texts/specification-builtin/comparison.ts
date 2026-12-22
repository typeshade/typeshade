import type { FormTexts } from '../types.js';
import { merged, shaped, triple } from './shapes.js';

const SIZES = ['2', '3', '4'] as const;
const COMPONENTS = [
  { suffix: '', scalar: '`f32`' },
  { suffix: 'i', scalar: '`i32`' },
  { suffix: 'u', scalar: '`u32`' },
] as const;

function extremum(name: 'min' | 'max', pick: string): FormTexts {
  const { [`${name}(T, T)`]: _generic, ...general } = triple(name, 'fiu32_f16', ['a', 'b'], {
    params: ['The first value to compare.', 'The second value to compare.'],
    returns: `${pick} of \`a\` and \`b\`.`,
  });
  const broadcast = Object.fromEntries(
    COMPONENTS.flatMap(({ suffix, scalar }) =>
      SIZES.map((size) => {
        const vec = `vec${size}${suffix}`;
        return [
          `${name}(${vec}, number)`,
          {
            params: [
              `The \`${vec}\` to compare.`,
              `The ${scalar} that every component of \`a\` is compared with.`,
            ],
            returns: `A \`${vec}\`. Each component is ${pick.toLowerCase()} of that component of \`a\` and \`b\`.`,
          },
        ];
      }),
    ),
  );
  const wide = Object.fromEntries(
    SIZES.flatMap((size) => {
      const vec = `vec${size}f64`;
      return [
        [
          `${name}(${vec}, ${vec})`,
          {
            params: [`The first \`${vec}\` to compare.`, `The second \`${vec}\` to compare.`],
            returns: `A \`${vec}\`. Each component is ${pick.toLowerCase()} of the same components of \`a\` and \`b\`.`,
          },
        ],
        [
          `${name}(${vec}, number)`,
          {
            params: [
              `The \`${vec}\` to compare.`,
              'The scalar that every component of `a` is compared with.',
            ],
            returns: `A \`${vec}\`. Each component is ${pick.toLowerCase()} of that component of \`a\` and \`b\`.`,
          },
        ],
      ];
    }),
  );
  return merged(general, broadcast, wide);
}

const ARRAY_PARAM = 'The array whose elements to compare.';

const ELEMENT = { T: 'The element type of `xs`.' };

export const COMPARISON_FORM_TEXTS: FormTexts = merged(
  extremum('min', 'The lesser'),
  extremum('max', 'The greater'),
  {
    'min(array<T>)': {
      typeParams: ELEMENT,
      params: [ARRAY_PARAM],
      returns: 'The least element of `xs`, of its element type.',
      summary: 'Returns the least element of the array `xs`.',
    },
    'max(array<T>)': {
      typeParams: ELEMENT,
      params: [ARRAY_PARAM],
      returns: 'The greatest element of `xs`, of its element type.',
      summary: 'Returns the greatest element of the array `xs`.',
    },
  },
  triple('step', 'f32_f16', ['edge', 'x'], {
    params: ['The edge value that `x` is compared with.', 'The value to compare with `edge`.'],
    returns: '1 where `edge` is less than or equal to `x`, and 0 elsewhere.',
  }),
  triple(
    'clamp',
    'fiu32_f16',
    ['x', 'low', 'high'],
    {
      params: [
        'The value to clamp.',
        'The lower bound. It is not greater than `high`.',
        'The upper bound. It is not less than `low`.',
      ],
      returns: '`x` limited to the range from `low` to `high`: `min(max(x, low), high)`.',
    },
    { tFirst: true },
  ),
  triple('smoothstep', 'f32_f16', ['edge0', 'edge1', 'x'], {
    params: [
      'The lower edge. At or below it the result is 0.',
      'The upper edge. At or above it the result is 1. It is greater than `edge0`: WGSL defines crossed edges, but GLSL ES 3.00 leaves them undefined.',
      'The value to interpolate.',
    ],
    returns:
      '0 where `x` is at most `edge0`, 1 where it is at least `edge1`, and a smooth Hermite blend between.',
  }),
  triple('fma', 'f32_f16', ['a', 'b', 'c'], {
    params: ['The first factor.', 'The second factor.', 'The addend.'],
    returns: '`a * b + c`.',
  }),
  triple(
    'atan2',
    'f32_f16',
    ['y', 'x'],
    {
      params: [
        'The numerator of the ratio `y/x`: the y coordinate of the point.',
        'The denominator of the ratio `y/x`: the x coordinate of the point.',
      ],
      returns:
        'The angle in radians, in [-π, π], whose tangent is `y/x`. The signs of `y` and `x` pick the quadrant.',
    },
    { tFirst: true },
  ),
  {
    'atan(T, T)': shaped(
      { kind: 'generic', domain: 'f32_f16', names: ['y', 'x'] },
      {
        params: [
          'The numerator of the ratio `y/x`: the y coordinate of the point.',
          'The denominator of the ratio `y/x`: the x coordinate of the point.',
        ],
        returns:
          'The angle in radians, in [-π, π], whose tangent is `y/x`. The signs of `y` and `x` pick the quadrant.',
        summary:
          'Returns the arctangent of `y/x` (in radians), using the signs of both arguments to determine the quadrant, taking arguments in the order `(y, x)`. Compiles to `atan2(y, x)` on WGSL and `atan(y, x)` on GLSL.',
      },
    ),
  },
);
