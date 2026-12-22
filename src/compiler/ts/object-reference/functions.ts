// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';

type Path = readonly string[];
type Found = ts.FunctionDeclaration | 'another' | undefined;

export function fileFunction(call: ts.CallExpression): ts.FunctionDeclaration | undefined {
  return functionAt(call.expression);
}

export function functionAt(name: ts.Expression): ts.FunctionDeclaration | undefined {
  const path = pathOf(name);
  if (path === undefined) return undefined;
  for (let scope: ts.Node | undefined = name.parent; scope !== undefined; scope = scope.parent) {
    if (ts.isSourceFile(scope) || ts.isModuleBlock(scope)) {
      const found = functionIn(mergedWith(scope), path);
      if (found !== undefined) return found === 'another' ? undefined : found;
    } else if (declaresIn(scope, path[0]!)) return undefined;
  }
  return undefined;
}

function pathOf(name: ts.Expression): Path | undefined {
  const path: string[] = [];
  let at = name;
  while (ts.isPropertyAccessExpression(at)) {
    path.unshift(at.name.text);
    at = at.expression;
  }
  return ts.isIdentifier(at) ? [at.text, ...path] : undefined;
}

function functionIn(blocks: readonly Statements[], path: Path): Found {
  const [first, ...rest] = path;
  const statements = blocks.flatMap((b) => b.statements);
  if (rest.length === 0) {
    const fn = statements.find(
      (st): st is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(st) && st.name?.text === first && st.body !== undefined,
    );
    if (fn !== undefined) return fn;
  } else {
    const inner = blocksNamed(statements, first!);
    if (inner.length > 0) return functionIn(inner, rest) ?? 'another';
  }
  return statements.some((st) => declares(st, first!)) ? 'another' : undefined;
}

type Statements = ts.SourceFile | ts.ModuleBlock;

function blocksNamed(statements: readonly ts.Statement[], name: string): readonly ts.ModuleBlock[] {
  return statements.flatMap((st) => {
    if (!ts.isModuleDeclaration(st) || st.name.text !== name) return [];
    let body = st.body;
    while (body !== undefined && ts.isModuleDeclaration(body)) body = body.body;
    return body !== undefined && ts.isModuleBlock(body) ? [body] : [];
  });
}

function mergedWith(scope: Statements): readonly Statements[] {
  if (ts.isSourceFile(scope)) return [scope];
  let named: ts.Node = scope.parent;
  while (ts.isModuleDeclaration(named.parent)) named = named.parent;
  const outer = named.parent;
  if (!ts.isModuleDeclaration(named) || !(ts.isSourceFile(outer) || ts.isModuleBlock(outer)))
    return [scope];
  return blocksNamed(
    mergedWith(outer).flatMap((b) => b.statements),
    named.name.text,
  );
}

const named = (n: ts.BindingName, name: string): boolean =>
  ts.isIdentifier(n)
    ? n.text === name
    : n.elements.some((el) => !ts.isOmittedExpression(el) && named(el.name, name));

const listDeclares = (list: ts.VariableDeclarationList, name: string): boolean =>
  list.declarations.some((d) => named(d.name, name));

function declares(st: ts.Statement, name: string): boolean {
  if (ts.isVariableStatement(st)) return listDeclares(st.declarationList, name);
  return (
    (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) &&
    st.name?.text === name
  );
}

function declaresIn(scope: ts.Node, name: string): boolean {
  if (ts.isBlock(scope) || ts.isCaseClause(scope) || ts.isDefaultClause(scope))
    return scope.statements.some((st) => declares(st, name));
  if (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope))
    return (
      scope.initializer !== undefined &&
      ts.isVariableDeclarationList(scope.initializer) &&
      listDeclares(scope.initializer, name)
    );
  return ts.isFunctionLike(scope) && scope.parameters.some((q) => named(q.name, name));
}
