import { FUNCTION_DOCS } from '../docs.js';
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
): TsDocParts {
  const summary = FUNCTION_DOCS[signature.name];
  if (summary === undefined) throw new Error(`no documentation entry for '${signature.name}'`);
  const form = `${signature.name}(${signature.parameters.map((p) => p.type).join(', ')})`;
  return {
    summary,
    typeParams: signature.typeParameters.map((t) => ({
      name: t.name,
      text: typeParameterText(signature, t),
    })),
    params: signature.parameters.map((p) => ({ name: p.name, text: parameterText(p.name) })),
    ...(signature.result === 'void' ? {} : { returns: resultText(signature.result) }),
    ...(remarks === undefined ? {} : { remarks }),
    ...(FUNCTION_EXAMPLES[form] === undefined ? {} : { example: FUNCTION_EXAMPLES[form] }),
    see: functionLinks(signature.name),
  };
}
