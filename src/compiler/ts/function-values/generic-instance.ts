// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { NodeFlags } from 'typescript/ast';
import type { Identifier, Node, SourceFile } from 'typescript/ast';
import { createCallExpression, createIdentifier } from 'typescript/ast/factory';
import { withSourceRange } from '../synthesized-range.js';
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
  const passed = params.map(() => createIdentifier('_'));
  const call = createCallExpression(name, undefined, undefined, passed, NodeFlags.None);
  withSourceRange(call, name);
  (call as { parent: Node }).parent = name.parent;
  return scope.instantiateGeneric(name.text, call, params, sourceFile, diagnostics);
}
