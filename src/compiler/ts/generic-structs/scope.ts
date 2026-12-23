import { SyntaxKind } from 'typescript/ast';
import type {
  TypeReferenceNode,
  ExpressionWithTypeArguments,
  NewExpression,
  ClassDeclaration,
  InterfaceDeclaration,
  TypeAliasDeclaration,
  EnumDeclaration,
  EntityName,
  Expression,
  Statement,
  SourceFile,
  Node,
  NodeArray,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isClassLikeDeclaration,
  isEnumDeclaration,
  isHeritageClause,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNewExpression,
  isPropertyAccessExpression,
  isQualifiedName,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { isExported, qualifiedParts } from '../namespaces.js';
import { namespaceStructsOf } from '../type-map/namespace-structs.js';

export type GenericUse = TypeReferenceNode | ExpressionWithTypeArguments | NewExpression;

type TypeDeclaration =
  ClassDeclaration | InterfaceDeclaration | TypeAliasDeclaration | EnumDeclaration;

export function nameNodeOf(use: GenericUse): EntityName | Expression {
  return isTypeReferenceNode(use) ? use.typeName : use.expression;
}

function pathOf(name: EntityName | Expression): readonly string[] | undefined {
  if (isIdentifier(name)) return [name.text];
  if (isQualifiedName(name)) {
    const left = pathOf(name.left);
    return left && [...left, name.right.text];
  }
  if (isPropertyAccessExpression(name) && isIdentifier(name.name)) {
    const left = pathOf(name.expression);
    return left && [...left, name.name.text];
  }
  return undefined;
}

const isTypeDeclaration = (st: Statement): st is TypeDeclaration =>
  isClassDeclaration(st) ||
  isInterfaceDeclaration(st) ||
  isTypeAliasDeclaration(st) ||
  isEnumDeclaration(st);

type TypesByName = Map<string, TypeDeclaration[]>;

const namespacesOf = fileRunTable<ReadonlyMap<string, TypesByName>>();

const keyOf = (path: readonly string[]): string => path.join('.');

function typesByNamespace(sourceFile: SourceFile): ReadonlyMap<string, TypesByName> {
  const known = namespacesOf.get(sourceFile);
  if (known !== undefined) return known;
  const out = new Map<string, TypesByName>();
  const collect = (statements: readonly Statement[], path: readonly string[]): void => {
    const types: TypesByName = out.get(keyOf(path)) ?? new Map();
    out.set(keyOf(path), types);
    for (const st of statements) {
      if (isTypeDeclaration(st) && st.name !== undefined) {
        types.set(st.name.text, [...(types.get(st.name.text) ?? []), st]);
      }
      if (!isModuleDeclaration(st) || st.body === undefined) continue;
      const inner = [...path, st.name.text];
      if (isModuleBlock(st.body)) collect(st.body.statements, inner);
      else if (isModuleDeclaration(st.body)) collect([st.body], inner);
    }
  };
  collect(sourceFile.statements, []);
  namespacesOf.set(sourceFile, out);
  return out;
}

const holds = (block: Node, use: Node): boolean => use.pos >= block.pos && use.end <= block.end;

function declaresTypeParameter(node: Node, name: string): boolean {
  const own = (node as { typeParameters?: NodeArray<TypeParameterDeclaration> }).typeParameters;
  return own?.some((p) => p.name.text === name) ?? false;
}

function namesValue(use: GenericUse): boolean {
  if (isNewExpression(use)) return true;
  return (
    isHeritageClause(use.parent) &&
    use.parent.token === SyntaxKind.ExtendsKeyword &&
    isClassLikeDeclaration(use.parent.parent)
  );
}

function typeInScope(
  path: readonly string[],
  use: GenericUse,
  sourceFile: SourceFile,
): TypeDeclaration | 'type parameter' | 'missing' | undefined {
  const namespaces = typesByNamespace(sourceFile);
  const [head, last] = [path[0]!, path[path.length - 1]!];
  for (let at: Node | undefined = use.parent; at !== undefined; at = at.parent) {
    if (path.length === 1 && !namesValue(use) && declaresTypeParameter(at, head)) {
      return 'type parameter';
    }
    if (!isSourceFile(at) && !isModuleDeclaration(at)) continue;
    const around = isSourceFile(at) ? [] : qualifiedParts(at);
    const declared = (inside: readonly string[]): TypeDeclaration | undefined =>
      namespaces
        .get(keyOf(inside))
        ?.get(last)
        ?.filter((d) => !namesValue(use) || isClassDeclaration(d) || isEnumDeclaration(d))
        .find((d) => inside.length === 0 || isExported(d) || holds(d.parent, use));
    if (path.length > 1) {
      if (!namespaces.has(keyOf([...around, head]))) continue;
      return declared([...around, ...path.slice(0, -1)]) ?? 'missing';
    }
    const found = declared(around);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function genericKeyAt(
  use: GenericUse,
  generics: ReadonlyMap<string, unknown>,
  sourceFile: SourceFile,
): string | undefined {
  const path = pathOf(nameNodeOf(use));
  if (path === undefined || !someClassEndsWith(path[path.length - 1]!, generics)) return undefined;
  const found = typeInScope(path, use, sourceFile);
  if (typeof found === 'string') return undefined;
  const key =
    found !== undefined ? qualifiedParts(found).join('_') : onlyClassOfShortName(path, sourceFile);
  return key !== undefined && generics.has(key) ? key : undefined;
}

function someClassEndsWith(name: string, generics: ReadonlyMap<string, unknown>): boolean {
  for (const key of generics.keys()) if (key.endsWith(name)) return true;
  return false;
}

function onlyClassOfShortName(path: readonly string[], sourceFile: SourceFile): string | undefined {
  if (path.length > 1) return undefined;
  const classes = namespaceStructsOf(sourceFile).short.get(path[0]!) ?? [];
  return classes.length === 1 ? classes[0] : undefined;
}
