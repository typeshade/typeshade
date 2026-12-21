// Implements: Rule 7.9, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { ArrowFunction, Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { functionValueSignature } from './registry.js';
import { isValueRefusal } from './value-refusals.js';
import { choiceCallback, choosesAWrittenFunction, tooManyParameters } from './held-choice.js';
import { argumentNames, callMade, madeArrow, named, setBody } from './made-arrow.js';

export type HeldCallback =
  | {
      readonly arrow: ArrowFunction;
      readonly parameterCount: number;
      readonly bound: readonly Expr[];
      readonly diagnostics: readonly TsCompilerDiagnostic[];
    }
  | { readonly refused: readonly TsCompilerDiagnostic[] };

export function heldCallback(
  callback: Expression,
  most: number,
  label: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): HeldCallback | undefined {
  if (isIdentifier(callback) && scope.resolveCallee(callback.text) !== undefined) return undefined;
  if (choosesAWrittenFunction(callback)) {
    return choiceCallback(callback, most, label, sourceFile, scope);
  }
  const diagnostics: TsCompilerDiagnostic[] = [];
  const callee = scope.lower.expression(callback, sourceFile, scope, diagnostics);
  const signature = functionValueSignature(callee?.type);
  const refusals = diagnostics.filter(isValueRefusal);
  if (callee === undefined && refusals.length > 0) return { refused: refusals };
  if (callee === undefined || signature === undefined) return undefined;
  if (signature.params.length > most) {
    return tooManyParameters(callback, signature.params.length, most, label, sourceFile);
  }
  const names = argumentNames(signature.params.length);
  const held = 'callback_held';
  const arrow = madeArrow(callback, [...names, held]);
  const call = callMade((made) => named(held, callback, made), names, callback, arrow);
  return call === undefined
    ? undefined
    : {
        arrow: setBody(arrow, call),
        parameterCount: names.length,
        bound: [callee],
        diagnostics,
      };
}
