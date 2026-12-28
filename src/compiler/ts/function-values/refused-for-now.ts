// Implements: Rule 8.17, Rule 8.18, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile } from 'typescript/ast';
import { isCallExpression, isNewExpression, isParenthesizedExpression } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import {
  isOptional,
  logicalTypeKey as typeKey,
  optionalAbsence,
  optionalInner,
} from '../optional.js';
import { keyFlow, signatureFlow } from '../key-flow.js';
import { isElastic } from '../lower/omitted-arguments.js';
import {
  adapts,
  copiesObject,
  sameButForKeys,
  staysOneFunction,
  typescriptTakes,
} from './adapts.js';
import { functionValueSignature } from './registry.js';
import { wantedFunctionType } from './wanted.js';

function shown(t: ShaderType): string {
  const text = authorTypeText(t);
  const inner = optionalInner(t);
  if (inner === undefined) return text;
  const held = authorTypeText(inner);
  return text.replace(held, `(${held})`);
}

export const otherKeysSentence = (from: ShaderType, to: ShaderType): string =>
  `A value of type ${shown(from)} as ${shown(to)} is not supported yet: write the same string ` +
  `literals in both types.`;

export function refusalOfKeys(
  value: ShaderType,
  wanted: ShaderType,
  leftOut: (i: number) => boolean,
): string | undefined {
  const [from, to] = [functionValueSignature(value), functionValueSignature(wanted)];
  if (from === undefined || to === undefined || signatureFlow(from, to) !== 'other-ids') {
    return undefined;
  }
  const direct = staysOneFunction(from, to) || isElastic(to);
  return direct ? undefined : refusalForNow(value, wanted, leftOut);
}

export const refusalOfMethod = (
  value: ShaderType,
  wanted: ShaderType,
  leftOut: (i: number) => boolean,
): string | undefined =>
  refusalOfKeys(value, wanted, leftOut) ??
  (keyFlow(value, wanted) === 'other-ids' ? otherKeysSentence(value, wanted) : undefined);

export function refusalForNow(
  value: ShaderType,
  contextual: ShaderType,
  leftOut: (i: number) => boolean,
  adapter = true,
): string | undefined {
  const wanted = wantedFunctionType(contextual)!;
  const to = functionValueSignature(wanted);
  const inner = optionalInner(value);
  const from = functionValueSignature(inner ?? value);
  if (from === undefined || to === undefined) return undefined;
  if (typeKey(value) === typeKey(contextual) || typeKey(value) === typeKey(wanted)) {
    return undefined;
  }
  if (inner !== undefined && typeKey(inner) === typeKey(wanted)) return undefined;
  const omittable = from.params.map((_, i) => from.omittable?.[i] === true || leftOut(i));
  if (!typescriptTakes({ ...from, omittable }, to)) return undefined;
  if (inner === undefined && adapter && adapts(from, to, leftOut)) return undefined;
  if (inner !== undefined && !isOptional(contextual)) return undefined;
  if (inner === undefined ? staysOneFunction(from, to) : sameButForKeys(from, to)) return undefined;
  const refused = `A value of type ${shown(value)} as ${shown(contextual)} is not supported yet`;
  const said = `${refused}: `;
  if (signatureFlow(from, to) === 'other-ids') {
    return otherKeysSentence(value, contextual);
  }
  if (copiesObject(from, to)) {
    return (
      `${said}the function would be handed a copy of the object, so a write would not reach ` +
      `the caller's. Declare the parameter of the function with exactly the wanted type.`
    );
  }
  if (inner !== undefined) {
    const advice = keepingAbsent(value, inner, contextual);
    return advice === undefined ? `${refused}.` : `${said}${advice}`;
  }
  return signatureFlow(from, to) === 'same'
    ? `${said}write an arrow function of the wanted type that calls it.`
    : otherKeysSentence(value, contextual);
}

function keepingAbsent(
  value: ShaderType,
  inner: ShaderType,
  contextual: ShaderType,
): string | undefined {
  const absence = optionalAbsence(value)!;
  const word = absence === 1 ? 'undefined' : absence === 2 ? 'null' : undefined;
  if (word === undefined || (optionalAbsence(contextual)! & absence) === 0) return undefined;
  return (
    `name the value "it", write "const z: ${authorTypeText(inner)} = it ?? f" with any ` +
    `function "f" of that type, and then "it === ${word} ? ${word} : " before an arrow ` +
    `function of the wanted type that calls "z".`
  );
}

function isArgument(node: Node): boolean {
  let x = node;
  while (isParenthesizedExpression(x.parent)) x = x.parent;
  const call = x.parent;
  if (!isCallExpression(call) && !isNewExpression(call)) return false;
  return (call.arguments ?? []).some((a) => a === x);
}

export function refusedForNow(
  value: Expr,
  node: Expression,
  contextual: ShaderType,
  leftOut: (i: number) => boolean,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const [from, to] = [value.type, contextual].map((t) =>
    functionValueSignature(wantedFunctionType(t)),
  );
  const apart = from !== undefined && to !== undefined && signatureFlow(from, to) === 'other-ids';
  if (isArgument(node) && !apart) return false;
  const message = refusalForNow(value.type, contextual, leftOut);
  if (message === undefined) return false;
  diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED));
  return true;
}
