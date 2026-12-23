// Implements: Rule 4.2 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type {
  Identifier,
  Node,
  NodeArray,
  SourceFile,
  TypeAliasDeclaration,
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
  isNamedImports,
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
  declarationOf(name: Identifier): Node | undefined;
}

const ATTRIBUTE_NAMES: ReadonlySet<string> = new Set(['builtin', 'location']);

const VECTOR_CONSTRUCTORS = /^vec[234]$/;

export const builtinDeclarationSentence = (name: string): string =>
  `A declaration of the builtin type name "${name}" is not supported yet. Give it another name.`;

const builtinTypeOf = (name: string) => SCALAR_AND_VEC_MAP[name] ?? HANDLE_MAP[name];

function isSameType(name: string, alias: TypeAliasDeclaration, names: TypeNames): boolean {
  let type = alias.type;
  const seen = new Set<Node>([alias]);
  while (isTypeReferenceNode(type) && isIdentifier(type.typeName) && !type.typeArguments?.length) {
    const next = names.declarationOf(type.typeName);
    if (next === undefined) break;
    if (seen.has(next)) return true;
    if (!isTypeAliasDeclaration(next) || next.typeParameters?.length) return false;
    seen.add(next);
    type = next.type;
  }
  if (isTypeLiteralNode(type)) return false;
  const mapped = mapTsTypeToShaderType(type, type.getSourceFile());
  const builtin = builtinTypeOf(name);
  return mapped !== undefined && builtin !== undefined && typeKey(mapped) === typeKey(builtin);
}

function isUnreadDeclaration(name: string, declaration: Node, names: TypeNames): boolean {
  if (ATTRIBUTE_NAMES.has(name)) return true;
  if (!isLibraryTypeName(name)) return false;
  const generic = !!(declaration as { typeParameters?: NodeArray<TypeParameterDeclaration> })
    .typeParameters?.length;
  const alias = isTypeAliasDeclaration(declaration) ? declaration : undefined;
  if (generic && (VECTOR_CONSTRUCTORS.test(name) || alias !== undefined)) return true;
  if (builtinTypeOf(name) === undefined) return false;
  return alias === undefined || !isSameType(name, alias, names);
}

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

export function unreadBuiltinDeclarations(
  sourceFile: SourceFile,
  names: TypeNames,
): readonly Identifier[] {
  if (!isModule(sourceFile)) return [];
  const declared = sourceFile.statements.flatMap((statement) => {
    const name = (statement as { name?: Node }).name;
    return declaresType(statement) &&
      name !== undefined &&
      isIdentifier(name) &&
      isUnreadDeclaration(name.text, statement, names)
      ? [name]
      : [];
  });
  const imported = importedNamesOf(sourceFile).filter((name) => {
    const target = names.declarationOf(name);
    return (
      target !== undefined &&
      declaresType(target) &&
      declaredNameOf(target) !== name.text &&
      isUnreadDeclaration(name.text, target, names)
    );
  });
  const once = new Map<string, Identifier>();
  for (const name of [...declared, ...imported])
    if (!once.has(name.text)) once.set(name.text, name);
  return [...once.values(), ...attributeTypeParametersOf(sourceFile)];
}

export function topLevelTypeNames(sourceFile: SourceFile): TypeNames {
  return {
    declarationOf: (name) =>
      sourceFile.statements.find((s) => declaresType(s) && declaredNameOf(s) === name.text),
  };
}

export function refuseBuiltinDeclarations(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  linkedNames: ReadonlySet<string> = new Set(),
): void {
  linkedNames.forEach((name) => refuseTypeName(sourceFile, name));
  if (isLinkedSource(sourceFile)) return;
  for (const name of unreadBuiltinDeclarations(sourceFile, topLevelTypeNames(sourceFile))) {
    refuseTypeName(sourceFile, name.text);
    diagnostics.push(
      makeDiagnostic(sourceFile, name, builtinDeclarationSentence(name.text), TS_CODES.UNSUPPORTED),
    );
  }
}
