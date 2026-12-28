// Implements: Rule 8.17, Rule 8.18, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile } from 'typescript/ast';
import { isCallExpression, isNewExpression, isParenthesizedExpression } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { isOptional, logicalTypeKey as typeKey, optionalInner } from '../optional.js';
import { adapts, liftsObject, typescriptTakes } from './adapts.js';
import { functionValueSignature } from './registry.js';
import { wantedFunctionType } from './wanted.js';

function shown(t: ShaderType): string {
  const text = authorTypeText(t);
  const inner = optionalInner(t);
  if (inner === undefined) return text;
  const held = authorTypeText(inner);
  return text.replace(held, `(${held})`);
}

export function refusalForNow(
  value: ShaderType,
  contextual: ShaderType,
  leftOut: (i: number) => boolean,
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
  if (inner === undefined ? adapts(from, to, leftOut) : !isOptional(contextual)) return undefined;
  const said = `A value of type ${shown(value)} as ${shown(contextual)} is not supported yet: `;
  if (liftsObject(from, to)) {
    return (
      `${said}the object would be handed on as a copy, and a function writes the caller's ` +
      `object. Declare the parameter of the function with exactly the wanted type.`
    );
  }
  if (inner !== undefined) {
    return (
      `${said}name a function for the absent case, "const z: ${authorTypeText(inner)} = ` +
      `it ?? f", and write an arrow function of the wanted type that calls "z".`
    );
  }
  return `${said}write an arrow function of the wanted type that calls it.`;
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
  if (isArgument(node)) return false;
  const message = refusalForNow(value.type, contextual, leftOut);
  if (message === undefined) return false;
  diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED));
  return true;
}
