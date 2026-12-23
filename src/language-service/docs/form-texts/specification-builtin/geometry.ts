import { ENGLISH } from '../../text/en/index.js';
import type { Kind } from '../../text/form-types/facts.js';
import type { FormTexts } from '../types.js';
import { takesDouble } from '../../../builtin-signatures.js';
import { merged, shaped } from './shapes.js';

const t = ENGLISH.forms.specificationBuiltin.geometry;
const { sameTypeResult } = ENGLISH.forms.specificationBuiltin.shaping;

const vector = (
  name: string,
  names: string[],
  texts: { params: readonly string[]; returns: string; fixed?: number[] },
): FormTexts => {
  const first = names[0]!;
  const returns = sameTypeResult(texts.returns, first);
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
  { params, vectorResult, scalarResult, genericResult }: typeof t.length,
): FormTexts => {
  const entry = (kind: Kind, returns: string) =>
    shaped(
      { kind, domain: 'f32_f16', names, f64: takesDouble(name) },
      { params, returns: { [kind]: returns } },
    );
  const same = (type: string): string => names.map(() => type).join(', ');
  return {
    [`fn ${name}<N: num, T: f32_f16>(${same('vec<N, T>')}) -> T`]: entry('vec', vectorResult),
    [`fn ${name}<T: f32_f16>(${same('T')}) -> T`]: entry('scalar', scalarResult),
    [`${name}(${same('T')})`]: entry('generic', genericResult),
  };
};

const COLUMNS = ['2', '3', '4'] as const;

const matrices = (): FormTexts => {
  const transposes = COLUMNS.flatMap((c) =>
    COLUMNS.map((r) => [
      `transpose(mat${c}x${r})`,
      { params: [t.transposeParam(c, r)], returns: t.transposeResult(c, r) },
    ]),
  );
  const wide = COLUMNS.map((n) => [
    `transpose(mat${n}x${n}<f64>)`,
    { params: [t.wideTransposeParam(n)], returns: t.wideTransposeResult(n) },
  ]);
  const determinants = COLUMNS.map((n) => [
    `determinant(mat${n}x${n})`,
    { params: [t.determinantParam(`mat${n}x${n}`)], returns: t.determinantResult('f32') },
  ]);
  const wideDeterminants = COLUMNS.map((n) => [
    `determinant(mat${n}x${n}<f64>)`,
    { params: [t.determinantParam(`mat${n}x${n}<f64>`)], returns: t.determinantResult('f64') },
  ]);
  return Object.fromEntries([...transposes, ...wide, ...determinants, ...wideDeterminants]);
};

export const GEOMETRY_FORM_TEXTS: FormTexts = merged(
  lengthLike('length', ['v'], t.length),
  lengthLike('distance', ['a', 'b'], t.distance),
  {
    'fn dot<N: num, T: fiu32_f16>(vec<N, T>, vec<N, T>) -> T': shaped(
      { kind: 'vec', domain: 'fiu32_f16', names: ['a', 'b'], f64: true },
      { params: t.dot.params, returns: { vec: t.dot.vectorResult } },
    ),
    'dot(T, T)': shaped(
      {
        kind: 'generic',
        domain: 'fiu32_f16',
        names: ['a', 'b'],
        f64: true,
        vectorOnly: true,
      },
      { params: t.dot.params, returns: { generic: t.dot.genericResult } },
    ),
  },
  vector('normalize', ['v'], t.normalize),
  {
    'fn cross<T: f32_f16>(vec3<T>, vec3<T>) -> vec3<T>': {
      typeParams: { V: t.cross.type },
      params: t.cross.params,
      returns: t.cross.returns,
    },
    'cross(vec3, vec3)': {
      params: t.cross.vec3Params,
      returns: t.cross.vec3Result,
    },
  },
  vector('reflect', ['i', 'n'], t.reflect),
  matrices(),
);

export const REFRACTION_FORM_TEXTS: FormTexts = merged(
  {
    'fn refract<N: num, T: f32_f16>(vec<N, T>, vec<N, T>, T) -> vec<N, T>': shaped(
      {
        kind: 'vec',
        domain: 'f32_f16',
        names: ['i', 'n', 'eta'],
        fixed: [2],
        f64: true,
      },
      { params: t.refract.params, returns: { vec: t.refract.returns } },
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
      { params: t.refract.params, returns: { generic: t.refract.returns } },
    ),
  },
  vector('faceForward', ['n', 'i', 'nref'], t.faceForward),
);
