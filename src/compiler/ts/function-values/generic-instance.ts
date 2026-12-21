// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { ts } from '../api/index.js';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export function genericInstanceFor(
  name: ts.Identifier,
  params: readonly ShaderType[],
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  if (!scope.isGenericFunction(name.text) || scope.functionParamsOf(name.text)?.size) {
    return undefined;
  }
  const passed = params.map(() => ts.factory.createIdentifier('_'));
  const call = ts.factory.createCallExpression(name, undefined, passed);
  ts.setTextRange(call, name);
  (call as { parent: ts.Node }).parent = name.parent;
  return scope.instantiateGeneric(name.text, call, params, sourceFile, diagnostics);
}
