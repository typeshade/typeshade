import type { Declaration, Node } from 'typescript/ast';
import { getNameOfDeclaration, getTouchingPropertyName, SyntaxKind } from 'typescript/ast';
import type { NodeHandle } from 'typescript/sync';
import { isConstructorDeclaration } from 'typescript/ast/is';
import type { ProgramView } from '../session/program-view.js';
import { pickReferencesAt } from './pick-references.js';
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

export function siteKey(node: Node): string {
  return `${node.getSourceFile().fileName}:${node.getStart()}`;
}

function declarationNamesOf(view: ProgramView, token: Node): ReadonlySet<string> {
  if (isConstructorDeclaration(token)) return new Set([siteKey(token)]);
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
  const found = view.languageService
    .getReferencedSymbolsForNode(token, token.getStart(sourceFile))
    .map((entry) => {
      const definitionName = nameOf(view, entry.definition);
      const sites = entry.references.flatMap((handle) => {
        const node =
          handle.kind === SyntaxKind.ConstructorKeyword
            ? getTouchingPropertyName(sourceFile, offset)
            : handle.resolve(view.project);
        return node === undefined ? [] : [{ node, isDeclaration: declared.has(siteKey(node)) }];
      });
      return { definitionName, sites };
    });
  const listed = new Set(found.flatMap(({ sites }) => sites.map(({ node }) => siteKey(node))));
  const picks = pickReferencesAt(view, token).map(({ definitionName, uses }) => ({
    definitionName,
    sites: uses
      .filter((node) => !listed.has(siteKey(node)))
      .map((node) => ({ node, isDeclaration: false })),
  }));
  return [...picks, ...found];
}
