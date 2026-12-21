import { F64_VEC_TWINS, F64_VEC_TWIN_KIND } from '../../core/fp64/twins.js';
import { MATH_FN_ARITY, LANG_CONST } from '../../compiler/ts/math-alias.js';
import { MATH_ARG_SPECS } from '../../compiler/ts/lower/math-args.js';
import { isRemovedCall } from '../../compiler/ts/removed-names.js';
import { FUNCTION_DOCS, CONSTANT_DOCS } from '../docs.js';
import { parameterList } from '../docs/parameter-names/index.js';
import { renderJSDoc } from './type-docs.js';
import { GENERATED } from './generated-builtins.js';
import { MAT_ARITIES } from './matrix-types.js';
import { F32_VEC_TYPE_NAMES, VEC64_TYPE_NAMES, VEC_ARITIES, vecTypeName } from './vector-types.js';

const FREE_MATH_NAMES = Object.keys(MATH_FN_ARITY).filter(
  (name) => name !== 'f32' && !isRemovedCall(name),
);

function vec64Reduction(name: string, arity: 1 | 2): string {
  const params = parameterList(name, Array<string>(arity).fill('T'));
  return (
    `declare function ${name}<T extends Numeric | Vec64Any>(${params}): ` +
    `T extends Vec64Any ? f64 : number`
  );
}

function broadcastSignature(name: string): string {
  const spec = MATH_ARG_SPECS[name]!;
  const takesVec64 = F64_VEC_TWINS.includes(name);
  const elems = spec.elems.filter((elem) => elem !== 'bool' && (elem !== 'f64' || takesVec64));
  return elems
    .flatMap((elem) =>
      VEC_ARITIES.map((n) => {
        const v = vecTypeName(elem, n);
        const same =
          elem === 'f64' ? [`declare function ${name}(${parameterList(name, [v, v])}): ${v}`] : [];
        return [...same, `declare function ${name}(${parameterList(name, [v, 'number'])}): ${v}`];
      }),
    )
    .flat()
    .join('\n');
}

function mixSignature(): string {
  const vectorWithScalar = (v: string): string =>
    `declare function mix(${parameterList('mix', [v, v, 'number'])}): ${v}`;
  return [
    ...F32_VEC_TYPE_NAMES.map(vectorWithScalar),
    ...VEC64_TYPE_NAMES.map(vectorWithScalar),
    ...(GENERATED.has('mix') ? [] : [scalarMathOverload('mix', 3)]),
    `declare function mix<T extends Numeric>(${parameterList('mix', ['T', 'T', 'T'])}): T`,
  ].join('\n');
}

function scalarMathOverload(name: string, arity: number): string {
  const params = parameterList(name, Array<string>(arity).fill('number'));
  return `declare function ${name}(${params}): number`;
}

const SPECIAL_MATH_SIGNATURES: Readonly<Record<string, string>> = {
  dot: vec64Reduction('dot', 2),
  distance: vec64Reduction('distance', 2),
  length: vec64Reduction('length', 1),
  normalize: `declare function normalize<T extends Numeric | Vec64Any>(${parameterList('normalize', ['T'])}): T`,
  cross: `declare function cross(${parameterList('cross', ['vec3', 'vec3'])}): vec3`,
  mix: mixSignature(),
  min: broadcastSignature('min'),
  max: broadcastSignature('max'),
  mod: [
    scalarMathOverload('mod', 2),
    broadcastSignature('mod'),
    `declare function mod<T extends Numeric>(${parameterList('mod', ['T', 'T'])}): T`,
  ].join('\n'),
  transpose: [
    ...MAT_ARITIES.flatMap((cols) =>
      MAT_ARITIES.map((rows) => {
        const params = parameterList('transpose', [`mat${cols}x${rows}`]);
        return `declare function transpose(${params}): mat${rows}x${cols}`;
      }),
    ),
    ...MAT_ARITIES.map((n) => {
      const params = parameterList('transpose', [`mat${n}x${n}<f64>`]);
      return `declare function transpose(${params}): mat${n}x${n}<f64>`;
    }),
  ].join('\n'),
  determinant: MAT_ARITIES.map(
    (n) =>
      `declare function determinant(${parameterList('determinant', [`mat${n}x${n}`])}): number`,
  ).join('\n'),
  refract: `declare function refract<T extends Numeric>(${parameterList('refract', ['T', 'T', 'number'])}): T`,
  ldexp: `declare function ldexp<T extends Numeric>(${parameterList('ldexp', ['T', 'Numeric'])}): T`,
  extractBits: `declare function extractBits<T extends Numeric>(${parameterList('extractBits', ['T', 'number', 'number'])}): T`,
  insertBits: `declare function insertBits<T extends Numeric>(${parameterList('insertBits', ['T', 'T', 'number', 'number'])}): T`,
};

function freeMathSignature(name: string): string {
  const special = SPECIAL_MATH_SIGNATURES[name];
  if (special) return special;
  const arity = MATH_FN_ARITY[name]!;
  const params = parameterList(name, Array<string>(arity).fill('T'));
  const constraint = F64_VEC_TWIN_KIND[name] === undefined ? 'Numeric' : 'Numeric | Vec64Any';
  const scalar = GENERATED.has(name) ? '' : `${scalarMathOverload(name, arity)}\n`;
  return `${scalar}declare function ${name}<T extends ${constraint}>(${params}): T`;
}

const LANG_CONST_NAMES = Object.keys(LANG_CONST);

const freeMath = FREE_MATH_NAMES.map((name) => {
  const sig = freeMathSignature(name);
  return sig
    .split('\n')
    .map((line) => {
      const declared = line.match(/^declare function (\w+)/)?.[1];
      if (declared === undefined) return line;
      const doc = FUNCTION_DOCS[declared];
      if (!doc) return line;
      return `${renderJSDoc(doc)}\n${line}`;
    })
    .join('\n');
}).join('\n');

const randomDeclaration = FUNCTION_DOCS['random']
  ? `${renderJSDoc(FUNCTION_DOCS['random'])}\ndeclare function random(seed: f32 | vec2 | vec3): f32`
  : 'declare function random(seed: f32 | vec2 | vec3): f32';

const langConsts = LANG_CONST_NAMES.map((name) => {
  const line = `declare const ${name}: number`;
  const doc = CONSTANT_DOCS[name];
  if (!doc) return line;
  return `${renderJSDoc(doc)}\n${line}`;
}).join('\n');

export const MATH_FUNCTIONS_DTS = `${freeMath}

${randomDeclaration}

${langConsts}

`;
