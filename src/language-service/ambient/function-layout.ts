import {
  flatSignature,
  parameterText,
  topLevelIndices,
  typeParameterText,
  type FunctionSignature,
} from './declared-function.js';

export const DECLARATION_WIDTH = 100;

const INDENT = '  ';

function conditionalChain(type: string, base: number): string[] | undefined {
  const questions = topLevelIndices(type, ' ? ');
  if (questions.length === 0) return undefined;
  const lines: string[] = [type.slice(0, questions[0]!)];
  let rest = type.slice(questions[0]! + 3);
  for (let level = 0; ; level++) {
    const colon = topLevelIndices(rest, ' : ')[0];
    if (colon === undefined || topLevelIndices(rest.slice(0, colon), ' ? ').length > 0)
      return undefined;
    const indent = ' '.repeat(base + 2 + 2 * level);
    lines.push(`${indent}? ${rest.slice(0, colon)}`);
    const otherwise = rest.slice(colon + 3);
    const next = topLevelIndices(otherwise, ' ? ')[0];
    if (next === undefined) {
      lines.push(`${indent}: ${otherwise}`);
      return lines;
    }
    lines.push(`${indent}: ${otherwise.slice(0, next)}`);
    rest = otherwise.slice(next + 3);
  }
}

function typeParameterLines(text: string): string[] {
  if (`${INDENT}${text},`.length <= DECLARATION_WIDTH) return [`${INDENT}${text},`];
  const [head = '', ...tail] = text.split(' extends ');
  const members = tail.join(' extends ').split(' | ');
  if (tail.length === 0 || members.length < 2) return [`${INDENT}${text},`];
  return [
    `${INDENT}${head} extends`,
    ...members.map((m, i) => `${INDENT}${INDENT}| ${m}${i === members.length - 1 ? ',' : ''}`),
  ];
}

function parameterLines(text: string, type: string): string[] {
  if (`${INDENT}${text},`.length <= DECLARATION_WIDTH) return [`${INDENT}${text},`];
  const chain = conditionalChain(type, INDENT.length);
  if (chain === undefined) return [`${INDENT}${text},`];
  const prefix = text.slice(0, text.length - type.length);
  return chain.map((line, i) =>
    i === 0 ? `${INDENT}${prefix}${line}` : i === chain.length - 1 ? `${line},` : line,
  );
}

function resultLines(result: string): string[] {
  if (`): ${result}`.length <= DECLARATION_WIDTH) return [`): ${result}`];
  const chain = conditionalChain(result, 0);
  return chain === undefined ? [`): ${result}`] : chain.map((l, i) => (i === 0 ? `): ${l}` : l));
}

function standardLayout(signature: FunctionSignature): string[] {
  const name = `declare function ${signature.name}`;
  const typeParameters = signature.typeParameters.map(typeParameterText);
  const flatTypeParameters = typeParameters.length === 0 ? '' : `<${typeParameters.join(', ')}>`;
  const parameters = signature.parameters.map((p) => parameterLines(parameterText(p), p.type));
  const flatParameters = signature.parameters.map(parameterText).join(', ');
  const result = resultLines(signature.result);
  if (`${name}${flatTypeParameters}(`.length <= DECLARATION_WIDTH)
    return [`${name}${flatTypeParameters}(`, ...parameters.flat(), ...result];
  const flat = `>(${flatParameters}${result[0]!}`;
  const tail =
    result.length === 1 && flat.length <= DECLARATION_WIDTH
      ? [flat]
      : ['>(', ...parameters.flat(), ...result];
  return [`${name}<`, ...typeParameters.flatMap(typeParameterLines), ...tail];
}

export function layoutSignature(signature: FunctionSignature, authored: string): string {
  const flat = flatSignature(signature);
  if (flat.length <= DECLARATION_WIDTH) return flat;
  const standard = standardLayout(signature);
  if (standard.every((line) => line.length <= DECLARATION_WIDTH)) return standard.join('\n');
  const lines = authored.split('\n');
  if (lines.length > 1 && lines.every((line) => line.length <= DECLARATION_WIDTH)) return authored;
  throw new Error(`function-layout: ${signature.name} needs a layout written in its source`);
}
