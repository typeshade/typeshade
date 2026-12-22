import type { Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import { isIdentifier, isVariableStatement } from 'typescript/ast/is';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { DefinitionPlace } from './types.js';

function topLevelVariableNamed(
  sourceFile: SourceFile,
  name: string,
): VariableDeclaration | undefined {
  for (const stmt of sourceFile.statements) {
    if (!isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (isIdentifier(decl.name) && decl.name.text === name) return decl;
    }
  }
  return undefined;
}

export function resourceBindingLine(
  analysis: CompileTsSourceResult,
  sourceFile: SourceFile,
  uri: string,
  defs: readonly DefinitionPlace[],
  node: Node,
): string | undefined {
  if (!isIdentifier(node)) return undefined;
  const binding = analysis.bindings.find((b) => b.name === node.text);
  if (binding === undefined) return undefined;
  const decl = topLevelVariableNamed(sourceFile, node.text);
  if (decl === undefined) return undefined;
  const declStart = decl.name.getStart(sourceFile);
  if (!defs.some((d) => d.fileName === uri && d.start === declStart)) return undefined;
  return bindingLine(binding);
}

export function bindingLine(binding: CompileTsSourceResult['bindings'][number]): string {
  const mode = binding.space === 'storage' ? `${binding.access ?? 'read'} ` : '';
  const slot = `@group(${binding.group}) @binding(${binding.binding})`;
  return `${mode}${binding.space} resource at ${slot}`;
}
