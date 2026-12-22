// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Identifier, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export function genericInstanceFor(
  name: Identifier,
  params: readonly ShaderType[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  if (!scope.isGenericFunction(name.text) || scope.functionParamsOf(name.text)?.size) {
    return undefined;
  }
  return scope.instantiateGeneric(name.text, name, params, sourceFile, diagnostics);
}
