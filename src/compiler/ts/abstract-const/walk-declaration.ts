import ts from 'typescript';
import { valueDeclaredIn } from '../declared-name.js';

export type WalkDeclaration = ts.ParameterDeclaration | ts.VariableDeclaration | ts.BindingElement;

export function walkDeclarationOf(name: string, at: ts.Node): WalkDeclaration | undefined {
  const inName = (
    d: ts.VariableDeclaration | ts.ParameterDeclaration,
  ): WalkDeclaration | undefined => {
    if (ts.isIdentifier(d.name)) return d.name.text === name ? d : undefined;
    const find = (p: ts.BindingName): ts.BindingElement | undefined => {
      if (ts.isIdentifier(p)) return undefined;
      for (const e of p.elements) {
        if (ts.isOmittedExpression(e)) continue;
        if (ts.isIdentifier(e.name)) {
          if (e.name.text === name) return e;
        } else {
          const inner = find(e.name);
          if (inner !== undefined) return inner;
        }
      }
      return undefined;
    };
    return find(d.name);
  };
  const fromList = (list: ts.Node | undefined): WalkDeclaration | undefined => {
    if (list === undefined || !ts.isVariableDeclarationList(list)) return undefined;
    for (const d of list.declarations) {
      const found = inName(d);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) {
      for (const p of n.parameters) {
        const found = inName(p);
        if (found !== undefined) return found;
      }
    }
    if (ts.isModuleBlock(n) || ts.isModuleDeclaration(n)) {
      const value = valueDeclaredIn(n, name);
      if (value === undefined) continue;
      return ts.isVariableDeclaration(value) || ts.isBindingElement(value) ? value : undefined;
    }
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isCaseOrDefaultClause(n)) {
      for (const st of n.statements) {
        const d = ts.isVariableStatement(st) ? fromList(st.declarationList) : undefined;
        if (d !== undefined) return d;
      }
    }
    if (ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) {
      const d = fromList(n.initializer);
      if (d !== undefined) return d;
    }
    if (ts.isCatchClause(n) && n.variableDeclaration !== undefined) {
      const d = inName(n.variableDeclaration);
      if (d !== undefined) return d;
    }
  }
  return undefined;
}
