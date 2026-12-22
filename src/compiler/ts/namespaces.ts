import ts from 'typescript';
import type { FuncDecl } from '../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import { mergedNamespaces } from './declared-name.js';

export const namespaceMemberName = (prefix: string, member: string): string =>
  `${prefix}_${member}`;

const NAMESPACE_HOLDS = 'a namespace holds functions, constants, classes and namespaces';

export interface NamespaceMember<T extends ts.Statement> {
  readonly prefix: string;
  readonly node: T;
}

function namespaceName(stmt: ts.ModuleDeclaration): string | undefined {
  if (!ts.isIdentifier(stmt.name)) return undefined;
  return stmt.name.text;
}

export function eachNamespaceStatement(
  statements: readonly ts.Statement[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  see: (stmt: ts.Statement, prefix: string) => void,
  prefix = '',
): void {
  for (const stmt of statements) {
    if (!ts.isModuleDeclaration(stmt)) {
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
    if (stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) {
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
    if (!ts.isModuleBlock(body)) {
      if (ts.isModuleDeclaration(body)) {
        eachNamespaceStatement([body], sourceFile, diagnostics, see, inner);
      }
      continue;
    }
    eachNamespaceStatement(body.statements, sourceFile, diagnostics, see, inner);
  }
}

export function statementRefusal(
  stmt: ts.Statement,
  sourceFile: ts.SourceFile,
  where: string,
  holds: string,
): string {
  const written = stmt.getText(sourceFile).replace(/\s+/g, ' ').replace(/;$/, '');
  const shown = written.length <= 60 ? written : `${written.slice(0, 60)}…`;
  const runs = (what: string, fix = ' Move it into a function.'): string =>
    `${what} ${where} runs nowhere; ${holds}.${fix}`;
  switch (stmt.kind) {
    case ts.SyntaxKind.ExpressionStatement:
      return runs(`"${shown}"`);
    case ts.SyntaxKind.IfStatement:
      return runs('An "if" statement');
    case ts.SyntaxKind.SwitchStatement:
      return runs('A "switch" statement');
    case ts.SyntaxKind.ForStatement:
      return runs('A "for" loop');
    case ts.SyntaxKind.ForOfStatement:
      return runs('A "for…of" loop');
    case ts.SyntaxKind.WhileStatement:
      return runs('A "while" loop');
    case ts.SyntaxKind.Block:
      return runs('A block, "{ … }",');
    case ts.SyntaxKind.ReturnStatement:
      return runs('A "return" statement');
    case ts.SyntaxKind.DoStatement:
      return runs('A "do…while" loop', '');
    case ts.SyntaxKind.ForInStatement:
      return runs('A "for…in" loop', '');
    case ts.SyntaxKind.TryStatement:
      return runs('A "try" statement', '');
    case ts.SyntaxKind.ThrowStatement:
      return runs('A "throw" statement', '');
    case ts.SyntaxKind.BreakStatement:
      return runs('A "break" statement', '');
    case ts.SyntaxKind.ContinueStatement:
      return runs('A "continue" statement', '');
    case ts.SyntaxKind.LabeledStatement:
      return runs(`A labelled statement, "${(stmt as ts.LabeledStatement).label.text}:",`, '');
    case ts.SyntaxKind.DebuggerStatement:
      return runs('A "debugger" statement', ' Remove it.');
    case ts.SyntaxKind.EmptyStatement:
      return runs('An empty statement, ";",', ' Remove it.');
  }
  if (ts.isImportEqualsDeclaration(stmt)) {
    const ref = stmt.moduleReference;
    return ts.isExternalModuleReference(ref)
      ? `"${shown}" is a CommonJS import; a shader file imports each function by name, ` +
          `import { f } from ${ref.expression.getText(sourceFile)}.`
      : `"${shown}" is an import alias; a shader file names "${ref.getText(sourceFile)}" ` +
          `where it reads it.`;
  }
  return `"${shown}" has no place ${where}; ${holds}.`;
}

export function refusedInNamespace(stmt: ts.Statement): boolean {
  if (
    ts.isTryStatement(stmt) ||
    ts.isThrowStatement(stmt) ||
    ts.isForInStatement(stmt) ||
    (ts.isVariableStatement(stmt) &&
      (stmt.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0)
  ) {
    return false;
  }
  return !(
    ts.isFunctionDeclaration(stmt) ||
    ts.isClassDeclaration(stmt) ||
    ts.isModuleDeclaration(stmt) ||
    (ts.isVariableStatement(stmt) && (stmt.declarationList.flags & ts.NodeFlags.Const) !== 0)
  );
}

export function refuseNamespaceStatement(
  stmt: ts.Statement,
  prefix: string,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (ts.isTryStatement(stmt) || ts.isThrowStatement(stmt) || ts.isForInStatement(stmt)) return;
  const what = ts.isClassDeclaration(stmt)
    ? 'a class'
    : ts.isEnumDeclaration(stmt)
      ? 'an enum'
      : ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)
        ? 'a type'
        : ts.isVariableStatement(stmt)
          ? 'a variable'
          : undefined;
  const written: string[] = [];
  for (let at: ts.Node | undefined = stmt.parent; at !== undefined; at = at.parent) {
    if (ts.isModuleDeclaration(at)) written.unshift(at.name.text);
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

function declaredName(st: ts.Statement, name: string): ts.Node | undefined {
  if (
    (ts.isClassDeclaration(st) ||
      ts.isFunctionDeclaration(st) ||
      ts.isEnumDeclaration(st) ||
      ts.isInterfaceDeclaration(st) ||
      ts.isTypeAliasDeclaration(st) ||
      ts.isModuleDeclaration(st)) &&
    st.name !== undefined &&
    ts.isIdentifier(st.name) &&
    st.name.text === name
  ) {
    return st;
  }
  if (ts.isVariableStatement(st)) {
    return st.declarationList.declarations.find(
      (d) => ts.isIdentifier(d.name) && d.name.text === name,
    );
  }
  return undefined;
}

const isExported = (st: ts.Statement): boolean =>
  ts.getModifiers(st as ts.HasModifiers)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ??
  false;

export function namespaceMember(
  ns: ts.ModuleDeclaration,
  name: string,
  from?: ts.Node,
): ts.Node | undefined {
  for (const block of mergedNamespaces(ns)) {
    const body = block.body;
    if (body !== undefined && ts.isModuleDeclaration(body)) {
      if (ts.isIdentifier(body.name) && body.name.text === name) return body;
      continue;
    }
    if (body === undefined || !ts.isModuleBlock(body)) continue;
    const own = from !== undefined && from.pos >= body.pos && from.end <= body.end;
    for (const st of body.statements) {
      const hit = declaredName(st, name);
      if (hit !== undefined && (own || isExported(st))) return hit;
    }
  }
  return undefined;
}

export function qualifiedParts(
  decl: ts.ClassDeclaration | ts.FunctionDeclaration | ts.VariableDeclaration,
): string[] {
  const parts = [decl.name !== undefined && ts.isIdentifier(decl.name) ? decl.name.text : ''];
  for (let at: ts.Node | undefined = decl.parent; at !== undefined; at = at.parent) {
    if (ts.isModuleDeclaration(at) && ts.isIdentifier(at.name)) parts.unshift(at.name.text);
  }
  return parts;
}

const writtenFunctions = new WeakMap<FuncDecl, string>();

export function recordNamespaceFunction(
  stub: FuncDecl,
  decl: ts.FunctionDeclaration | ts.VariableDeclaration,
): void {
  if (decl.name === undefined) return;
  const parts = qualifiedParts(decl);
  if (parts.length > 1) writtenFunctions.set(stub, parts.join('.'));
}

export function recordTemplateInstance(stub: FuncDecl, template: ts.FunctionDeclaration): void {
  if (template.name !== undefined) writtenFunctions.set(stub, qualifiedParts(template).join('.'));
}

export function recordLocalFunction(stub: FuncDecl, written: string): void {
  writtenFunctions.set(stub, written);
}

export const writtenFunctionOf = (stub: FuncDecl): string | undefined => writtenFunctions.get(stub);

export function namespaceClassAt(node: ts.Node, name: string): ts.ClassDeclaration | undefined {
  for (let at: ts.Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if (!ts.isModuleDeclaration(at)) continue;
    const hit = namespaceMember(at, name, node);
    if (hit !== undefined && ts.isClassDeclaration(hit)) return hit;
  }
  return undefined;
}

export function namespaceClassAround(node: ts.Node, name: string): string | undefined {
  const found = namespaceClassAt(node, name);
  return found === undefined ? undefined : qualifiedParts(found).join('_');
}

export function typeReferenceAt(name: ts.Identifier): ts.TypeReferenceNode {
  const reference = ts.factory.createTypeReferenceNode(name.text);
  ts.setTextRange(reference.typeName, name);
  (reference.typeName as { parent: ts.Node }).parent = name.parent;
  return reference;
}
