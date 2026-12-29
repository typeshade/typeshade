import type { Node, SourceFile } from 'typescript/ast';
import {
  isBindingElement,
  isFunctionLikeDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';

export interface Binding {
  readonly name: string;
  readonly offset: number;
}

export interface Authored {
  readonly names: ReadonlySet<string>;
  readonly bindings: readonly Binding[];
}

function bindingOf(node: Node, sourceFile: SourceFile): Binding | undefined {
  const parameter = isParameterDeclaration(node);
  if (!parameter && !isVariableDeclaration(node) && !isBindingElement(node)) return undefined;
  if (parameter && node.modifiers !== undefined) return undefined;
  if (node.name === undefined || !isIdentifier(node.name) || node.name.text === 'this') {
    return undefined;
  }
  return { name: node.name.text, offset: node.name.getStart(sourceFile) };
}

export function authoredIn(source: string): Authored {
  const sourceFile = parseSourceFile('a.shade.ts', source);
  const names = new Set<string>();
  const bindings: Binding[] = [];
  const visit = (node: Node, local: boolean): void => {
    if (isIdentifier(node)) names.add(node.text);
    const found = local ? bindingOf(node, sourceFile) : undefined;
    if (found !== undefined) bindings.push(found);
    const opens = isFunctionLikeDeclaration(node) && 'body' in node && node.body !== undefined;
    node.forEachChild((child) => {
      visit(child, local || opens);
    });
  };
  visit(sourceFile, false);
  return { names, bindings };
}
