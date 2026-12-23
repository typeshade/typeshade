import type {
  BindingElement,
  BindingName,
  Node,
  ParameterDeclaration,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBlock,
  isCaseClause,
  isDefaultClause,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isIdentifier,
  isSourceFile,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { isCodeSignature } from '../syntax/code-signature.js';

export type Decl = ParameterDeclaration | VariableDeclaration | BindingElement;
type Names = ReadonlyMap<string, Decl>;

const NAMES = fileRunTable<Map<Node, Names | undefined>>();

export function declaredIn(scope: Node, name: string, sourceFile: SourceFile): Decl | undefined {
  let scopes = NAMES.get(sourceFile);
  if (scopes === undefined) NAMES.set(sourceFile, (scopes = new Map()));
  if (!scopes.has(scope)) scopes.set(scope, namesOf(scope));
  return scopes.get(scope)?.get(name);
}

function namesOf(scope: Node): Names | undefined {
  const declared = declarationsOf(scope);
  if (declared.length === 0) return undefined;
  const names = new Map<string, Decl>();
  const add = (d: Decl, name: BindingName): void => {
    if (isIdentifier(name)) {
      if (!names.has(name.text)) names.set(name.text, d);
      return;
    }
    for (const element of name.elements) if (element.name !== undefined) add(element, element.name);
  };
  for (const d of declared) add(d, d.name);
  return names;
}

function declarationsOf(scope: Node): readonly (ParameterDeclaration | VariableDeclaration)[] {
  if (isBlock(scope) || isSourceFile(scope) || isCaseClause(scope) || isDefaultClause(scope))
    return scope.statements.flatMap((st) =>
      isVariableStatement(st) ? [...st.declarationList.declarations] : [],
    );
  if (isForStatement(scope) || isForOfStatement(scope) || isForInStatement(scope))
    return scope.initializer !== undefined && isVariableDeclarationList(scope.initializer)
      ? scope.initializer.declarations
      : [];
  return isCodeSignature(scope) ? scope.parameters : [];
}
