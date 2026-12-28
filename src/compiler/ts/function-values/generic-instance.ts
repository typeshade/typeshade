// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { isIdentifier } from 'typescript/ast/is';
import type { Identifier, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { genericMemberAt } from '../function-constants/static-holders.js';
import type { LoweringScope } from '../context.js';
import { emittedMemberAt } from '../file-function.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { namesAVariable } from '../lower/local-functions/named-callee.js';

export function genericInstanceFor(
  name: Identifier | PropertyAccessExpression,
  params: readonly ShaderType[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  if (isIdentifier(name) && namesAVariable(name, scope)) return undefined;
  const generic = isIdentifier(name)
    ? scope.genericName(name.text)
    : (emittedMemberAt(name) ?? genericMemberAt(name, sourceFile, scope));
  return generic === undefined
    ? undefined
    : instanceOfGeneric(generic, name, params, sourceFile, scope, diagnostics);
}

export function instanceOfGeneric(
  generic: string,
  at: Identifier | PropertyAccessExpression,
  params: readonly ShaderType[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  if (scope.functionParamsOf(generic)?.size) return undefined;
  return scope.instantiateGeneric(generic, at, params, sourceFile, diagnostics);
}
