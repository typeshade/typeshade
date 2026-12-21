// Implements: Rule 12.4 (docs/language-design.md; traced in reqs/).
import { ts } from './api/index.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { refusalWithin } from './semantic.js';

interface Range {
  readonly start: number;
  readonly end: number;
}

const rangeOf = (node: ts.Node, sourceFile: ts.SourceFile): Range => ({
  start: node.getStart(sourceFile),
  end: node.getEnd(),
});

function binds(pattern: ts.BindingName, name: string): boolean {
  if (ts.isIdentifier(pattern)) return pattern.text === name;
  return pattern.elements.some((e) => !ts.isOmittedExpression(e) && binds(e.name, name));
}

function declaringStatement(
  statements: readonly ts.Statement[],
  name: string,
  before?: number,
): ts.Statement | undefined {
  for (const s of statements) {
    if (ts.isFunctionDeclaration(s) && s.name?.text === name) return s;
    if (before !== undefined && s.getEnd() > before) continue;
    if (ts.isClassDeclaration(s) && s.name?.text === name) return s;
    if (ts.isEnumDeclaration(s) && s.name.text === name) return s;
    if (!ts.isVariableStatement(s)) continue;
    if (s.declarationList.declarations.some((d) => binds(d.name, name))) return s;
  }
  return undefined;
}

function declaringList(
  list: ts.ForInitializer | undefined,
  name: string,
): ts.VariableDeclarationList | undefined {
  if (list === undefined || !ts.isVariableDeclarationList(list)) return undefined;
  return list.declarations.some((d) => binds(d.name, name)) ? list : undefined;
}

