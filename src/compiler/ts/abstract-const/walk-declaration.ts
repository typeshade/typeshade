import type {
  BindingElement,
  BindingName,
  Node,
  ParameterDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isBindingElement,
  isBlock,
  isCaseOrDefaultClause,
  isCatchClause,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isSourceFile,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { valueDeclaredIn } from '../declared-name.js';

export type WalkDeclaration = ParameterDeclaration | VariableDeclaration | BindingElement;

export function walkDeclarationOf(name: string, at: Node): WalkDeclaration | undefined {
  const inName = (d: VariableDeclaration | ParameterDeclaration): WalkDeclaration | undefined => {
    if (isIdentifier(d.name)) return d.name.text === name ? d : undefined;
    const find = (p: BindingName): BindingElement | undefined => {
      if (isIdentifier(p)) return undefined;
      for (const e of p.elements) {
        if (e.name === undefined) continue;
        if (isIdentifier(e.name)) {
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
  const fromList = (list: Node | undefined): WalkDeclaration | undefined => {
    if (list === undefined || !isVariableDeclarationList(list)) return undefined;
    for (const d of list.declarations) {
      const found = inName(d);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (isCodeSignature(n)) {
      for (const p of n.parameters) {
        const found = inName(p);
        if (found !== undefined) return found;
      }
    }
    if (isModuleBlock(n) || isModuleDeclaration(n)) {
      const value = valueDeclaredIn(n, name);
      if (value === undefined) continue;
      return isVariableDeclaration(value) || isBindingElement(value) ? value : undefined;
    }
    if (isBlock(n) || isSourceFile(n) || isCaseOrDefaultClause(n)) {
      for (const st of n.statements) {
        const d = isVariableStatement(st) ? fromList(st.declarationList) : undefined;
        if (d !== undefined) return d;
      }
    }
    if (isForStatement(n) || isForOfStatement(n) || isForInStatement(n)) {
      const d = fromList(n.initializer);
      if (d !== undefined) return d;
    }
    if (isCatchClause(n) && n.variableDeclaration !== undefined) {
      const d = inName(n.variableDeclaration);
      if (d !== undefined) return d;
    }
  }
  return undefined;
}
