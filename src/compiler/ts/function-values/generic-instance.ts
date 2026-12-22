// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { namespaceMemberName } from '../file-function.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export function genericInstanceFor(
  name: ts.Identifier | ts.PropertyAccessExpression,
  params: readonly ShaderType[],
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const generic = ts.isIdentifier(name) ? scope.genericName(name.text) : namespaceMemberName(name);
  if (generic === undefined || scope.functionParamsOf(generic)?.size) return undefined;
  const passed = params.map(() => ts.factory.createIdentifier('_'));
  const call = ts.factory.createCallExpression(name, undefined, passed);
  ts.setTextRange(call, name);
  (call as { parent: ts.Node }).parent = name.parent;
  return scope.instantiateGeneric(generic, call, params, sourceFile, diagnostics);
}
