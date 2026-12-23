import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  CanHaveModifiers,
  ClassDeclaration,
  EnumDeclaration,
  InterfaceDeclaration,
  TypeAliasDeclaration,
  FunctionDeclaration,
  LabeledStatement,
  ModuleDeclaration,
  Node,
  SourceFile,
  Statement,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isExternalModuleReference,
  isForInStatement,
  isFunctionDeclaration,
  isIdentifier,
  isImportEqualsDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isThrowStatement,
  isTryStatement,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import { mergedNamespaces } from './declared-name.js';
import { holderOf, type DeclaredFunction } from './lower/declared-function.js';

export const namespaceMemberName = (prefix: string, member: string): string =>
  `${prefix}_${member}`;

const NAMESPACE_HOLDS = 'a namespace holds functions, constants, classes and namespaces';

export interface NamespaceMember<T extends Statement> {
  readonly prefix: string;
  readonly node: T;
}

function namespaceName(stmt: ModuleDeclaration): string | undefined {
  if (!isIdentifier(stmt.name)) return undefined;
  return stmt.name.text;
}

export function eachNamespaceStatement(
  statements: readonly Statement[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  see: (stmt: Statement, prefix: string) => void,
  prefix = '',
): void {
  for (const stmt of statements) {
    if (!isModuleDeclaration(stmt)) {
      see(stmt, prefix);
      continue;
    }
    const name = namespaceName(stmt);
    if (name === undefined) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          stmt.name,
          `A namespace is declared with a plain name, "namespace Palette { ... }".`,
          TS_CODES.TOP_LEVEL,
        ),
      );
      continue;
    }
    if (stmt.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          stmt.name,
          `"declare namespace ${name}" has no members to emit; declare the namespace in this file.`,
          TS_CODES.TOP_LEVEL,
        ),
      );
      continue;
    }
    const inner = prefix === '' ? name : namespaceMemberName(prefix, name);
    const body = stmt.body;
    if (body === undefined) continue;
    if (!isModuleBlock(body)) {
      if (isModuleDeclaration(body)) {
        eachNamespaceStatement([body], sourceFile, diagnostics, see, inner);
      }
      continue;
    }
    eachNamespaceStatement(body.statements, sourceFile, diagnostics, see, inner);
  }
}

export function statementRefusal(
  stmt: Statement,
  sourceFile: SourceFile,
  where: string,
  holds: string,
): string {
  const written = stmt.getText(sourceFile).replace(/\s+/g, ' ').replace(/;$/, '');
  const shown = written.length <= 60 ? written : `${written.slice(0, 60)}…`;
  const runs = (what: string, fix = ' Move it into a function.'): string =>
    `${what} ${where} runs nowhere; ${holds}.${fix}`;
  switch (stmt.kind) {
    case SyntaxKind.ExpressionStatement:
      return runs(`"${shown}"`);
    case SyntaxKind.IfStatement:
      return runs('An "if" statement');
    case SyntaxKind.SwitchStatement:
      return runs('A "switch" statement');
    case SyntaxKind.ForStatement:
      return runs('A "for" loop');
    case SyntaxKind.ForOfStatement:
      return runs('A "for…of" loop');
    case SyntaxKind.WhileStatement:
      return runs('A "while" loop');
    case SyntaxKind.Block:
      return runs('A block, "{ … }",');
    case SyntaxKind.ReturnStatement:
      return runs('A "return" statement');
    case SyntaxKind.DoStatement:
      return runs('A "do…while" loop', '');
    case SyntaxKind.ForInStatement:
      return runs('A "for…in" loop', '');
    case SyntaxKind.TryStatement:
      return runs('A "try" statement', '');
    case SyntaxKind.ThrowStatement:
      return runs('A "throw" statement', '');
    case SyntaxKind.BreakStatement:
      return runs('A "break" statement', '');
    case SyntaxKind.ContinueStatement:
      return runs('A "continue" statement', '');
    case SyntaxKind.LabeledStatement:
      return runs(`A labelled statement, "${(stmt as LabeledStatement).label.text}:",`, '');
    case SyntaxKind.DebuggerStatement:
      return runs('A "debugger" statement', ' Remove it.');
    case SyntaxKind.EmptyStatement:
      return runs('An empty statement, ";",', ' Remove it.');
  }
  if (isImportEqualsDeclaration(stmt)) {
    const ref = stmt.moduleReference;
    return isExternalModuleReference(ref)
      ? `"${shown}" is a CommonJS import; a shader file imports each function by name, ` +
          `import { f } from ${ref.expression.getText(sourceFile)}.`
      : `"${shown}" is an import alias; a shader file names "${ref.getText(sourceFile)}" ` +
          `where it reads it.`;
  }
  return `"${shown}" has no place ${where}; ${holds}.`;
}

