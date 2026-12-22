import ts from 'typescript';
import { declarationOf } from '../lower/closures.js';

type Statements = readonly ts.Statement[];

function declaresIn(statements: Statements, name: string): boolean {
  return statements.some((st) =>
    ts.isVariableStatement(st)
      ? st.declarationList.declarations.some((d) => ts.isIdentifier(d.name) && d.name.text === name)
      : (ts.isFunctionDeclaration(st) ||
          ts.isClassDeclaration(st) ||
          ts.isModuleDeclaration(st) ||
          ts.isEnumDeclaration(st)) &&
        st.name?.text === name,
  );
}

function namespaceBodies(scopes: readonly Statements[], name: string): readonly Statements[] {
  return scopes.flat().flatMap((st): readonly Statements[] => {
    if (!ts.isModuleDeclaration(st) || st.name.text !== name || st.body === undefined) return [];
    if (ts.isModuleBlock(st.body)) return [st.body.statements];
    return ts.isModuleDeclaration(st.body) ? [[st.body]] : [];
  });
}

function namespacePath(at: ts.Node): readonly string[] {
  const path: string[] = [];
  for (let n: ts.Node | undefined = at; n !== undefined; n = n.parent)
    if (ts.isModuleDeclaration(n)) path.unshift(n.name.text);
  return path;
}

function namespaceScopes(at: ts.Node, sourceFile: ts.SourceFile): readonly Statements[][] {
  const inward: Statements[][] = [];
  let scopes: readonly Statements[] = [sourceFile.statements];
  for (const name of namespacePath(at)) {
    scopes = namespaceBodies(scopes, name);
    inward.unshift([...scopes]);
  }
  return inward;
}

export function namespaceDeclares(id: ts.Identifier, sourceFile: ts.SourceFile): boolean {
  return namespaceScopes(id, sourceFile).some((scopes) =>
    scopes.some((statements) => declaresIn(statements, id.text)),
  );
}

function declaredInFunction(id: ts.Identifier): boolean {
  for (let at: ts.Node | undefined = declarationOf(id)?.parent; at !== undefined; at = at.parent) {
    if (ts.isSourceFile(at) || ts.isModuleBlock(at)) return false;
    if (ts.isBlock(at) || ts.isCaseBlock(at) || ts.isFunctionLike(at)) return true;
  }
  return false;
}

export function fileFunction(
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ts.FunctionDeclaration | undefined {
  const path: string[] = [];
  let root: ts.Expression = call.expression;
  while (ts.isPropertyAccessExpression(root)) {
    path.unshift(root.name.text);
    root = root.expression;
  }
  if (!ts.isIdentifier(root) || declaredInFunction(root)) return undefined;
  const first = root.text;
  let scopes = namespaceScopes(call, sourceFile).find((s) =>
    s.some((x) => declaresIn(x, first)),
  ) ?? [sourceFile.statements];
  const names = [first, ...path];
  const last = names.pop()!;
  for (const name of names) scopes = [...namespaceBodies(scopes, name)];
  return scopes
    .flat()
    .find(
      (st): st is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(st) && st.name?.text === last && st.body !== undefined,
    );
}
