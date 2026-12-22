import ts from 'typescript';
import { isExported, qualifiedParts } from '../namespaces.js';
import { namespaceStructsOf } from '../type-map/namespace-structs.js';

export type GenericUse = ts.TypeReferenceNode | ts.ExpressionWithTypeArguments | ts.NewExpression;

type TypeDeclaration =
  ts.ClassDeclaration | ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.EnumDeclaration;

export function nameNodeOf(use: GenericUse): ts.EntityName | ts.Expression {
  return ts.isTypeReferenceNode(use) ? use.typeName : use.expression;
}

function pathOf(name: ts.EntityName | ts.Expression): readonly string[] | undefined {
  if (ts.isIdentifier(name)) return [name.text];
  if (ts.isQualifiedName(name)) {
    const left = pathOf(name.left);
    return left && [...left, name.right.text];
  }
  if (ts.isPropertyAccessExpression(name) && ts.isIdentifier(name.name)) {
    const left = pathOf(name.expression);
    return left && [...left, name.name.text];
  }
  return undefined;
}

const isTypeDeclaration = (st: ts.Statement): st is TypeDeclaration =>
  ts.isClassDeclaration(st) ||
  ts.isInterfaceDeclaration(st) ||
  ts.isTypeAliasDeclaration(st) ||
  ts.isEnumDeclaration(st);

type TypesByName = Map<string, TypeDeclaration[]>;

const namespacesOf = new WeakMap<ts.SourceFile, ReadonlyMap<string, TypesByName>>();

const keyOf = (path: readonly string[]): string => path.join('.');

function typesByNamespace(sourceFile: ts.SourceFile): ReadonlyMap<string, TypesByName> {
  const known = namespacesOf.get(sourceFile);
  if (known !== undefined) return known;
  const out = new Map<string, TypesByName>();
  const collect = (statements: readonly ts.Statement[], path: readonly string[]): void => {
    const types: TypesByName = out.get(keyOf(path)) ?? new Map();
    out.set(keyOf(path), types);
    for (const st of statements) {
      if (isTypeDeclaration(st) && st.name !== undefined) {
        types.set(st.name.text, [...(types.get(st.name.text) ?? []), st]);
      }
      if (!ts.isModuleDeclaration(st) || st.body === undefined) continue;
      const inner = [...path, st.name.text];
      if (ts.isModuleBlock(st.body)) collect(st.body.statements, inner);
      else if (ts.isModuleDeclaration(st.body)) collect([st.body], inner);
    }
  };
  collect(sourceFile.statements, []);
  namespacesOf.set(sourceFile, out);
  return out;
}

const holds = (block: ts.Node, use: ts.Node): boolean =>
  use.pos >= block.pos && use.end <= block.end;

function declaresTypeParameter(node: ts.Node, name: string): boolean {
  const own = (node as { typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> })
    .typeParameters;
  return own?.some((p) => p.name.text === name) ?? false;
}

function namesValue(use: GenericUse): boolean {
  if (ts.isNewExpression(use)) return true;
  return (
    ts.isHeritageClause(use.parent) &&
    use.parent.token === ts.SyntaxKind.ExtendsKeyword &&
    ts.isClassLike(use.parent.parent)
  );
}

function typeInScope(
  path: readonly string[],
  use: GenericUse,
  sourceFile: ts.SourceFile,
): TypeDeclaration | 'type parameter' | 'missing' | undefined {
  const namespaces = typesByNamespace(sourceFile);
  const [head, last] = [path[0]!, path[path.length - 1]!];
  for (let at: ts.Node | undefined = use.parent; at !== undefined; at = at.parent) {
    if (path.length === 1 && !namesValue(use) && declaresTypeParameter(at, head)) {
      return 'type parameter';
    }
    if (!ts.isSourceFile(at) && !ts.isModuleDeclaration(at)) continue;
    const around = ts.isSourceFile(at) ? [] : qualifiedParts(at);
    const declared = (inside: readonly string[]): TypeDeclaration | undefined =>
      namespaces
        .get(keyOf(inside))
        ?.get(last)
        ?.find((d) => inside.length === 0 || isExported(d) || holds(d.parent, use));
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
  sourceFile: ts.SourceFile,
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

function onlyClassOfShortName(
  path: readonly string[],
  sourceFile: ts.SourceFile,
): string | undefined {
  if (path.length > 1) return undefined;
  const classes = namespaceStructsOf(sourceFile).short.get(path[0]!) ?? [];
  return classes.length === 1 ? classes[0] : undefined;
}
