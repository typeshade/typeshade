import { MATH_FN_ARITY, LANG_CONST } from '../../compiler/ts/math-alias.js';
import { MATH_ARG_SPECS } from '../../compiler/ts/lower/math-args.js';
import { isRemovedCall } from '../../compiler/ts/removed-names.js';
import { FUNCTION_DOCS, CONSTANT_DOCS } from '../docs.js';
import { parameterList } from '../docs/parameter-names/index.js';
import { renderJSDoc } from './type-docs.js';
import { GENERATED } from './generated-builtins.js';
import { SCALAR_OF_ARITY, takesDouble } from '../builtin-signatures.js';
import { MAT_ARITIES } from './matrix-types.js';
import { FLOAT_VEC_TYPE_NAMES, VEC_ARITIES, vecTypeName } from './vector-types.js';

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
  const elems = MATH_ARG_SPECS[name]!.elems.filter((elem) => elem !== 'bool');
  return elems
    .flatMap((elem) =>
      VEC_ARITIES.map((n) => {
        const v = vecTypeName(elem, n);
        return `declare function ${name}(${parameterList(name, [v, 'number'])}): ${v}`;
      }),
    )
    .join('\n');
}

function mixSignature(): string {
  const vectorWithScalar = (v: string): string =>
    `declare function mix(${parameterList('mix', [v, v, 'number'])}): ${v}`;
  return [
    ...FLOAT_VEC_TYPE_NAMES.map(vectorWithScalar),
    ...(GENERATED.has('mix') ? [] : [scalarMathOverload('mix', 3)]),
    `declare function mix<T extends Numeric>(${parameterList('mix', ['T', 'T', 'T'])}): T`,
  ].join('\n');
}

function scalarMathOverload(name: string, arity: number): string {
  if (arity > SCALAR_OF_ARITY) throw new Error(`math-functions: ScalarOf cannot read ${name}`);
  const types = ['A', 'B', 'C'].slice(0, arity);
  const typeParams = types.map((t) => `${t} extends number`).join(', ');
  const params = parameterList(name, types);
  return `declare function ${name}<${typeParams}>(${params}): ScalarOf<${types.join(', ')}>`;
}

const componentTypes = (name: string): string =>
  takesDouble(name) ? 'Numeric | Vec64Any' : 'Numeric';

const SPECIAL_MATH_SIGNATURES: Readonly<Record<string, string>> = {
  dot: vec64Reduction('dot', 2),
  distance: vec64Reduction('distance', 2),
  length: vec64Reduction('length', 1),
  cross: `declare function cross(${parameterList('cross', ['vec3', 'vec3'])}): vec3`,
  mix: mixSignature(),
  min: broadcastSignature('min'),
  max: broadcastSignature('max'),
  mod: [
    scalarMathOverload('mod', 2),
    broadcastSignature('mod'),
    `declare function mod<T extends ${componentTypes('mod')}>(${parameterList('mod', ['T', 'T'])}): T`,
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
  determinant: MAT_ARITIES.flatMap((n) => [
    `declare function determinant(${parameterList('determinant', [`mat${n}x${n}`])}): number`,
    `declare function determinant(${parameterList('determinant', [`mat${n}x${n}<f64>`])}): f64`,
  ]).join('\n'),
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
  const scalar = GENERATED.has(name) ? '' : `${scalarMathOverload(name, arity)}\n`;
  return `${scalar}declare function ${name}<T extends ${componentTypes(name)}>(${params}): T`;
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
