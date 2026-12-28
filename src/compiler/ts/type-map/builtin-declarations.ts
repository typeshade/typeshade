// Implements: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type {
  EntityName,
  Identifier,
  Node,
  NodeArray,
  SourceFile,
  Statement,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isExportAssignment,
  isExportDeclaration,
  isExternalModuleReference,
  isIdentifier,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isQualifiedName,
  isSourceFile,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';

import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { isLinkedSource } from '../written-context.js';
import { refuseTypeName } from '../type-map.js';
import { markCollidingName } from './refused-types.js';
import { scriptRefusalOf } from './script-declarations.js';

export interface TypeNames {
  declarationOf(name: EntityName): Node | undefined;
}

export interface RefusedDeclaration {
  readonly name: Identifier;
  readonly sentence: string;
}

const isAmbient = (node: Node): boolean =>
  (node as { modifiers?: NodeArray<Node> }).modifiers?.some(
    (m) => m.kind === SyntaxKind.DeclareKeyword,
  ) === true;

const isDeclaredEnum = (node: Node): boolean => isEnumDeclaration(node) && isAmbient(node);

const declaresType = (node: Node): boolean =>
  isClassDeclaration(node) ||
  isInterfaceDeclaration(node) ||
  isTypeAliasDeclaration(node) ||
  isEnumDeclaration(node);

const declaredNameOf = (node: Node): string | undefined =>
  (node as { name?: Identifier }).name?.text;

export const isModule = (sourceFile: SourceFile): boolean =>
  sourceFile.statements.some(
    (s) =>
      isImportDeclaration(s) ||
      isExportDeclaration(s) ||
      isExportAssignment(s) ||
      (isImportEqualsDeclaration(s) && isExternalModuleReference(s.moduleReference)) ||
      (s as { modifiers?: NodeArray<Node> }).modifiers?.some(
        (m) => m.kind === SyntaxKind.ExportKeyword,
      ) === true,
  );

export function redeclaredLibraryTypes(
  sourceFile: SourceFile,
  names: TypeNames,
): readonly RefusedDeclaration[] {
  if (isModule(sourceFile)) return [];
  return sourceFile.statements.flatMap((statement) => {
    const name = (statement as { name?: Node }).name;
    if (!declaresType(statement) || isDeclaredEnum(statement)) return [];
    if (name === undefined || !isIdentifier(name)) return [];
    const sentence = scriptRefusalOf(statement, name.text, names);
    return sentence === undefined ? [] : [{ name, sentence }];
  });
}

function declaredIn(statements: readonly Statement[], name: string): Node | undefined {
  return statements.find((s) => declaresType(s) && declaredNameOf(s) === name);
}

function namespaceStatements(statements: readonly Statement[], name: string): Statement[] {
  return statements.flatMap((s) => {
    if (!isModuleDeclaration(s) || !isIdentifier(s.name) || s.name.text !== name) return [];
    if (s.body === undefined) return [];
    if (isModuleBlock(s.body)) return [...s.body.statements];
    return isModuleDeclaration(s.body) ? [s.body] : [];
  });
}

function scopeStatements(at: Node, name: EntityName): Statement[][] {
  if (isQualifiedName(name)) {
    return scopeStatements(at, name.left).map((s) => namespaceStatements(s, name.right.text));
  }
  const out: Statement[][] = [];
  for (let node: Node | undefined = at; node !== undefined; node = node.parent) {
    if (isSourceFile(node) || isModuleBlock(node)) {
      out.push(namespaceStatements([...node.statements], name.text));
    }
  }
  return out;
}

export function lexicalTypeNames(): TypeNames {
  return {
    declarationOf: (name) => {
      if (isQualifiedName(name)) {
        for (const statements of scopeStatements(name, name.left)) {
          const found = declaredIn(statements, name.right.text);
          if (found !== undefined) return found;
        }
        return undefined;
      }
      for (let node: Node | undefined = name; node !== undefined; node = node.parent) {
        if (!isSourceFile(node) && !isModuleBlock(node)) continue;
        const found = declaredIn([...node.statements], name.text);
        if (found !== undefined) return found;
      }
      return undefined;
    },
  };
}

export function refuseBuiltinDeclarations(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  linkedNames: ReadonlySet<string> = new Set(),
): void {
  const refuse = (name: string): void => {
    refuseTypeName(sourceFile, name);
    markCollidingName(sourceFile, name);
  };
  linkedNames.forEach(refuse);
  if (isLinkedSource(sourceFile)) return;
  for (const { name, sentence } of redeclaredLibraryTypes(sourceFile, lexicalTypeNames())) {
    refuse(name.text);
    diagnostics.push(makeDiagnostic(sourceFile, name, sentence, TS_CODES.DUPLICATE_SYMBOL));
  }
}
