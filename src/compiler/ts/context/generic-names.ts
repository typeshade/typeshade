import type { Expression, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { FileFunctions } from '../file-functions.js';
import { classFunctionOf, type ClassFunction } from '../lower/class-methods/model.js';

export function nameTheGeneric(file: FileFunctions, alias: string, target: string): void {
  (file.refused.has(target) ? file.refused : file.generics).add(alias);
  file.genericAliases.set(alias, target);
}

const targetOf = (file: FileFunctions, emitted: string): string =>
  file.genericAliases.get(emitted) ?? emitted;

export function genericNamed(
  file: FileFunctions,
  names: readonly (string | undefined)[],
): string | undefined {
  const known = names.find((name) => name !== undefined && file.generics.has(name));
  return known === undefined ? undefined : targetOf(file, known);
}

function methodNamed(scope: LoweringScope, target: string): ClassFunction | undefined {
  const decl = scope.calleeTable().get(target);
  const method = decl === undefined ? undefined : classFunctionOf(decl);
  return method?.takesFunctions === undefined ? undefined : method;
}

export function functionParamsNamed(
  file: FileFunctions,
  scope: LoweringScope,
  emitted: string,
): ReadonlySet<number> | undefined {
  const target = targetOf(file, emitted);
  return file.generics.has(target)
    ? file.fnParams.get(target)
    : methodNamed(scope, target)?.takesFunctions;
}

export function instanceNamed(
  file: FileFunctions,
  scope: LoweringScope,
  emitted: string,
  node: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const target = targetOf(file, emitted);
  if (file.generics.has(target)) {
    return file.instantiate?.(target, node, argTypes, sourceFile, diagnostics, scope);
  }
  const method = methodNamed(scope, target);
  if (method === undefined) return undefined;
  return file.instantiateMember?.(method, node, undefined, argTypes, sourceFile, diagnostics, scope)
    ?.decl;
}