function declaringVar(body: ts.Node, name: string): ts.VariableStatement | undefined {
  let found: ts.VariableStatement | undefined;
  const visit = (node: ts.Node): void => {
    if (found !== undefined || ts.isFunctionLike(node) || ts.isClassLike(node)) return;
    if (
      ts.isVariableStatement(node) &&
      (node.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0 &&
      node.declarationList.declarations.some((d) => binds(d.name, name))
    ) {
      found = node;
      return;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(body, visit);
  return found;
}

function declaringClassOrImport(
  statements: readonly ts.Statement[],
  name: string,
): ts.Node | undefined {
  for (const s of statements) {
    if (ts.isClassDeclaration(s) && s.name?.text === name) return s;
    const bindings = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : undefined;
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
    if (bindings.elements.some((el) => el.name.text === name)) return s;
  }
  return undefined;
}

function visibleDeclaration(
  use: ts.Node,
  name: string,
  sourceFile: ts.SourceFile,
): ts.Node | undefined {
  const at = use.getStart(sourceFile);
  for (let p: ts.Node | undefined = use.parent; p !== undefined; p = p.parent) {
    let found: ts.Node | undefined;
    if (ts.isBlock(p) || ts.isModuleBlock(p) || ts.isCaseClause(p) || ts.isDefaultClause(p)) {
      found =
        declaringStatement(p.statements, name, at) ?? declaringClassOrImport(p.statements, name);
    } else if (ts.isForStatement(p) || ts.isForOfStatement(p) || ts.isForInStatement(p)) {
      found = declaringList(p.initializer, name);
    } else if (ts.isFunctionLike(p)) {
      found =
        p.parameters.find((q) => binds(q.name, name)) ??
        ('body' in p && p.body !== undefined ? declaringVar(p.body, name) : undefined);
    } else if (ts.isSourceFile(p)) {
      found = declaringStatement(p.statements, name) ?? declaringClassOrImport(p.statements, name);
    }
    if (found !== undefined) return found;
  }
  return undefined;
}

const hasErrorWithin = (
  range: Range,
  sourceFile: ts.SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean =>
  diagnostics.some(
    (d) =>
      d.category === 'error' &&
      d.fileName === sourceFile.fileName &&
      d.start >= range.start &&
      d.start + d.length <= range.end,
  );

function namesRead(declaration: ts.Node): ts.Identifier[] {
  const initializers = ts.isVariableStatement(declaration)
    ? declaration.declarationList.declarations.map((d) => d.initializer)
    : ts.isVariableDeclarationList(declaration)
      ? declaration.declarations.map((d) => d.initializer)
      : ts.isParameter(declaration)
        ? [declaration.initializer]
        : ts.isClassDeclaration(declaration)
          ? (declaration.heritageClauses ?? []).flatMap((h) => h.types.map((t) => t.expression))
          : [];
  const out: ts.Identifier[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const isName =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node);
      if (!isName) out.push(node);
      return;
    }
    if (ts.isTypeNode(node)) return;
    ts.forEachChild(node, visit);
  };
  for (const initializer of initializers) if (initializer !== undefined) visit(initializer);
  return out;
}

function typeNames(node: ts.Node, out: string[] = []): string[] {
  if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) out.push(node.typeName.text);
  ts.forEachChild(node, (child) => void typeNames(child, out));
  return out;
}

function typesNamed(declaration: ts.Node): string[] {
  if (ts.isFunctionLike(declaration)) {
    return [...declaration.parameters.map((p) => p.type), declaration.type].flatMap((t) =>
      t === undefined ? [] : typeNames(t),
    );
  }
  return typeNames(declaration);
}

function typesHeld(declaration: ts.Statement): string[] {
  if (ts.isTypeAliasDeclaration(declaration)) return typeNames(declaration.type);
  const members: readonly ts.Node[] = ts.isInterfaceDeclaration(declaration)
    ? declaration.members.filter(ts.isPropertySignature)
    : ts.isClassDeclaration(declaration)
      ? declaration.members.filter(ts.isPropertyDeclaration)
      : [];
  return members.flatMap((m) => {
    const type = (m as ts.PropertySignature | ts.PropertyDeclaration).type;
    return type === undefined ? [] : typeNames(type);
  });
}

function typeRefused(
  name: string,
  sourceFile: ts.SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
  seen: Set<string> = new Set(),
): boolean {
  if (seen.has(name)) return false;
  seen.add(name);
  return sourceFile.statements.some(
    (s) =>
      (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isClassDeclaration(s)) &&
      s.name?.text === name &&
      (hasErrorWithin(rangeOf(s, sourceFile), sourceFile, diagnostics) ||
        typesHeld(s).some((n) => typeRefused(n, sourceFile, diagnostics, seen))),
  );
}

function refusedWithReason(
  declaration: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
  seen: Set<ts.Node> = new Set(),
): boolean {
  if (hasErrorWithin(rangeOf(declaration, sourceFile), sourceFile, diagnostics)) return true;
  if (refusalWithin(declaration)) return true;
  if (typesNamed(declaration).some((name) => typeRefused(name, sourceFile, diagnostics))) {
    return true;
  }
  seen.add(declaration);
  return namesRead(declaration).some((read) => {
    const source =
      namespaceMemberAt(read, sourceFile) ?? visibleDeclaration(read, read.text, sourceFile);
    return (
      source !== undefined &&
      !seen.has(source) &&
      refusedWithReason(source, sourceFile, diagnostics, seen)
    );
  });
}

function namespaceBodies(statements: readonly ts.Statement[], name: string): ts.Statement[][] {
  const out: ts.Statement[][] = [];
  for (const s of statements) {
    if (!ts.isModuleDeclaration(s) || !ts.isIdentifier(s.name) || s.name.text !== name) continue;
    if (s.body !== undefined && ts.isModuleBlock(s.body)) out.push([...s.body.statements]);
    else if (s.body !== undefined && ts.isModuleDeclaration(s.body)) out.push([s.body]);
  }
  return out;
}

function namespaceMemberAt(use: ts.Node, sourceFile: ts.SourceFile): ts.Statement | undefined {
  if (!ts.isIdentifier(use)) return undefined;
  let bodies = namespaceBodies(sourceFile.statements, use.text);
  for (let at: ts.Node = use; bodies.length > 0;) {
    const access = at.parent;
    if (!ts.isPropertyAccessExpression(access) || access.expression !== at) return undefined;
    const member = access.name.text;
    const inner = bodies.flatMap((b) => namespaceBodies(b, member));
    if (inner.length > 0) {
      bodies = inner;
      at = access;
      continue;
    }
    for (const b of bodies) {
      const found = declaringStatement(b, member);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  return undefined;
}

export function staticFieldRefused(
  owner: string,
  member: string,
  sourceFile: ts.SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  let found = false;
  const walk = (statements: readonly ts.Statement[], prefix: string): void => {
    for (const s of statements) {
      if (ts.isModuleDeclaration(s) && ts.isIdentifier(s.name)) {
        const inner = prefix === '' ? s.name.text : `${prefix}_${s.name.text}`;
        if (s.body !== undefined && ts.isModuleBlock(s.body)) walk(s.body.statements, inner);
        else if (s.body !== undefined && ts.isModuleDeclaration(s.body)) walk([s.body], inner);
        continue;
      }
      if (!ts.isClassDeclaration(s) || s.name === undefined) continue;
      if ((prefix === '' ? s.name.text : `${prefix}_${s.name.text}`) !== owner) continue;
      found ||= s.members.some(
        (m) =>
          ts.isPropertyDeclaration(m) &&
          m.name.getText(sourceFile) === member &&
          (ts.getModifiers(m)?.some((k) => k.kind === ts.SyntaxKind.StaticKeyword) ?? false) &&
          hasErrorWithin(rangeOf(m, sourceFile), sourceFile, diagnostics),
      );
    }
  };
  walk(sourceFile.statements, '');
  return found;
}

export function unknownNameAlreadyReported(
  use: ts.Node,
  name: string,
  sourceFile: ts.SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  if (hasErrorWithin(rangeOf(use, sourceFile), sourceFile, diagnostics)) return true;
  const member = namespaceMemberAt(use, sourceFile);
  if (member !== undefined && refusedWithReason(member, sourceFile, diagnostics)) return true;
  const declaration = visibleDeclaration(use, name, sourceFile);
  return declaration !== undefined && refusedWithReason(declaration, sourceFile, diagnostics);
}

export function variableRefused(
  decl: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  for (let at: ts.Node | undefined = decl; at !== undefined; at = at.parent) {
    if (
      ts.isVariableStatement(at) ||
      ts.isParameter(at) ||
      (ts.isVariableDeclarationList(at) && !ts.isVariableStatement(at.parent))
    )
      return refusedWithReason(at, sourceFile, diagnostics);
  }
  return false;
}
