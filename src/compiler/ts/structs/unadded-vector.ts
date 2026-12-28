// Implements: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isExpressionWithTypeArguments,
  isIdentifier,
  isInterfaceDeclaration,
  isParenthesizedTypeNode,
  isPropertySignatureDeclaration,
} from 'typescript/ast/is';
import type { HeritageClause } from 'typescript/ast';
import { isModule, lexicalTypeNames } from '../type-map/builtin-declarations.js';
import { additionVerdict, isDeclaredByLibrary, VECTOR_NAME } from '../type-map/library-addition.js';
import { refusedTypesOf } from '../type-map/refused-types.js';

function isNamedInHeritage(sourceFile: SourceFile, name: string): boolean {
  let found = false;
  const visit = (node: Node): void => {
    const clauses = (node as { heritageClauses?: readonly HeritageClause[] }).heritageClauses;
    for (const heritage of (clauses ?? []).flatMap((c) => [...c.types])) {
      const target = isExpressionWithTypeArguments(heritage)
        ? heritage.expression
        : (heritage as { typeName: Node }).typeName;
      found ||= isIdentifier(target) && target.text === name;
    }
    if (!found) node.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

export function isUnaddedVector(sourceFile: SourceFile, declaration: Node): boolean {
  if (!isInterfaceDeclaration(declaration)) return false;
  const name = declaration.name.text;
  if (!VECTOR_NAME.test(name) || refusedTypesOf(sourceFile)?.has(name) === true) return false;
  const extended = (declaration.heritageClauses ?? []).some(
    (c) => c.token === SyntaxKind.ExtendsKeyword,
  );
  if (declaration.members.length === 0 && !extended) return true;
  if (isModule(sourceFile) || isNamedInHeritage(sourceFile, name)) return false;
  const verdict = additionVerdict(name, declaration, lexicalTypeNames());
  return verdict.reason === undefined && verdict.unread !== true;
}

const VALUELESS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.AnyKeyword,
  SyntaxKind.BigIntKeyword,
  SyntaxKind.UndefinedKeyword,
  SyntaxKind.VoidKeyword,
  SyntaxKind.NeverKeyword,
  SyntaxKind.ObjectKeyword,
  SyntaxKind.StringKeyword,
  SyntaxKind.SymbolKeyword,
  SyntaxKind.UnknownKeyword,
  SyntaxKind.LiteralType,
]);

export const writesValuelessMember = (declaration: Node): boolean =>
  isInterfaceDeclaration(declaration) &&
  isDeclaredByLibrary(declaration.name.text) &&
  declaration.members.some((member) => {
    if (!isPropertySignatureDeclaration(member)) return false;
    let type: Node | undefined = member.type;
    while (type !== undefined && isParenthesizedTypeNode(type)) type = type.type;
    return type !== undefined && VALUELESS.has(type.kind);
  });
