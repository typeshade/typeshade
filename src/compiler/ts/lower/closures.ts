import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  BindingName,
  EnumDeclaration,
  EnumMember,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  MethodDeclaration,
  Node,
  ParameterDeclaration,
  SignatureDeclaration,
  SourceFile,
  Statement,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBindingElement,
  isBlock,
  isBreakOrContinueStatement,
  isCaseBlock,
  isCatchClause,
  isClassDeclaration,
  isClassLikeDeclaration,
  isEnumDeclaration,
  isEnumMember,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isImportDeclaration,
  isLabeledStatement,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNamedImports,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isQualifiedName,
  isSourceFile,
  isTypeNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { valueDeclaredIn } from '../declared-name.js';
import { variableOfOwnName } from '../syntax/own-name.js';
import { isCodeSignature } from '../syntax/code-signature.js';

export type LocalFunctionLike = ArrowFunction | FunctionExpression | FunctionDeclaration;

export interface CapturedName {
  readonly decl: Node;
  readonly name: string;
}

export interface ClosureUse {
  readonly captures: readonly CapturedName[];
  readonly calls: ReadonlySet<Node>;
  readonly usesThis: boolean;
}

function binderOf(pattern: BindingName, name: string): Node | undefined {
  if (isIdentifier(pattern)) return pattern.text === name ? pattern : undefined;
  for (const el of pattern.elements) {
    if (el.name === undefined) continue;
    const hit = binderOf(el.name, name);
    if (hit !== undefined) return isIdentifier(el.name) ? el : hit;
  }
  return undefined;
}

export function declaringNode(
  decl: VariableDeclaration | ParameterDeclaration,
  name: string,
): Node {
  if (isIdentifier(decl.name)) return decl;
  const hit = binderOf(decl.name, name);
  return hit ?? decl;
}

export function declaredIn(statements: readonly Statement[], name: string): Node | undefined {
  for (const st of statements) {
    if (isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const hit = binderOf(d.name, name);
        if (hit !== undefined) return isIdentifier(d.name) ? d : hit;
      }
    } else if (
      (isFunctionDeclaration(st) ||
        isClassDeclaration(st) ||
        isEnumDeclaration(st) ||
        isModuleDeclaration(st)) &&
      st.name !== undefined &&
      isIdentifier(st.name) &&
      st.name.text === name
    ) {
      return st;
    }
  }
  return undefined;
}

export function enumMemberNamed(owner: EnumDeclaration, name: string): EnumMember | undefined {
  const home = owner.parent;
  const beside: readonly Node[] =
    isSourceFile(home) || isModuleBlock(home) ? home.statements : [owner];
  return beside
    .filter((d): d is EnumDeclaration => isEnumDeclaration(d) && d.name.text === owner.name.text)
    .flatMap((d) => d.members)
    .find((m) => isIdentifier(m.name) && m.name.text === name);
}

export const declarationOf = (id: Identifier): Node | undefined => declarationNamed(id.text, id);

export function declarationNamed(name: string, site: Node): Node | undefined {
  for (let at: Node | undefined = site.parent; at !== undefined; at = at.parent) {
    if (isCodeSignature(at)) {
      for (const p of at.parameters) {
        const hit = binderOf(p.name, name);
        if (hit !== undefined) return isIdentifier(p.name) ? p : hit;
      }
      if (isFunctionExpression(at) && at.name?.text === name) return at;
    }
    if (isEnumDeclaration(at)) {
      const hit = enumMemberNamed(at, name);
      if (hit !== undefined) return hit;
    }
    if (isBlock(at) || isSourceFile(at) || isModuleBlock(at) || isModuleDeclaration(at)) {
      const hit = isBlock(at) ? declaredIn(at.statements, name) : valueDeclaredIn(at, name);
      if (hit !== undefined) return hit;
    }
    if (isCaseBlock(at)) {
      for (const clause of at.clauses) {
        const hit = declaredIn(clause.statements, name);
        if (hit !== undefined) return hit;
      }
    }
    if (
      (isForStatement(at) || isForOfStatement(at) || isForInStatement(at)) &&
      at.initializer !== undefined &&
      isVariableDeclarationList(at.initializer)
    ) {
      for (const d of at.initializer.declarations) {
        const hit = binderOf(d.name, name);
        if (hit !== undefined) return isIdentifier(d.name) ? d : hit;
      }
    }
    if (isCatchClause(at) && at.variableDeclaration !== undefined) {
      const hit = binderOf(at.variableDeclaration.name, name);
      if (hit !== undefined) return at.variableDeclaration;
    }
  }
  return undefined;
}

