import ts from 'typescript';
import { qualifiedParts, visibleStatements } from '../namespaces.js';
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

function memberAt(
  statements: Iterable<ts.Statement>,
  [head, ...rest]: readonly string[],
): TypeDeclaration | 'missing' | undefined {
  for (const st of statements) {
    if (rest.length === 0) {
      if (isTypeDeclaration(st) && st.name?.text === head) return st;
    } else if (ts.isModuleDeclaration(st) && st.name.text === head) {
      return memberAt(visibleStatements(st), rest) ?? 'missing';
    }
  }
  return undefined;
}

function declaresTypeParameter(node: ts.Node, name: string): boolean {
  const own = (node as { typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> })
    .typeParameters;
  return own?.some((p) => p.name.text === name) ?? false;
}

function typeInScope(
  path: readonly string[],
  use: ts.Node,
): TypeDeclaration | 'type parameter' | 'missing' | undefined {
  for (let at: ts.Node | undefined = use.parent; at !== undefined; at = at.parent) {
    if (path.length === 1 && declaresTypeParameter(at, path[0]!)) return 'type parameter';
    const statements = ts.isSourceFile(at)
      ? at.statements
      : ts.isModuleDeclaration(at)
        ? visibleStatements(at, use)
        : [];
    const found = memberAt(statements, path);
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
  const found = typeInScope(path, use);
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
