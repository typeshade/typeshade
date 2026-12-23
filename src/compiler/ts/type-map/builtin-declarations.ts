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
  isNamedImports,
  isParenthesizedTypeNode,
  isQualifiedName,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { typeKey } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { isLinkedSource } from '../written-context.js';
import {
  HANDLE_MAP,
  isLibraryTypeName,
  mapTsTypeToShaderType,
  refuseTypeName,
} from '../type-map.js';
import { SCALAR_AND_VEC_MAP } from './scalar-names.js';

export interface TypeNames {
  declarationOf(name: EntityName): Node | undefined;
}

const ATTRIBUTE_NAMES: ReadonlySet<string> = new Set(['builtin', 'location']);

const VECTOR_CONSTRUCTORS = /^vec[234]$/;

export const builtinDeclarationSentence = (name: string): string =>
  `A declaration of the builtin type name "${name}" is not supported yet. Give it another name.`;

const builtinTypeOf = (name: string) => SCALAR_AND_VEC_MAP[name] ?? HANDLE_MAP[name];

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

const isDeclaredEnum = (node: Node): boolean =>
  isEnumDeclaration(node) &&
  node.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) === true;

function isUnreadDeclaration(name: string, declaration: Node, names: TypeNames): boolean {
  if (ATTRIBUTE_NAMES.has(name)) return true;
  if (!isLibraryTypeName(name) || isDeclaredEnum(declaration)) return false;
  if (isGeneric(declaration)) {
    if (isTypeAliasDeclaration(declaration)) return true;
    if (isInterfaceDeclaration(declaration)) return false;
    return VECTOR_CONSTRUCTORS.test(name) || HANDLE_MAP[name] !== undefined;
  }
  if (builtinTypeOf(name) === undefined) return false;
  return !isTypeAliasDeclaration(declaration) || !isSameType(name, declaration, names);
}

const isMisreadImport = (name: string, target: Node): boolean =>
  VECTOR_CONSTRUCTORS.test(name) && isClassDeclaration(target) && isGeneric(target);

const declaresType = (node: Node): boolean =>
  isClassDeclaration(node) ||
  isInterfaceDeclaration(node) ||
  isTypeAliasDeclaration(node) ||
  isEnumDeclaration(node);

const declaredNameOf = (node: Node): string | undefined =>
  (node as { name?: Identifier }).name?.text;

function importedNamesOf(sourceFile: SourceFile): readonly Identifier[] {
  return sourceFile.statements.flatMap((statement) => {
    if (!isImportDeclaration(statement) || statement.importClause === undefined) return [];
    const { name, namedBindings } = statement.importClause;
    const named =
      namedBindings !== undefined && isNamedImports(namedBindings)
        ? namedBindings.elements.map((element) => element.name as Identifier)
        : [];
    return name === undefined ? named : [name, ...named];
  });
}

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
    if (isModuleDeclaration(statement) && statement.body !== undefined) {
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

export function unreadBuiltinDeclarations(
  sourceFile: SourceFile,
  names: TypeNames,
): readonly Identifier[] {
  const nested = unreadNamesOf(namespaceClassesOf([...sourceFile.statements], false), names);
  if (!isModule(sourceFile)) return nested;
  const declared = unreadNamesOf([...sourceFile.statements], names);
  const imported = importedNamesOf(sourceFile).filter((name) => {
    const target = names.declarationOf(name);
    return (
      target !== undefined &&
      declaredNameOf(target) !== name.text &&
      isMisreadImport(name.text, target)
    );
  });
  const once = new Map<string, Identifier>();
  for (const name of [...declared, ...imported])
    if (!once.has(name.text)) once.set(name.text, name);
  return [...once.values(), ...nested, ...attributeTypeParametersOf(sourceFile)];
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

function lexicalTypeNames(): TypeNames {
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
  linkedNames.forEach((name) => refuseTypeName(sourceFile, name));
  if (isLinkedSource(sourceFile)) return;
  for (const name of unreadBuiltinDeclarations(sourceFile, lexicalTypeNames())) {
    refuseTypeName(sourceFile, name.text);
    diagnostics.push(
      makeDiagnostic(sourceFile, name, builtinDeclarationSentence(name.text), TS_CODES.UNSUPPORTED),
    );
  }
}
