import type { FormTexts } from '../types.js';
import { takesDouble } from '../../../builtin-signatures.js';
import { merged, shaped } from './shapes.js';
import type { Kind } from './shapes.js';

const POINT_A = 'The first point.';
const POINT_B = 'The second point.';

const vector = (
  name: string,
  names: string[],
  texts: { params: string[]; returns: string; fixed?: number[] },
): FormTexts => {
  const first = names[0]!;
  const returns = `${texts.returns} Its type is that of \`${first}\`.`;
  const entry = (kind: Kind) =>
    shaped(
      {
        kind,
        domain: 'f32_f16',
        names,
        ...(texts.fixed === undefined ? {} : { fixed: texts.fixed }),
        ...(kind === 'generic' ? { vectorOnly: true } : {}),
        f64: takesDouble(name),
      },
      { params: texts.params, returns: { [kind]: returns } },
    );
  const arity = names.length;
  const same = (type: string): string => Array.from({ length: arity }, () => type).join(', ');
  return {
    [`fn ${name}<N: num, T: f32_f16>(${same('vec<N, T>')}) -> vec<N, T>`]: entry('vec'),
    [`${name}(${same('T')})`]: entry('generic'),
  };
};

const lengthLike = (
  name: string,
  names: string[],
  params: string[],
  vecReturns: string,
  scalarReturns: string,
  genericReturns: string,
): FormTexts => {
  const entry = (kind: Kind, returns: string) =>
    shaped(
      { kind, domain: 'f32_f16', names, f64: takesDouble(name) },
      { params, returns: { [kind]: returns } },
    );
  const same = (type: string): string => names.map(() => type).join(', ');
  return {
    [`fn ${name}<N: num, T: f32_f16>(${same('vec<N, T>')}) -> T`]: entry('vec', vecReturns),
    [`fn ${name}<T: f32_f16>(${same('T')}) -> T`]: entry('scalar', scalarReturns),
    [`${name}(${same('T')})`]: entry('generic', genericReturns),
  };
};

const COLUMNS = ['2', '3', '4'] as const;

const matrices = (): FormTexts => {
  const transposes = COLUMNS.flatMap((c) =>
    COLUMNS.map((r) => [
      `transpose(mat${c}x${r})`,
      {
        params: [`The \`mat${c}x${r}\` to transpose. It has ${c} columns of \`vec${r}\`.`],
        returns: `The transpose of \`m\`, a \`mat${r}x${c}\`. Its columns are the rows of \`m\`.`,
      },
    ]),
  );
  const wide = COLUMNS.map((n) => [
    `transpose(mat${n}x${n}<f64>)`,
    {
      params: [`The \`mat${n}x${n}<f64>\` to transpose. It has ${n} columns of ${n} components.`],
      returns: `The transpose of \`m\`, a \`mat${n}x${n}<f64>\`. Its columns are the rows of \`m\`.`,
    },
  ]);
  const determinants = COLUMNS.map((n) => [
    `determinant(mat${n}x${n})`,
    {
      params: [`The square matrix whose determinant to take, a \`mat${n}x${n}\`.`],
      returns: 'The determinant of `m`, an `f32`.',
    },
  ]);
  const wideDeterminants = COLUMNS.map((n) => [
    `determinant(mat${n}x${n}<f64>)`,
    {
      params: [`The square matrix whose determinant to take, a \`mat${n}x${n}<f64>\`.`],
      returns: 'The determinant of `m`, an `f64`.',
    },
  ]);
  return Object.fromEntries([...transposes, ...wide, ...determinants, ...wideDeterminants]);
};

