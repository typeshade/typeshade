// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type {
  BindingName,
  CallExpression,
  Expression,
  FunctionDeclaration,
  ModuleBlock,
  Node,
  SourceFile,
  Statement,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isBlock,
  isCaseClause,
  isClassDeclaration,
  isDefaultClause,
  isEnumDeclaration,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isSourceFile,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
type Path = readonly string[];
type Found = FunctionDeclaration | 'another' | undefined;

export function fileFunction(call: CallExpression): FunctionDeclaration | undefined {
  return functionAt(call.expression);
}

export function functionAt(name: Expression): FunctionDeclaration | undefined {
  const path = pathOf(name);
  if (path === undefined) return undefined;
  for (let scope: Node | undefined = name.parent; scope !== undefined; scope = scope.parent) {
    if (isSourceFile(scope) || isModuleBlock(scope)) {
      const found = functionIn(mergedWith(scope), path);
      if (found !== undefined) return found === 'another' ? undefined : found;
    } else if (declaresIn(scope, path[0]!)) return undefined;
  }
  return undefined;
}

function pathOf(name: Expression): Path | undefined {
  const path: string[] = [];
  let at = name;
  while (isPropertyAccessExpression(at)) {
    path.unshift(at.name.text);
    at = at.expression;
  }
  return isIdentifier(at) ? [at.text, ...path] : undefined;
}

function functionIn(blocks: readonly Statements[], path: Path): Found {
  const [first, ...rest] = path;
  const statements = blocks.flatMap((b) => b.statements);
  if (rest.length === 0) {
    const fn = statements.find(
      (st): st is FunctionDeclaration =>
        isFunctionDeclaration(st) && st.name?.text === first && st.body !== undefined,
    );
    if (fn !== undefined) return fn;
  } else {
    const inner = blocksNamed(statements, first!);
    if (inner.length > 0) return functionIn(inner, rest) ?? 'another';
  }
  return statements.some((st) => declares(st, first!)) ? 'another' : undefined;
}

type Statements = SourceFile | ModuleBlock;

function blocksNamed(statements: readonly Statement[], name: string): readonly ModuleBlock[] {
  return statements.flatMap((st) => {
    if (!isModuleDeclaration(st) || st.name.text !== name) return [];
    let body = st.body;
    while (body !== undefined && isModuleDeclaration(body)) body = body.body;
    return body !== undefined && isModuleBlock(body) ? [body] : [];
  });
}

function mergedWith(scope: Statements): readonly Statements[] {
  if (isSourceFile(scope)) return [scope];
  let named: Node = scope.parent;
  while (isModuleDeclaration(named.parent)) named = named.parent;
  const outer = named.parent;
  if (!isModuleDeclaration(named) || !(isSourceFile(outer) || isModuleBlock(outer))) return [scope];
  return blocksNamed(
    mergedWith(outer).flatMap((b) => b.statements),
    named.name.text,
  );
}

const named = (n: BindingName | undefined, name: string): boolean =>
  n !== undefined &&
  (isIdentifier(n) ? n.text === name : n.elements.some((el) => named(el.name, name)));

const listDeclares = (list: VariableDeclarationList, name: string): boolean =>
  list.declarations.some((d) => named(d.name, name));

function declares(st: Statement, name: string): boolean {
  if (isVariableStatement(st)) return listDeclares(st.declarationList, name);
  return (
    (isFunctionDeclaration(st) || isClassDeclaration(st) || isEnumDeclaration(st)) &&
    st.name?.text === name
  );
}

function declaresIn(scope: Node, name: string): boolean {
  if (isBlock(scope) || isCaseClause(scope) || isDefaultClause(scope))
    return scope.statements.some((st) => declares(st, name));
  if (isForStatement(scope) || isForOfStatement(scope) || isForInStatement(scope))
    return (
      scope.initializer !== undefined &&
      isVariableDeclarationList(scope.initializer) &&
      listDeclares(scope.initializer, name)
    );
  return isCodeSignature(scope) && scope.parameters.some((q) => named(q.name, name));
}
