import type {
  BindingName,
  Node,
  ParameterDeclaration,
  Statement,
  VariableDeclaration,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isBlock,
  isCaseBlock,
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
import { valueDeclaredIn } from '../declared-name.js';
import { isCodeSignature } from '../syntax/code-signature.js';

type Declared = ParameterDeclaration | VariableDeclaration;

function bindsName(pattern: BindingName, name: string): boolean {
  if (isIdentifier(pattern)) return pattern.text === name;
  return pattern.elements.some((el) => el.name !== undefined && bindsName(el.name, name));
}

function inStatements(
  statements: readonly Statement[],
  name: string,
  before: number,
): Declared | 'pattern' | undefined {
  for (const st of statements) {
    if (st.pos >= before) break;
    if (!isVariableStatement(st)) continue;
    const found = inList(st.declarationList, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function inList(list: VariableDeclarationList, name: string): Declared | 'pattern' | undefined {
  for (const d of list.declarations) {
    if (isIdentifier(d.name) && d.name.text === name) return d;
    if (!isIdentifier(d.name) && bindsName(d.name, name)) return 'pattern';
  }
  return undefined;
}

function inParameters(
  parameters: readonly ParameterDeclaration[],
  name: string,
): Declared | 'pattern' | undefined {
  for (const p of parameters) {
    if (isIdentifier(p.name) && p.name.text === name) return p;
    if (!isIdentifier(p.name) && bindsName(p.name, name)) return 'pattern';
  }
  return undefined;
}

export function declaredAt(
  n: Node,
  name: string,
  before: number,
): Declared | 'pattern' | undefined {
  if (isCodeSignature(n)) return inParameters(n.parameters, name);
  if (isBlock(n) || isSourceFile(n)) return inStatements(n.statements, name, before);
  if (isModuleBlock(n) || isModuleDeclaration(n)) {
    const value = valueDeclaredIn(n, name);
    if (value === undefined) return undefined;
    return isVariableDeclaration(value) ? value : 'pattern';
  }
  if (isCaseBlock(n)) {
    for (const clause of n.clauses) {
      const found = inStatements(clause.statements, name, before);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (
    (isForStatement(n) || isForOfStatement(n) || isForInStatement(n)) &&
    n.initializer !== undefined &&
    isVariableDeclarationList(n.initializer)
  ) {
    const found = inList(n.initializer, name);
    return found !== undefined && found !== 'pattern' && found.type === undefined
      ? 'pattern'
      : found;
  }
  if (isCatchClause(n) && n.variableDeclaration !== undefined) {
    const d = n.variableDeclaration;
    if (isIdentifier(d.name) && d.name.text === name) return d;
    return !isIdentifier(d.name) && bindsName(d.name, name) ? 'pattern' : undefined;
  }
  return undefined;
}

export function declarationOf(name: string, at: Node): Declared | undefined {
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    const found = declaredAt(n, name, at.pos);
    if (found !== undefined) return found === 'pattern' ? undefined : found;
  }
  return undefined;
}
