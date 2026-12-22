import type { CoreDefRow } from '../../core/builtins/coredef-types.js';
import { FUNCTION_DOCS } from '../docs.js';
import { formKeyOf } from '../docs/form-texts/form-key.js';
import { formTextOf } from '../docs/form-texts/index.js';
import { specParameterNames, withSpecName } from '../docs/form-texts/spec-names.js';
import type { FormText } from '../docs/form-texts/types.js';
import { functionLinks } from './function-links.js';
import type { DeclaredTypeParameter, FunctionSignature } from './declared-function.js';
import type { TsDocParts } from './tsdoc.js';

const FUNCTION_EXAMPLES: Readonly<Record<string, string>> = {
  'textureSample(texture_2d<f32>, sampler, vec2)':
    '```ts\nconst c = textureSample(albedo, linear, uv);\n```',
  'atomicAdd(atomic<T>, T)': '```ts\natomicAdd(bins[i], 1);\n```',
};

const EMULATION = /number|ScalarOf|Numeric|Vec64Any|VecFor|ReadView|OfElem|\?/;
const SIMPLE_TYPE = /^[A-Za-z_]\w*(?:<[\w, ]+>)?$/;

const quoted = (names: readonly string[]): string => {
  const marked = names.map((n) => `\`${n}\``);
  if (marked.length < 2) return marked.join('');
  return `${marked.slice(0, -1).join(', ')} or ${marked.at(-1)!}`;
};

function typeParameterText(signature: FunctionSignature, t: DeclaredTypeParameter): string {
  const user = signature.parameters.find((p) => p.type === t.name);
  const subject = user === undefined ? 'A type' : `The type of \`${user.name}\``;
  const admitted = t.constraint === undefined ? '' : `: ${quoted(t.constraint.split(' | '))}`;
  const initial = t.default === undefined ? '' : ` Defaults to \`${t.default}\`.`;
  return `${subject}${admitted}.${initial}`;
}

const parameterText = (name: string): string => `The \`${name}\` argument.`;

function resultText(result: string): string {
  return !EMULATION.test(result) && SIMPLE_TYPE.test(result)
    ? `The result, of type \`${result}\`.`
    : 'The result.';
}

export function functionDocParts(
  signature: FunctionSignature,
  remarks: string | undefined,
  row?: CoreDefRow,
): TsDocParts {
  const named = FUNCTION_DOCS[signature.name];
  if (named === undefined) throw new Error(`no documentation entry for '${signature.name}'`);
  const form = `${signature.name}(${signature.parameters.map((p) => p.type).join(', ')})`;
  const key = formKeyOf(
    signature.name,
    signature.parameters.map((p) => p.type),
    row,
  );
  const texts = formTextOf(key);
  if (texts !== undefined) return fromFormText(signature, texts, named, remarks, form, row);
  const summary = named;
  return {
    summary,
    typeParams: signature.typeParameters.map((t) => ({
      name: t.name,
      text: typeParameterText(signature, t),
    })),
    params: signature.parameters.map((p) => ({
      name: p.name,
      text: parameterText(p.name),
    })),
    ...(signature.result === 'void' ? {} : { returns: resultText(signature.result) }),
    ...(remarks === undefined ? {} : { remarks }),
    ...(FUNCTION_EXAMPLES[form] === undefined ? {} : { example: FUNCTION_EXAMPLES[form] }),
    see: functionLinks(signature.name),
  };
}

function fromFormText(
  signature: FunctionSignature,
  texts: FormText,
  named: string,
  remarks: string | undefined,
  form: string,
  row: CoreDefRow | undefined,
): TsDocParts {
  const specNames = specParameterNames(
    {
      name: signature.name,
      typeParameters: signature.typeParameters,
      parameterTypes: signature.parameters.map((p) => p.type),
    },
    row,
  );
  if (specNames !== undefined && specNames.length !== signature.parameters.length)
    throw new Error(
      `form texts of ${form}: the specification names ${String(specNames.length)} parameters`,
    );
  if (texts.params.length !== signature.parameters.length)
    throw new Error(`form texts of ${form}: ${String(texts.params.length)} parameter texts`);
  if ((texts.returns === undefined) !== (signature.result === 'void'))
    throw new Error(`form texts of ${form}: the result text and the result type disagree`);
  const example = texts.example ?? FUNCTION_EXAMPLES[form];
  return {
    summary: texts.summary ?? named,
    typeParams: signature.typeParameters.map((t) => ({
      name: t.name,
      text: texts.typeParams?.[t.name] ?? typeParameterText(signature, t),
    })),
    params: signature.parameters.map((p, i) => ({
      name: p.name,
      text: withSpecName(texts.params[i]!, p.name, specNames?.[i]),
    })),
    ...(texts.returns === undefined ? {} : { returns: texts.returns }),
    ...(remarks === undefined ? {} : { remarks }),
    ...(example === undefined ? {} : { example }),
    see: functionLinks(signature.name),
  };
}