export function refusedInNamespace(stmt: Statement): boolean {
  if (
    isTryStatement(stmt) ||
    isThrowStatement(stmt) ||
    isForInStatement(stmt) ||
    (isVariableStatement(stmt) &&
      (stmt.declarationList.flags & (NodeFlags.Let | NodeFlags.Const)) === 0)
  ) {
    return false;
  }
  return !(
    isFunctionDeclaration(stmt) ||
    isClassDeclaration(stmt) ||
    isModuleDeclaration(stmt) ||
    (isVariableStatement(stmt) && (stmt.declarationList.flags & NodeFlags.Const) !== 0)
  );
}

export function refuseNamespaceStatement(
  stmt: Statement,
  prefix: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (isTryStatement(stmt) || isThrowStatement(stmt) || isForInStatement(stmt)) return;
  const what = isClassDeclaration(stmt)
    ? 'a class'
    : isEnumDeclaration(stmt)
      ? 'an enum'
      : isInterfaceDeclaration(stmt) || isTypeAliasDeclaration(stmt)
        ? 'a type'
        : isVariableStatement(stmt)
          ? 'a variable'
          : undefined;
  const written: string[] = [];
  for (let at: Node | undefined = stmt.parent; at !== undefined; at = at.parent) {
    if (isModuleDeclaration(at)) written.unshift(at.name.text);
  }
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      stmt,
      what === undefined
        ? statementRefusal(stmt, sourceFile, `inside "${written.join('.')}"`, NAMESPACE_HOLDS)
        : `A namespace holds functions, constants, classes and namespaces; ${what} inside ` +
            `"${prefix}" has no flattened form. Declare it at the top level of the file.`,
      TS_CODES.TOP_LEVEL,
    ),
  );
}

export function declaredName(st: Statement, name: string): Node | undefined {
  if (
    (isClassDeclaration(st) ||
      isFunctionDeclaration(st) ||
      isEnumDeclaration(st) ||
      isInterfaceDeclaration(st) ||
      isTypeAliasDeclaration(st) ||
      isModuleDeclaration(st)) &&
    st.name !== undefined &&
    isIdentifier(st.name) &&
    st.name.text === name
  ) {
    return st;
  }
  if (isVariableStatement(st)) {
    return st.declarationList.declarations.find(
      (d) => isIdentifier(d.name) && d.name.text === name,
    );
  }
  return undefined;
}

export const isExported = (st: Statement): boolean =>
  (st as CanHaveModifiers).getModifiers()?.some((m) => m.kind === SyntaxKind.ExportKeyword) ??
  false;

export function namespaceMember(
  ns: ModuleDeclaration,
  name: string,
  from?: Node,
): Node | undefined {
  for (const block of mergedNamespaces(ns)) {
    const body = block.body;
    if (body !== undefined && isModuleDeclaration(body)) {
      if (isIdentifier(body.name) && body.name.text === name) return body;
      continue;
    }
    if (body === undefined || !isModuleBlock(body)) continue;
    const own = from !== undefined && from.pos >= body.pos && from.end <= body.end;
    for (const st of body.statements) {
      const hit = declaredName(st, name);
      if (hit !== undefined && (own || isExported(st))) return hit;
    }
  }
  return undefined;
}

export function qualifiedParts(
  decl:
    | ClassDeclaration
    | EnumDeclaration
    | FunctionDeclaration
    | InterfaceDeclaration
    | ModuleDeclaration
    | TypeAliasDeclaration
    | VariableDeclaration,
): string[] {
  const parts = [decl.name !== undefined && isIdentifier(decl.name) ? decl.name.text : ''];
  for (let at: Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (isModuleDeclaration(at) && isIdentifier(at.name)) parts.unshift(at.name.text);
  }
  return parts;
}

const writtenFunctions = new WeakMap<FuncDecl, string>();

export function recordNamespaceFunction(
  stub: FuncDecl,
  decl: FunctionDeclaration | VariableDeclaration,
): void {
  if (decl.name === undefined) return;
  const parts = qualifiedParts(decl);
  if (parts.length > 1) writtenFunctions.set(stub, parts.join('.'));
}

export function recordTemplateInstance(stub: FuncDecl, template: DeclaredFunction): void {
  const decl = holderOf(template);
  if (decl.name !== undefined) writtenFunctions.set(stub, qualifiedParts(decl).join('.'));
}

export function recordLocalFunction(stub: FuncDecl, written: string): void {
  writtenFunctions.set(stub, written);
}

export const writtenFunctionOf = (stub: FuncDecl): string | undefined => writtenFunctions.get(stub);

export function namespaceClassAt(node: Node, name: string): ClassDeclaration | undefined {
  for (let at: Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if (!isModuleDeclaration(at)) continue;
    const hit = namespaceMember(at, name, node);
    if (hit !== undefined && isClassDeclaration(hit)) return hit;
  }
  return undefined;
}

export function namespaceClassAround(node: Node, name: string): string | undefined {
  const found = namespaceClassAt(node, name);
  return found === undefined ? undefined : qualifiedParts(found).join('_');
}
