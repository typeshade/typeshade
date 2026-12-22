// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Identifier, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { f32T, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { askResultOf, isCallerDecidedResult } from '../use-inference.js';
import { genericInstanceFor } from './generic-instance.js';
import { functionValueSignature, functionValueT, type FunctionSignature } from './registry.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { misfitParameters } from '../lower/function-types.js';
import { declaresParamDefault } from '../lower/param-defaults.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';

function fitsSignature(
  own: FuncDecl['params'],
  decl: FuncDecl,
  captured: number,
  signature: FunctionSignature,
): boolean {
  return (
    misfitParameters(
      own.map((p) => p.type),
      { ...signature, text: '' },
      (i) => declaresParamDefault(decl, captured + i),
    ) === undefined
  );
}

export function lowerNamedFunctionValue(
  node: Identifier,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const signature = functionValueSignature(contextual);
  const decl =
    scope.resolveCallee(node.text) ??
    (signature === undefined
      ? undefined
      : genericInstanceFor(node, signature.params, sourceFile, scope, diagnostics));
  if (decl === undefined || !scope.calleeReady(decl, node, sourceFile, diagnostics)) {
    return undefined;
  }
  if (!functionValueEligible(decl)) return undefined;
  const own = decl.params.slice(scope.capturesOf(decl.name).length);
  if (
    signature !== undefined &&
    fitsSignature(own, decl, scope.capturesOf(decl.name).length, signature) &&
    askResultOf(decl, node, sourceFile, signature.ret)
  ) {
    return lowerFunctionValue(decl, node, sourceFile, scope, diagnostics, contextual, node.text);
  }
  return lowerFunctionValue(
    decl,
    node,
    sourceFile,
    scope,
    diagnostics,
    isCallerDecidedResult(decl, sourceFile)
      ? functionValueT({ params: own.map((p) => p.type), ret: f32T })
      : signature !== undefined &&
          isElastic(signature) &&
          fitsSignature(own, decl, scope.capturesOf(decl.name).length, signature)
        ? contextual
        : undefined,
    node.text,
  );
}
