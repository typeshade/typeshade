import ts from 'typescript';
import { valueDeclaredIn } from '../declared-name.js';

type Declared = ts.ParameterDeclaration | ts.VariableDeclaration;

function bindsName(pattern: ts.BindingName, name: string): boolean {
  if (ts.isIdentifier(pattern)) return pattern.text === name;
  return pattern.elements.some((el) => !ts.isOmittedExpression(el) && bindsName(el.name, name));
}

function inStatements(
  statements: readonly ts.Statement[],
  name: string,
  before: number,
): Declared | 'pattern' | undefined {
  for (const st of statements) {
    if (st.pos >= before) break;
    if (!ts.isVariableStatement(st)) continue;
    const found = inList(st.declarationList, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function inList(list: ts.VariableDeclarationList, name: string): Declared | 'pattern' | undefined {
  for (const d of list.declarations) {
    if (ts.isIdentifier(d.name) && d.name.text === name) return d;
    if (!ts.isIdentifier(d.name) && bindsName(d.name, name)) return 'pattern';
  }
  return undefined;
}

function inParameters(
  parameters: readonly ts.ParameterDeclaration[],
  name: string,
): Declared | 'pattern' | undefined {
  for (const p of parameters) {
    if (ts.isIdentifier(p.name) && p.name.text === name) return p;
    if (!ts.isIdentifier(p.name) && bindsName(p.name, name)) return 'pattern';
  }
  return undefined;
}

export function declaredAt(
  n: ts.Node,
  name: string,
  before: number,
): Declared | 'pattern' | undefined {
  if (ts.isFunctionLike(n)) return inParameters(n.parameters, name);
  if (ts.isBlock(n) || ts.isSourceFile(n)) return inStatements(n.statements, name, before);
  if (ts.isModuleBlock(n) || ts.isModuleDeclaration(n)) {
    const value = valueDeclaredIn(n, name);
    if (value === undefined) return undefined;
    return ts.isVariableDeclaration(value) ? value : 'pattern';
  }
  if (ts.isCaseBlock(n)) {
    for (const clause of n.clauses) {
      const found = inStatements(clause.statements, name, before);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (
    (ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) &&
    n.initializer !== undefined &&
    ts.isVariableDeclarationList(n.initializer)
  ) {
    const found = inList(n.initializer, name);
    return found !== undefined && found !== 'pattern' && found.type === undefined
      ? 'pattern'
      : found;
  }
  if (ts.isCatchClause(n) && n.variableDeclaration !== undefined) {
    const d = n.variableDeclaration;
    if (ts.isIdentifier(d.name) && d.name.text === name) return d;
    return !ts.isIdentifier(d.name) && bindsName(d.name, name) ? 'pattern' : undefined;
  }
  return undefined;
}

export function declarationOf(name: string, at: ts.Node): Declared | undefined {
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    const found = declaredAt(n, name, at.pos);
    if (found !== undefined) return found === 'pattern' ? undefined : found;
  }
  return undefined;
}
