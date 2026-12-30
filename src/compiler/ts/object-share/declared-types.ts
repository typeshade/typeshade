import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  InterfaceDeclaration,
  Node,
  SourceFile,
  TypeLiteralNode,
  TypeNode,
} from 'typescript/ast';
import {
  isBlock,
  isClassDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isLiteralTypeNode,
  isModuleBlock,
  isParenthesizedTypeNode,
  isPrefixUnaryExpression,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { VALUE_TYPE } from '../object-reference/places.js';

const WRAPPERS = new Set(['uniform', 'storage', 'workgroup', 'override']);
export const LISTS = new Set(['array', 'Array', 'ReadonlyArray']);
const COMPONENTS = /^(vec|mat)\d/;
const WITHOUT_A_UNION = new Set([
  SyntaxKind.NumberKeyword,
  SyntaxKind.BooleanKeyword,
  SyntaxKind.StringKeyword,
  SyntaxKind.UndefinedKeyword,
  SyntaxKind.VoidKeyword,
  SyntaxKind.LiteralType,
  SyntaxKind.TypeLiteral,
  SyntaxKind.ArrayType,
  SyntaxKind.TupleType,
  SyntaxKind.FunctionType,
  SyntaxKind.ThisType,
]);

type Named = ClassDeclaration | InterfaceDeclaration;

export function importsAName(name: string, sourceFile: SourceFile): boolean {
  const names = (n: Node): boolean =>
    (isIdentifier(n) && n.text === name) || n.forEachChild(names) === true;
  return sourceFile.statements.some(
    (st) => isImportDeclaration(st) && st.importClause !== undefined && names(st.importClause),
  );
}

type Declared = 'unknown' | 'language' | 'enum' | Named | { readonly alias: TypeNode };

function declaredType(name: string, at: Node): Declared {
  for (let n: Node | undefined = at; n !== undefined; n = n.parent) {
    const parameters = (n as { typeParameters?: Iterable<{ name: { text: string } }> })
      .typeParameters;
    for (const p of parameters ?? []) if (p.name.text === name) return 'unknown';
    if (!isSourceFile(n) && !isModuleBlock(n) && !isBlock(n)) continue;
    for (const st of n.statements) {
      if (isEnumDeclaration(st) && st.name.text === name) return 'enum';
      if ((isClassDeclaration(st) || isInterfaceDeclaration(st)) && st.name?.text === name)
        return st;
      if (isTypeAliasDeclaration(st) && st.name.text === name)
        return st.typeParameters === undefined ? { alias: st.type } : 'unknown';
    }
  }
  if (importsAName(name, at.getSourceFile())) return 'unknown';
  return VALUE_TYPE.test(name) || LISTS.has(name) || WRAPPERS.has(name) ? 'language' : 'unknown';
}

const declaredBy = (type: TypeNode): Declared =>
  isTypeReferenceNode(type) && isIdentifier(type.typeName)
    ? declaredType(type.typeName.text, type)
    : 'unknown';

const isOfTheLanguage = (type: TypeNode, names: { has(name: string): boolean }): boolean =>
  isTypeReferenceNode(type) &&
  isIdentifier(type.typeName) &&
  names.has(type.typeName.text) &&
  declaredBy(type) === 'language';

export function followed(type: TypeNode, seen: ReadonlySet<TypeNode> = new Set()): TypeNode {
  if (seen.has(type)) return type;
  const next = (inner: TypeNode): TypeNode => followed(inner, new Set([...seen, type]));
  if (isParenthesizedTypeNode(type)) return next(type.type);
  if (!isTypeReferenceNode(type)) return type;
  const argument = type.typeArguments?.[0];
  if (argument !== undefined && isOfTheLanguage(type, WRAPPERS)) return next(argument);
  const declared = declaredBy(type);
  return typeof declared === 'object' && 'alias' in declared ? next(declared.alias) : type;
}

export const membersOfUnion = (type: TypeNode): readonly TypeNode[] => {
  const at = followed(type);
  return isUnionTypeNode(at) ? at.types.flatMap(membersOfUnion) : [at];
};

function keyKind(type: TypeNode): 'text' | 'number' | undefined {
  if (!isLiteralTypeNode(type)) return undefined;
  const { literal } = type;
  if (isStringLiteral(literal)) return 'text';
  return isPrefixUnaryExpression(literal) || literal.kind === SyntaxKind.NumericLiteral
    ? 'number'
    : undefined;
}

export function typeMayBeAUnion(type: TypeNode): boolean {
  const at = followed(type);
  if (isUnionTypeNode(at)) {
    const kinds = new Set(membersOfUnion(at).map(keyKind));
    return kinds.size > 1 || kinds.has(undefined);
  }
  if (isTypeReferenceNode(at)) return declaredBy(at) === 'unknown';
  return !WITHOUT_A_UNION.has(at.kind) && at.kind !== SyntaxKind.TypeOperator;
}

export type FieldsOwner = Named | TypeLiteralNode;

export function ownersOfType(type: TypeNode): readonly FieldsOwner[] {
  const members = membersOfUnion(type);
  if (members.some((t) => isTypeReferenceNode(t) && declaredBy(t) === 'unknown')) return [];
  return members.flatMap((t): readonly FieldsOwner[] => {
    if (isTypeLiteralNode(t)) return [t];
    const declared = declaredBy(t);
    return typeof declared === 'object' && !('alias' in declared) ? [declared] : [];
  });
}

export const hasNumbersInside = (type: TypeNode): boolean =>
  isOfTheLanguage(followed(type), { has: (name) => COMPONENTS.test(name) });
