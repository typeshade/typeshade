import type { BindingName, Node, NodeArray, TypeParameterDeclaration } from 'typescript/ast';
import {
  isBlock,
  isCaseOrDefaultClause,
  isCatchClause,
  isClassDeclaration,
  isClassExpression,
  isEnumDeclaration,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';

export function nameAt(name: string, at: Node, space: 'type' | 'value'): Node | null | undefined {
  const binds = (d: Node): boolean =>
    space === 'type'
      ? isClassDeclaration(d) ||
        isInterfaceDeclaration(d) ||
        isTypeAliasDeclaration(d) ||
        isEnumDeclaration(d) ||
        isModuleDeclaration(d)
      : isClassDeclaration(d) ||
        isFunctionDeclaration(d) ||
        isEnumDeclaration(d) ||
        isModuleDeclaration(d);
  const named = (d: Node): boolean => {
    const n = (d as { readonly name?: Node }).name;
    return n !== undefined && isIdentifier(n) && n.text === name;
  };
  const bindsIn = (b: BindingName): boolean =>
    isIdentifier(b)
      ? b.text === name
      : b.elements.some((e) => e.name !== undefined && bindsIn(e.name));
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (space === 'type') {
      const params = (n as { readonly typeParameters?: NodeArray<TypeParameterDeclaration> })
        .typeParameters;
      const tp = params?.find((p) => p.name.text === name);
      if (tp !== undefined) return tp;
    } else {
      if (isCodeSignature(n)) {
        for (const p of n.parameters) {
          if (bindsIn(p.name)) return p;
        }
      }
      if (isForStatement(n) || isForOfStatement(n) || isForInStatement(n)) {
        const list = n.initializer;
        if (list !== undefined && isVariableDeclarationList(list)) {
          const d = list.declarations.find((x) => bindsIn(x.name));
          if (d !== undefined) return d;
        }
      }
      if (isCatchClause(n) && n.variableDeclaration !== undefined) {
        if (bindsIn(n.variableDeclaration.name)) return n.variableDeclaration;
      }
    }
    if (isClassExpression(n) && named(n)) return n;
    if (isBlock(n) || isSourceFile(n) || isModuleBlock(n) || isCaseOrDefaultClause(n)) {
      const found: Node[] = [];
      for (const st of n.statements) {
        if (binds(st) && named(st)) found.push(st);
        if (space === 'value' && isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) {
            if (bindsIn(d.name)) found.push(d);
          }
        }
        if (isImportDeclaration(st)) found.push(st);
      }
      const own = found.filter((d) => !isImportDeclaration(d));
      if (own.length > 1) return null;
      if (own.length === 1) return own[0];
      if (found.length > 0) return null;
    }
  }
  return undefined;
}
