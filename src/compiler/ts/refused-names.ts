// Implements: Rule 12.4 (docs/language-design.md; traced in reqs/).
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  BindingName,
  ForInitializer,
  Identifier,
  Node,
  PropertyDeclaration,
  PropertySignatureDeclaration,
  SourceFile,
  Statement,
  VariableDeclarationList,
  VariableStatement,
} from 'typescript/ast';
import {
  isBlock,
  isCaseClause,
  isClassDeclaration,
  isClassLikeDeclaration,
  isDefaultClause,
  isEnumDeclaration,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNamedImports,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeNode,
  isTypeReferenceNode,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { refusalWithin } from './semantic.js';
import { refusedTypesOf } from './type-map/refused-types.js';
import { writesRefusedType } from './type-map.js';
import { heritageTarget } from './syntax/heritage-target.js';
import { isCodeSignature } from './syntax/code-signature.js';

interface Range {
  readonly start: number;
  readonly end: number;
}

const rangeOf = (node: Node, sourceFile: SourceFile): Range => ({
  start: node.getStart(sourceFile),
  end: node.getEnd(),
});

function binds(pattern: BindingName, name: string): boolean {
  if (isIdentifier(pattern)) return pattern.text === name;
  return pattern.elements.some((e) => e.name !== undefined && binds(e.name, name));
}

function declaringStatement(
  statements: readonly Statement[],
  name: string,
  before?: number,
): Statement | undefined {
  for (const s of statements) {
    if (isFunctionDeclaration(s) && s.name?.text === name) return s;
    if (before !== undefined && s.getEnd() > before) continue;
    if (isClassDeclaration(s) && s.name?.text === name) return s;
    if (isEnumDeclaration(s) && s.name.text === name) return s;
    if (!isVariableStatement(s)) continue;
    if (s.declarationList.declarations.some((d) => binds(d.name, name))) return s;
  }
  return undefined;
}

function declaringList(
  list: ForInitializer | undefined,
  name: string,
): VariableDeclarationList | undefined {
  if (list === undefined || !isVariableDeclarationList(list)) return undefined;
  return list.declarations.some((d) => binds(d.name, name)) ? list : undefined;
}

function declaringVar(body: Node, name: string): VariableStatement | undefined {
  let found: VariableStatement | undefined;
  const visit = (node: Node): void => {
    if (found !== undefined || isFunctionLike(node) || isClassLikeDeclaration(node)) return;
    if (
      isVariableStatement(node) &&
      (node.declarationList.flags & (NodeFlags.Let | NodeFlags.Const)) === 0 &&
      node.declarationList.declarations.some((d) => binds(d.name, name))
    ) {
      found = node;
      return;
    }
    node.forEachChild(visit);
  };
  body.forEachChild(visit);
  return found;
}

function declaringClassOrImport(statements: readonly Statement[], name: string): Node | undefined {
  for (const s of statements) {
    if (isClassDeclaration(s) && s.name?.text === name) return s;
    const bindings = isImportDeclaration(s) ? s.importClause?.namedBindings : undefined;
    if (bindings === undefined || !isNamedImports(bindings)) continue;
    if (bindings.elements.some((el) => el.name.text === name)) return s;
  }
  return undefined;
}

function visibleDeclaration(use: Node, name: string, sourceFile: SourceFile): Node | undefined {
  const at = use.getStart(sourceFile);
  for (let p: Node | undefined = use.parent; p !== undefined; p = p.parent) {
    let found: Node | undefined;
    if (isBlock(p) || isModuleBlock(p) || isCaseClause(p) || isDefaultClause(p)) {
      found =
        declaringStatement(p.statements, name, at) ?? declaringClassOrImport(p.statements, name);
    } else if (isForStatement(p) || isForOfStatement(p) || isForInStatement(p)) {
      found = declaringList(p.initializer, name);
    } else if (isCodeSignature(p)) {
      found =
        p.parameters.find((q) => binds(q.name, name)) ??
        ('body' in p && p.body !== undefined ? declaringVar(p.body, name) : undefined);
    } else if (isSourceFile(p)) {
      found = declaringStatement(p.statements, name) ?? declaringClassOrImport(p.statements, name);
    }
    if (found !== undefined) return found;
  }
  return undefined;
}

const hasErrorWithin = (
  range: Range,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean =>
  diagnostics.some(
    (d) =>
      d.category === 'error' &&
      d.fileName === sourceFile.fileName &&
      d.start >= range.start &&
      d.start + d.length <= range.end,
  );

function namesRead(declaration: Node): Identifier[] {
  const initializers = isVariableStatement(declaration)
    ? declaration.declarationList.declarations.map((d) => d.initializer)
    : isVariableDeclarationList(declaration)
      ? declaration.declarations.map((d) => d.initializer)
      : isParameterDeclaration(declaration)
        ? [declaration.initializer]
        : isClassDeclaration(declaration)
          ? (declaration.heritageClauses ?? []).flatMap((h) => h.types.map(heritageTarget))
          : [];
  const out: Identifier[] = [];
  const visit = (node: Node): void => {
    if (isIdentifier(node)) {
      const parent = node.parent;
      const isName =
        (isPropertyAccessExpression(parent) && parent.name === node) ||
        (isPropertyAssignment(parent) && parent.name === node);
      if (!isName) out.push(node);
      return;
    }
    if (isTypeNode(node)) return;
    node.forEachChild(visit);
  };
  for (const initializer of initializers) if (initializer !== undefined) visit(initializer);
  return out;
}

function typeNames(node: Node, out: string[] = []): string[] {
  if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) out.push(node.typeName.text);
  node.forEachChild((child) => void typeNames(child, out));
  return out;
}

function typesNamed(declaration: Node): string[] {
  if (isCodeSignature(declaration)) {
    return [...declaration.parameters.map((p) => p.type), declaration.type].flatMap((t) =>
      t === undefined ? [] : typeNames(t),
    );
  }
  return typeNames(declaration);
}

function typesHeld(declaration: Statement): string[] {
  if (isTypeAliasDeclaration(declaration)) return typeNames(declaration.type);
  const members: readonly Node[] = isInterfaceDeclaration(declaration)
    ? declaration.members.filter(isPropertySignatureDeclaration)
    : isClassDeclaration(declaration)
      ? declaration.members.filter(isPropertyDeclaration)
      : [];
  return members.flatMap((m) => {
    const type = (m as PropertySignatureDeclaration | PropertyDeclaration).type;
    return type === undefined ? [] : typeNames(type);
  });
}

function typeRefused(
  name: string,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
  seen: Set<string> = new Set(),
): boolean {
  if (refusedTypesOf(sourceFile)?.has(name) === true) return true;
  if (seen.has(name)) return false;
  seen.add(name);
  return sourceFile.statements.some(
    (s) =>
      (isInterfaceDeclaration(s) || isTypeAliasDeclaration(s) || isClassDeclaration(s)) &&
      s.name?.text === name &&
      (hasErrorWithin(rangeOf(s, sourceFile), sourceFile, diagnostics) ||
        typesHeld(s).some((n) => typeRefused(n, sourceFile, diagnostics, seen))),
  );
}

function refusedWithReason(
  declaration: Node,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
  seen: Set<Node> = new Set(),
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

function namespaceBodies(statements: readonly Statement[], name: string): Statement[][] {
  const out: Statement[][] = [];
  for (const s of statements) {
    if (!isModuleDeclaration(s) || !isIdentifier(s.name) || s.name.text !== name) continue;
    if (s.body !== undefined && isModuleBlock(s.body)) out.push([...s.body.statements]);
    else if (s.body !== undefined && isModuleDeclaration(s.body)) out.push([s.body]);
  }
  return out;
}

function namespaceMemberAt(use: Node, sourceFile: SourceFile): Statement | undefined {
  if (!isIdentifier(use)) return undefined;
  let bodies = namespaceBodies(sourceFile.statements, use.text);
  for (let at: Node = use; bodies.length > 0;) {
    const access = at.parent;
    if (!isPropertyAccessExpression(access) || access.expression !== at) return undefined;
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
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  let found = false;
  const walk = (statements: readonly Statement[], prefix: string): void => {
    for (const s of statements) {
      if (isModuleDeclaration(s) && isIdentifier(s.name)) {
        const inner = prefix === '' ? s.name.text : `${prefix}_${s.name.text}`;
        if (s.body !== undefined && isModuleBlock(s.body)) walk(s.body.statements, inner);
        else if (s.body !== undefined && isModuleDeclaration(s.body)) walk([s.body], inner);
        continue;
      }
      if (!isClassDeclaration(s) || s.name === undefined) continue;
      if ((prefix === '' ? s.name.text : `${prefix}_${s.name.text}`) !== owner) continue;
      found ||= s.members.some(
        (m) =>
          isPropertyDeclaration(m) &&
          m.name.getText(sourceFile) === member &&
          (m.getModifiers()?.some((k) => k.kind === SyntaxKind.StaticKeyword) ?? false) &&
          hasErrorWithin(rangeOf(m, sourceFile), sourceFile, diagnostics),
      );
    }
  };
  walk(sourceFile.statements, '');
  return found;
}

export function memberTypeRefused(
  owners: readonly string[],
  member: string,
  sourceFile: SourceFile,
): boolean {
  return sourceFile.statements.some(
    (s) =>
      isClassDeclaration(s) &&
      owners.includes(s.name?.text ?? '') &&
      s.members.some(
        (m) =>
          (isPropertyDeclaration(m) || isGetAccessorDeclaration(m)) &&
          m.name.getText(sourceFile) === member &&
          m.type !== undefined &&
          writesRefusedType(m.type, sourceFile),
      ),
  );
}

export function unknownNameAlreadyReported(
  use: Node,
  name: string,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  if (hasErrorWithin(rangeOf(use, sourceFile), sourceFile, diagnostics)) return true;
  const member = namespaceMemberAt(use, sourceFile);
  if (member !== undefined && refusedWithReason(member, sourceFile, diagnostics)) return true;
  const declaration = visibleDeclaration(use, name, sourceFile);
  return declaration !== undefined && refusedWithReason(declaration, sourceFile, diagnostics);
}

export function variableRefused(
  decl: Node,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean {
  for (let at: Node | undefined = decl; at !== undefined; at = at.parent) {
    if (
      isVariableStatement(at) ||
      isParameterDeclaration(at) ||
      (isVariableDeclarationList(at) && !isVariableStatement(at.parent))
    )
      return refusedWithReason(at, sourceFile, diagnostics);
  }
  return false;
}