export function variableRead(id: Identifier): Node | undefined {
  const decl = declarationOf(id);
  return decl !== undefined && isFunctionExpression(decl)
    ? (variableOfOwnName(decl) ?? decl)
    : decl;
}

export function readsAnExpressionName(id: Identifier): boolean {
  const decl = variableRead(id);
  return decl !== undefined && isFunctionExpression(decl);
}

export function importsName(sourceFile: SourceFile, name: string): boolean {
  return sourceFile.statements.some((st) => {
    const bindings = isImportDeclaration(st) ? st.importClause?.namedBindings : undefined;
    return (
      bindings !== undefined &&
      isNamedImports(bindings) &&
      bindings.elements.some((el) => el.name.text === name)
    );
  });
}

export function functionAround(node: Node): SignatureDeclaration | undefined {
  for (let at = node.parent; at !== undefined; at = at.parent) {
    if (isCodeSignature(at)) return at;
    if (isSourceFile(at) || isModuleBlock(at) || isClassLikeDeclaration(at)) return undefined;
  }
  return undefined;
}

const within = (outer: Node, inner: Node): boolean =>
  inner.pos >= outer.pos && inner.end <= outer.end;

export function isValueRead(id: Identifier): boolean {
  const p = id.parent;
  if (isPropertyAccessExpression(p) && p.name === id) return false;
  if (isQualifiedName(p)) return false;
  if (
    (isVariableDeclaration(p) ||
      isParameterDeclaration(p) ||
      isFunctionDeclaration(p) ||
      isFunctionExpression(p) ||
      isClassDeclaration(p) ||
      isBindingElement(p) ||
      isPropertyAssignment(p) ||
      isPropertyDeclaration(p) ||
      isMethodDeclaration(p) ||
      isEnumMember(p) ||
      isPropertySignatureDeclaration(p) ||
      isMethodSignatureDeclaration(p)) &&
    p.name === id
  ) {
    return false;
  }
  if (isBindingElement(p) && p.propertyName === id) return false;
  if (isLabeledStatement(p) || isBreakOrContinueStatement(p)) return false;
  return true;
}

export function closureUse(
  fn: LocalFunctionLike,
  isLocalFunction: (decl: Node) => boolean,
): ClosureUse {
  const roots = [...fn.parameters, ...(fn.body === undefined ? [] : [fn.body])];
  return useWithin(fn, roots, isArrowFunction(fn), isLocalFunction);
}

export const readsUse = (
  site: Node,
  reads: readonly Node[],
  isLocalFunction: (decl: Node) => boolean,
): ClosureUse => useWithin(site, reads, true, isLocalFunction);

function useWithin(
  fn: Node,
  roots: readonly Node[],
  own: boolean,
  isLocalFunction: (decl: Node) => boolean,
): ClosureUse {
  const captures: CapturedName[] = [];
  const seen = new Set<Node>();
  const calls = new Set<Node>();
  let usesThis = false;
  const walk = (n: Node, thisIsOurs: boolean): void => {
    if (isTypeNode(n)) return;
    if (n.kind === SyntaxKind.ThisKeyword) {
      if (thisIsOurs) usesThis = true;
      return;
    }
    if (isIdentifier(n)) {
      if (!isValueRead(n)) return;
      const decl = declarationOf(n);
      if (decl === undefined || within(fn, decl)) return;
      if (functionAround(decl) === undefined) return;
      if (isLocalFunction(decl)) {
        calls.add(decl);
        return;
      }
      if (!seen.has(decl)) {
        seen.add(decl);
        captures.push({ decl, name: n.text });
      }
      return;
    }
    // Why: a function inside this one has its own `this` unless it is an arrow, whose `this` is ours.
    const ours = isFunctionLike(n) && n !== fn ? thisIsOurs && isArrowFunction(n) : thisIsOurs;
    n.forEachChild((c) => walk(c, ours));
  };
  for (const root of roots) walk(root, own);
  return { captures, calls, usesThis };
}

export const readsByName = (fn: LocalFunctionLike | MethodDeclaration, decl: unknown): boolean =>
  closureUse(fn as LocalFunctionLike, () => false).captures.some((c) => c.decl === decl);
