// Implements: Rule 7.9, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { madeName } from '../../../core/ir/marked-names.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { functionValueSignature } from './registry.js';
import { isValueRefusal } from './value-refusals.js';
import { choiceCallback, choosesAWrittenFunction, tooManyParameters } from './held-choice.js';
import { argumentNames, type MadeFunction } from './made-function.js';
import { lowerHeldCall } from './value.js';
import { namedCallee } from '../lower/local-functions/named-callee.js';

export type HeldCallback =
  | {
      readonly made: MadeFunction;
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
  if (isIdentifier(callback) && namedCallee(callback, scope) !== undefined) return undefined;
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
  const held = madeName('callback_held');
  return {
    made: {
      kind: 'made-function',
      site: callback,
      parameters: [...names, held],
      reads: [],
      value: (body) =>
        lowerHeldCall(
          callback,
          body.param(held),
          body.sourceFile,
          body.scope,
          body.diagnostics,
          names.map(body.param),
        ),
    },
    parameterCount: names.length,
    bound: [callee],
    diagnostics,
  };
}
