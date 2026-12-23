import {
  MATH_FN_ALIAS,
  MATH_FN_ARITY,
  MATH_EXPAND_ALIAS,
  MATH_CONST_ALIAS,
} from '../../compiler/ts/math-alias.js';
import { EXPAND_ARITY } from '../../compiler/ts/math-expand.js';
import { MATH_MEMBER_DOCS } from '../docs.js';
import { docOf } from '../docs/doc-of.js';
import { formTextOf } from '../docs/form-texts/index.js';
import { specParameterNames, withSpecName } from '../docs/form-texts/spec-names.js';
import { declarationForm } from '../docs/parameter-names/index.js';
import { mathRemarks } from './math-remarks.js';
import { MATH_INDEX_URL, referenceUrl, seeMdn, seeReference } from './reference-links.js';
import { renderTsDoc } from './tsdoc.js';

const MATH_PARAMETER_NAMES: Readonly<Record<string, readonly string[]>> = {
  atan2: ['y', 'x'],
  pow: ['base', 'exponent'],
};

const MATH_ALSO_TAKES: Readonly<Record<string, string>> = { atan: 'atan2' };

const MEMBER_INDENT = '  ';

const RESULT_OF_ONE_TYPE: Readonly<Record<string, string>> = { fround: 'f32' };

function memberSignature(name: string, names: readonly string[], fewest: number): string {
  const types = names.map((_, i) => ['A', 'B', 'C'][i]!);
  const fixed = RESULT_OF_ONE_TYPE[name];
  if (fixed !== undefined || types.length === 0)
    return `${name}(${names.map((n) => `${n}: number`).join(', ')}): ${fixed ?? 'number'}`;
  const typeParams = types.map((t) => `${t} extends number`).join(', ');
  const parameters = names.map((n, i) => `${n}${i < fewest ? '' : '?'}: ${types[i]!}`).join(', ');
  return `${name}<${typeParams}>(${parameters}): ScalarOf<${types.join(', ')}>`;
}

function parameterNames(form: string, most: number): readonly string[] {
  return MATH_PARAMETER_NAMES[form] ?? (most === 1 ? ['x'] : ['a', 'b', 'c', 'd'].slice(0, most));
}

function mathMethod(name: string, form: string, fewest: number, most: number): string {
  const names = parameterNames(form, most);
  const remarks = mathRemarks(MATH_FN_ALIAS[form], names);
  const formKey = declarationForm(
    name,
    names.map(() => 'number'),
  );
  const texts = formTextOf(formKey);
  if (texts === undefined) throw new Error(`no form texts for '${formKey}'`);
  const specNames = specParameterNames(
    { name, typeParameters: [], parameterTypes: names.map(() => 'number') },
    undefined,
  );
  const doc = renderTsDoc(
    {
      summary: texts.summary ?? docOf(MATH_MEMBER_DOCS, form),
      params: names.map((paramName, i) => ({
        name: paramName,
        text: withSpecName(texts.params[i]!, paramName, specNames?.[i]),
      })),
      returns: texts.returns!,
      ...(remarks === undefined ? {} : { remarks }),
      see: [seeMdn(name), { url: referenceUrl('math', name), text: 'TypeShade reference' }],
    },
    MEMBER_INDENT,
  );
  return `${doc}\n${MEMBER_INDENT}${memberSignature(name, names, fewest)}`;
}

const mathMethods = [
  ...Object.keys(MATH_FN_ALIAS).flatMap((name) =>
    [name, MATH_ALSO_TAKES[name]].flatMap((form) => {
      if (form === undefined) return [];
      const arity = MATH_FN_ARITY[MATH_FN_ALIAS[form]!]!;
      return [mathMethod(name, form, arity, arity)];
    }),
  ),
  ...Object.keys(MATH_EXPAND_ALIAS).map((name) => {
    const [fewest, most] = EXPAND_ARITY[MATH_EXPAND_ALIAS[name]!];
    return mathMethod(name, name, fewest, most);
  }),
  mathMethod('random', 'random', 0, 0),
].join('\n');

const mathConstants = Object.keys(MATH_CONST_ALIAS)
  .map((name) => {
    const doc = renderTsDoc(
      {
        summary: docOf(MATH_MEMBER_DOCS, name),
        see: [seeMdn(name), seeReference('math', name)],
      },
      MEMBER_INDENT,
    );
    return `${doc}\n${MEMBER_INDENT}readonly ${name}: f32`;
  })
  .join('\n');

const MATH_DOC = renderTsDoc({
  summary:
    'The ECMAScript `Math` object. Each member takes and returns scalars, and lowers to the WGSL builtin of the same meaning.',
  see: [seeMdn(), { url: MATH_INDEX_URL, text: 'TypeShade reference' }],
});

export const MATH_OBJECT_DTS = `interface MathObject {
${mathMethods}
${mathConstants}
}
${MATH_DOC}
declare const Math: MathObject

`;
