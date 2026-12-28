// Implements: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type {
  EntityName,
  Identifier,
  Node,
  NodeArray,
  SourceFile,
  Statement,
  TypeAliasDeclaration,
  TypeNode,
  TypeParameterDeclaration,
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
  isParenthesizedTypeNode,
  isQualifiedName,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { typeKey } from '../../../core/ir/types.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { isLinkedSource } from '../written-context.js';
import {
  HANDLE_MAP,
  isLibraryTypeName,
  lookupTypeName,
  mapTsTypeToShaderType,
  refuseTypeName,
} from '../type-map.js';
import { markCollidingName } from './refused-types.js';
import { scriptRefusalOf } from './script-declarations.js';

export interface TypeNames {
  declarationOf(name: EntityName): Node | undefined;
}

export interface RefusedDeclaration {
  readonly name: Identifier;
  readonly sentence: string;
  readonly code: TsCode;
  readonly collides: boolean;
}

const unread = (name: Identifier): RefusedDeclaration => ({
  name,
  sentence: builtinDeclarationSentence(name.text),
  code: TS_CODES.UNSUPPORTED,
  collides: false,
});

const ATTRIBUTE_NAMES: ReadonlySet<string> = new Set(['builtin', 'location']);

const VECTOR_CONSTRUCTORS = /^vec[234]$/;

export const builtinDeclarationSentence = (name: string): string =>
  `A declaration of the builtin type name "${name}" is not supported yet. Give it another name.`;

const isHandle = (name: string): boolean => Object.hasOwn(HANDLE_MAP, name);

const builtinTypeOf = (name: string) =>
  lookupTypeName(name) ?? (isHandle(name) ? HANDLE_MAP[name] : undefined);

const unwrapped = (type: TypeNode): TypeNode =>
  isParenthesizedTypeNode(type) ? unwrapped(type.type) : type;

function isSameType(name: string, alias: TypeAliasDeclaration, names: TypeNames): boolean {
  let type = unwrapped(alias.type);
  const seen = new Set<Node>([alias]);
  while (isTypeReferenceNode(type) && !type.typeArguments?.length) {
    const next = names.declarationOf(type.typeName);
    if (next === undefined) break;
    if (seen.has(next)) return true;
    if (!isTypeAliasDeclaration(next) || next.typeParameters?.length) return false;
    seen.add(next);
    type = unwrapped(next.type);
  }
  if (isTypeLiteralNode(type)) return false;
  const mapped = mapTsTypeToShaderType(type, type.getSourceFile());
  const builtin = builtinTypeOf(name);
  return mapped !== undefined && builtin !== undefined && typeKey(mapped) === typeKey(builtin);
}

const isGeneric = (node: Node): boolean =>
  !!(node as { typeParameters?: NodeArray<TypeParameterDeclaration> }).typeParameters?.length;

const isAmbient = (node: Node): boolean =>
  (node as { modifiers?: NodeArray<Node> }).modifiers?.some(
    (m) => m.kind === SyntaxKind.DeclareKeyword,
  ) === true;

const isDeclaredEnum = (node: Node): boolean => isEnumDeclaration(node) && isAmbient(node);

function isUnreadDeclaration(name: string, declaration: Node, names: TypeNames): boolean {
  if (isDeclaredEnum(declaration)) return false;
  if (isInterfaceDeclaration(declaration) && isGeneric(declaration)) return false;
  if (ATTRIBUTE_NAMES.has(name)) return true;
  if (!isLibraryTypeName(name)) return false;
  if (isGeneric(declaration)) {
    if (isTypeAliasDeclaration(declaration)) return true;
    return VECTOR_CONSTRUCTORS.test(name) || isHandle(name);
  }
  if (builtinTypeOf(name) === undefined) return false;
  return !isTypeAliasDeclaration(declaration) || !isSameType(name, declaration, names);
}

const declaresType = (node: Node): boolean =>
  isClassDeclaration(node) ||
  isInterfaceDeclaration(node) ||
  isTypeAliasDeclaration(node) ||
  isEnumDeclaration(node);

const declaredNameOf = (node: Node): string | undefined =>
  (node as { name?: Identifier }).name?.text;

function attributeTypeParametersOf(sourceFile: SourceFile): readonly Identifier[] {
  const out: Identifier[] = [];
  const visit = (node: Node): void => {
    const parameters = (node as { typeParameters?: NodeArray<TypeParameterDeclaration> })
      .typeParameters;
    for (const { name } of parameters ?? []) if (ATTRIBUTE_NAMES.has(name.text)) out.push(name);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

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

function namespaceClassesOf(statements: readonly Statement[], nested: boolean): Statement[] {
  return statements.flatMap((statement) => {
    if (isModuleDeclaration(statement)) {
      if (statement.body === undefined || isAmbient(statement)) return [];
      const body = statement.body;
      if (isModuleBlock(body)) return namespaceClassesOf([...body.statements], true);
      return isModuleDeclaration(body) ? namespaceClassesOf([body], true) : [];
    }
    return nested && isClassDeclaration(statement) ? [statement] : [];
  });
}

const unreadNamesOf = (statements: readonly Statement[], names: TypeNames): Identifier[] =>
  statements.flatMap((statement) => {
    const name = (statement as { name?: Node }).name;
    return declaresType(statement) &&
      name !== undefined &&
      isIdentifier(name) &&
      isUnreadDeclaration(name.text, statement, names)
      ? [name]
      : [];
  });

const collisionsOf = (statements: readonly Statement[], names: TypeNames): RefusedDeclaration[] =>
  statements.flatMap((statement) => {
    const name = (statement as { name?: Node }).name;
    if (!declaresType(statement) || isDeclaredEnum(statement)) return [];
    if (name === undefined || !isIdentifier(name)) return [];
    const sentence = scriptRefusalOf(statement, name.text, names);
    if (sentence === undefined) return [];
    return [{ name, sentence, code: TS_CODES.DUPLICATE_SYMBOL, collides: true }];
  });

export function unreadBuiltinDeclarations(
  sourceFile: SourceFile,
  names: TypeNames,
): readonly RefusedDeclaration[] {
  const nested = unreadNamesOf(namespaceClassesOf([...sourceFile.statements], false), names);
  const parameters = attributeTypeParametersOf(sourceFile);
  if (!isModule(sourceFile)) {
    const collisions = collisionsOf([...sourceFile.statements], names);
    return [...collisions, ...[...nested, ...parameters].map(unread)];
  }
  const once = new Map<string, Identifier>();
  for (const name of unreadNamesOf([...sourceFile.statements], names))
    if (!once.has(name.text)) once.set(name.text, name);
  return [...once.values(), ...nested, ...parameters].map(unread);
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
  linkedNames: ReadonlyMap<string, boolean> = new Map(),
): void {
  linkedNames.forEach((collides, name) => {
    refuseTypeName(sourceFile, name);
    if (collides) markCollidingName(sourceFile, name);
  });
  if (isLinkedSource(sourceFile)) return;
  for (const found of unreadBuiltinDeclarations(sourceFile, lexicalTypeNames())) {
    const { name, sentence, code, collides } = found;
    refuseTypeName(sourceFile, name.text);
    if (collides) markCollidingName(sourceFile, name.text);
    diagnostics.push(makeDiagnostic(sourceFile, name, sentence, code));
  }
}