export const GEOMETRY_FORM_TEXTS: FormTexts = merged(
  lengthLike(
    'length',
    ['v'],
    ['The vector whose length to take.'],
    'The length of `v`: the square root of the sum of the squares of its components. It has the component type of `v`: `f32` or `f64`.',
    'The length of `v`, which is its absolute value. Its type is the type of `v`.',
    'The length of `v`. It is an `f64` for an `f64` vector, and an `f32` otherwise.',
  ),
  lengthLike(
    'distance',
    ['a', 'b'],
    [POINT_A, POINT_B],
    'The distance between `a` and `b`: the length of `a - b`. It has the component type of `a`: `f32` or `f64`.',
    'The distance between `a` and `b`: the absolute value of `a - b`. It is an `f64` when an argument is one, and an `f32` otherwise.',
    'The distance between `a` and `b`. It is an `f64` for `f64` vectors, and an `f32` otherwise.',
  ),
  {
    'fn dot<N: num, T: fiu32_f16>(vec<N, T>, vec<N, T>) -> T': shaped(
      { kind: 'vec', domain: 'fiu32_f16', names: ['a', 'b'], f64: true },
      {
        params: ['The first vector.', 'The second vector.'],
        returns: {
          vec: 'The dot product of `a` and `b`: the sum of the products of their components. It has the component type of `a`: `f32`, `i32`, `u32` or `f64`.',
        },
      },
    ),
    'dot(T, T)': shaped(
      { kind: 'generic', domain: 'fiu32_f16', names: ['a', 'b'], f64: true, vectorOnly: true },
      {
        params: ['The first vector.', 'The second vector.'],
        returns: {
          generic:
            'The dot product of `a` and `b`. It is an `f64` for `f64` vectors, and an `f32`, `i32` or `u32` otherwise.',
        },
      },
    ),
  },
  vector('normalize', ['v'], {
    params: ['The vector to normalize. It is not the zero vector.'],
    returns: 'The unit vector in the direction of `v`.',
  }),
  {
    'fn cross<T: f32_f16>(vec3<T>, vec3<T>) -> vec3<T>': {
      typeParams: { V: 'The vector type of `a` and `b`: `vec3` or `vec3f64`. They have one type.' },
      params: [
        'The first vector. Its type is `vec3` or `vec3f64`.',
        'The second vector. It has the type of `a`.',
      ],
      returns:
        'The cross product of `a` and `b`: a vector that is perpendicular to both. Its type is that of `a`.',
    },
    'cross(vec3, vec3)': {
      params: ['The first `vec3`.', 'The second `vec3`.'],
      returns: 'The cross product of `a` and `b`: a `vec3` that is perpendicular to both.',
    },
  },
  vector('reflect', ['i', 'n'], {
    params: ['The incident vector.', 'The surface normal. It should be normalized.'],
    returns: 'The reflection of `i` about `n`: `i - 2 * dot(n, i) * n`.',
  }),
  matrices(),
);

export const REFRACTION_FORM_TEXTS: FormTexts = merged(
  {
    'fn refract<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, T) -> vec<N, T>': shaped(
      { kind: 'vec', domain: 'f32_f16', names: ['i', 'n', 'eta'], fixed: [2], f64: true },
      {
        params: [
          'The incident vector.',
          'The surface normal. It should be normalized.',
          'The ratio of the indices of refraction. A scalar.',
        ],
        returns: {
          vec: 'The refracted vector. At total internal reflection it is the zero vector. Its type is that of `i`.',
        },
      },
    ),
    'refract(T, T, number)': shaped(
      {
        kind: 'generic',
        domain: 'f32_f16',
        names: ['i', 'n', 'eta'],
        fixed: [2],
        vectorOnly: true,
        f64: true,
      },
      {
        params: [
          'The incident vector.',
          'The surface normal. It should be normalized.',
          'The ratio of the indices of refraction. A scalar.',
        ],
        returns: {
          generic:
            'The refracted vector. At total internal reflection it is the zero vector. Its type is that of `i`.',
        },
      },
    ),
  },
  vector('faceForward', ['n', 'i', 'nref'], {
    params: [
      'The vector to orient: the surface normal.',
      'The incident vector.',
      'The reference vector.',
    ],
    returns: '`n` when `dot(nref, i)` is negative, and `-n` otherwise.',
  }),
);
