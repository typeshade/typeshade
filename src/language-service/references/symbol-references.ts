import type { Declaration, Node } from 'typescript/ast';
import { getNameOfDeclaration } from 'typescript/ast';
import type { NodeHandle } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { symbolNodeAt } from './adjusted-location.js';

export interface ReferenceSite {
  readonly node: Node;
  readonly isDeclaration: boolean;
}

export interface SymbolReferences {
  readonly definitionName: Node | undefined;
  readonly sites: readonly ReferenceSite[];
}

function nameOf(view: ProgramView, handle: NodeHandle): Node | undefined {
  const declaration = handle.resolve(view.project);
  return declaration === undefined
    ? undefined
    : (getNameOfDeclaration(declaration as Declaration) ?? declaration);
}

function siteKey(node: Node): string {
  return `${node.getSourceFile().fileName}:${node.getStart()}`;
}

function declarationNamesOf(view: ProgramView, token: Node): ReadonlySet<string> {
  const symbol = view.checker.getSymbolAtLocation(token);
  const names = (symbol?.declarations ?? []).flatMap((handle) => {
    const name = nameOf(view, handle);
    return name === undefined ? [] : [siteKey(name)];
  });
  return names.includes(siteKey(token)) ? new Set(names) : new Set();
}

export function symbolReferencesAt(
  view: ProgramView,
  uri: string,
  offset: number,
  forRename = false,
): readonly SymbolReferences[] {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined) return [];
  const token = symbolNodeAt(sourceFile, offset, forRename);
  if (token === undefined) return [];
  const declared = declarationNamesOf(view, token);
  return view.languageService
    .getReferencedSymbolsForNode(token, token.getStart(sourceFile))
    .map((entry) => {
      const definitionName = nameOf(view, entry.definition);
      const sites = entry.references.flatMap((handle) => {
        const node = handle.resolve(view.project);
        return node === undefined ? [] : [{ node, isDeclaration: declared.has(siteKey(node)) }];
      });
      return { definitionName, sites };
    });
}
