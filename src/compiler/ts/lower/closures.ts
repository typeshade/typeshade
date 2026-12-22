import ts from 'typescript';
import { stageDeclarationOfFunction } from '../stage-call.js';

export type LocalFunctionLike = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;

export interface CapturedName {
  readonly decl: ts.Node;
  readonly name: string;
}

export interface ClosureUse {
  readonly captures: readonly CapturedName[];
  readonly calls: ReadonlySet<ts.Node>;
  readonly usesThis: boolean;
}

function binderOf(pattern: ts.BindingName, name: string): ts.Node | undefined {
  if (ts.isIdentifier(pattern)) return pattern.text === name ? pattern : undefined;
  for (const el of pattern.elements) {
    if (ts.isOmittedExpression(el)) continue;
    const hit = binderOf(el.name, name);
    if (hit !== undefined) return ts.isIdentifier(el.name) ? el : hit;
  }
  return undefined;
}

export function declaringNode(decl: ts.VariableDeclaration, name: string): ts.Node {
  if (ts.isIdentifier(decl.name)) return decl;
  const hit = binderOf(decl.name, name);
  return hit ?? decl;
}

function declaredIn(statements: readonly ts.Statement[], name: string): ts.Node | undefined {
  for (const st of statements) {
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const hit = binderOf(d.name, name);
        if (hit !== undefined) return ts.isIdentifier(d.name) ? d : hit;
      }
    } else if (
      (ts.isFunctionDeclaration(st) ||
        ts.isClassDeclaration(st) ||
        ts.isEnumDeclaration(st) ||
        ts.isModuleDeclaration(st)) &&
      st.name !== undefined &&
      ts.isIdentifier(st.name) &&
      st.name.text === name
    ) {
      return st;
    }
  }
  return undefined;
}

export function declarationOf(id: ts.Identifier): ts.Node | undefined {
  const name = id.text;
  for (let at: ts.Node | undefined = id.parent; at !== undefined; at = at.parent) {
    if (ts.isFunctionLike(at)) {
      for (const p of at.parameters) {
        const hit = binderOf(p.name, name);
        if (hit !== undefined) return ts.isIdentifier(p.name) ? p : hit;
      }
      if (ts.isFunctionExpression(at) && at.name?.text === name) return at;
    }
    if (ts.isBlock(at) || ts.isSourceFile(at) || ts.isModuleBlock(at)) {
      const hit = declaredIn(at.statements, name);
      if (hit !== undefined) return hit;
    }
    if (ts.isCaseBlock(at)) {
      for (const clause of at.clauses) {
        const hit = declaredIn(clause.statements, name);
        if (hit !== undefined) return hit;
      }
    }
    if (
      (ts.isForStatement(at) || ts.isForOfStatement(at) || ts.isForInStatement(at)) &&
      at.initializer !== undefined &&
      ts.isVariableDeclarationList(at.initializer)
    ) {
      for (const d of at.initializer.declarations) {
        const hit = binderOf(d.name, name);
        if (hit !== undefined) return ts.isIdentifier(d.name) ? d : hit;
      }
    }
    if (ts.isCatchClause(at) && at.variableDeclaration !== undefined) {
      const hit = binderOf(at.variableDeclaration.name, name);
      if (hit !== undefined) return at.variableDeclaration;
    }
  }
  return undefined;
}

export function importsName(sourceFile: ts.SourceFile, name: string): boolean {
  return sourceFile.statements.some((st) => {
    const bindings = ts.isImportDeclaration(st) ? st.importClause?.namedBindings : undefined;
    return (
      bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      bindings.elements.some((el) => el.name.text === name)
    );
  });
}

export function functionAround(node: ts.Node): ts.SignatureDeclaration | undefined {
  for (let at = node.parent; at !== undefined; at = at.parent) {
    if (ts.isFunctionLike(at)) return stageDeclarationOfFunction(at) ?? at;
    if (ts.isSourceFile(at) || ts.isModuleBlock(at) || ts.isClassLike(at)) return undefined;
  }
  return undefined;
}

const within = (outer: ts.Node, inner: ts.Node): boolean =>
  inner.pos >= outer.pos && inner.end <= outer.end;

function isValueRead(id: ts.Identifier): boolean {
  const p = id.parent;
  if (ts.isPropertyAccessExpression(p) && p.name === id) return false;
  if (ts.isQualifiedName(p)) return false;
  if (
    (ts.isVariableDeclaration(p) ||
      ts.isParameter(p) ||
      ts.isFunctionDeclaration(p) ||
      ts.isFunctionExpression(p) ||
      ts.isClassDeclaration(p) ||
      ts.isBindingElement(p) ||
      ts.isPropertyAssignment(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isEnumMember(p) ||
      ts.isPropertySignature(p) ||
      ts.isMethodSignature(p)) &&
    p.name === id
  ) {
    return false;
  }
  if (ts.isBindingElement(p) && p.propertyName === id) return false;
  if (ts.isLabeledStatement(p) || ts.isBreakOrContinueStatement(p)) return false;
  return true;
}

export function closureUse(
  fn: LocalFunctionLike,
  isLocalFunction: (decl: ts.Node) => boolean,
): ClosureUse {
  const captures: CapturedName[] = [];
  const seen = new Set<ts.Node>();
  const calls = new Set<ts.Node>();
  let usesThis = false;
  const walk = (n: ts.Node, thisIsOurs: boolean): void => {
    if (ts.isTypeNode(n)) return;
    if (n.kind === ts.SyntaxKind.ThisKeyword) {
      if (thisIsOurs) usesThis = true;
      return;
    }
    if (ts.isIdentifier(n)) {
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
    const ours =
      ts.isFunctionLike(n) && n !== fn ? thisIsOurs && ts.isArrowFunction(n) : thisIsOurs;
    ts.forEachChild(n, (c) => walk(c, ours));
  };
  const own = ts.isArrowFunction(fn);
  for (const p of fn.parameters) walk(p, own);
  if (fn.body !== undefined) walk(fn.body, own);
  return { captures, calls, usesThis };
}

export const readsByName = (fn: LocalFunctionLike | ts.MethodDeclaration, decl: unknown): boolean =>
  closureUse(fn as LocalFunctionLike, () => false).captures.some((c) => c.decl === decl);

const isStatic = (node: ts.Node): boolean =>
  ts.canHaveModifiers(node) &&
  ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) === true;

export const isThisOwner = (node: ts.Node): boolean =>
  ts.isMethodDeclaration(node) ||
  ts.isAccessor(node) ||
  ts.isConstructorDeclaration(node) ||
  ts.isPropertyDeclaration(node);

const writtenMember = (member: ts.Node): ts.Node => {
  const written = ts.isMethodDeclaration(member) ? member.name.parent : member;
  return written !== undefined && ts.isPropertyDeclaration(written) ? written : member;
};

export function thisOwnerOf(node: ts.Node | undefined): ts.Node | undefined {
  for (let at = node; at !== undefined; at = at.parent) {
    if (isThisOwner(at)) return isStatic(at) ? undefined : writtenMember(at);
    if (ts.isArrowFunction(at)) continue;
    if (ts.isFunctionExpression(at) && ts.isPropertyDeclaration(at.parent)) continue;
    if (ts.isFunctionLike(at) || ts.isClassLike(at) || ts.isSourceFile(at)) return undefined;
  }
  return undefined;
}
