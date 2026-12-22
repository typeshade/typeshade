import ts from 'typescript';
import { HANDLE_TYPE_NAMES, SUPPORTED_TYPE_NAMES } from '../type-map.js';
import { declarationAt, type Scopes } from './scopes.js';

type Parameter = ts.TypeParameterDeclaration;

export const withoutParens = (t: ts.TypeNode): ts.TypeNode =>
  ts.isParenthesizedTypeNode(t) ? withoutParens(t.type) : t;

const VALUE_KEYWORDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.NumberKeyword,
  ts.SyntaxKind.BooleanKeyword,
  ts.SyntaxKind.UndefinedKeyword,
  ts.SyntaxKind.NeverKeyword,
]);

const SHADER_TYPES: ReadonlySet<string> = new Set(
  SUPPORTED_TYPE_NAMES.filter((name) => !HANDLE_TYPE_NAMES.has(name)),
);

const isStruct = (n: ts.Node): boolean => ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n);

export interface Constraints {
  readonly parameterNamed: (t: ts.TypeNode) => Parameter | undefined;
  readonly leadsTo: (parameter: Parameter) => readonly Parameter[];
  readonly isCircular: (parameter: Parameter) => boolean;
  readonly givesNoMembers: (parameter: Parameter) => boolean;
}

export function constraintsIn(scopes: Scopes, trustsImports: boolean): Constraints {
  const declarationOf = (t: ts.TypeNode): ts.Node | 'unclear' | undefined =>
    ts.isTypeReferenceNode(t) && ts.isIdentifier(t.typeName)
      ? declarationAt(scopes, t.typeName.text, t, 'type')
      : undefined;

  const parameterNamed = (t: ts.TypeNode): Parameter | undefined => {
    const written = withoutParens(t);
    if (!ts.isTypeReferenceNode(written) || written.typeArguments !== undefined) return undefined;
    const found = declarationOf(written);
    return found !== undefined && found !== 'unclear' && ts.isTypeParameterDeclaration(found)
      ? found
      : undefined;
  };

  const isImported = (t: ts.TypeNode): boolean => {
    if (!trustsImports || !ts.isTypeReferenceNode(t)) return false;
    if (!ts.isIdentifier(t.typeName)) return true;
    const found = declarationOf(t);
    return (
      found !== undefined && found !== 'unclear' && !!ts.findAncestor(found, ts.isImportDeclaration)
    );
  };

  const isObject = (t: ts.TypeNode): boolean => {
    const found = declarationOf(t);
    return (
      ts.isTypeLiteralNode(t) ||
      isImported(t) ||
      (found !== undefined && found !== 'unclear' && isStruct(found))
    );
  };

  const isValue = (t: ts.TypeNode, through: readonly ts.Node[] = []): boolean => {
    if (ts.isParenthesizedTypeNode(t)) return isValue(t.type, through);
    if (ts.isUnionTypeNode(t)) return t.types.every((m) => isValue(m, through));
    if (VALUE_KEYWORDS.has(t.kind) || ts.isArrayTypeNode(t) || isObject(t)) return true;
    if (!ts.isTypeReferenceNode(t) || !ts.isIdentifier(t.typeName)) return false;
    const found = declarationOf(t);
    if (found === undefined)
      return t.typeName.text === 'array'
        ? t.typeArguments !== undefined
        : SHADER_TYPES.has(t.typeName.text);
    if (found === 'unclear' || through.includes(found)) return false;
    if (ts.isTypeAliasDeclaration(found))
      return found.typeParameters === undefined && isValue(found.type, [...through, found]);
    return ts.isEnumDeclaration(found);
  };

  const readLeads = (parameter: Parameter): readonly Parameter[] => {
    if (parameter.constraint === undefined) return [];
    const written = withoutParens(parameter.constraint);
    const one = parameterNamed(written);
    if (one !== undefined) return [one];
    if (!ts.isUnionTypeNode(written) && !ts.isIntersectionTypeNode(written)) return [];
    const others = written.types.map(withoutParens).filter((m) => !parameterNamed(m));
    const known = ts.isUnionTypeNode(written)
      ? others.every((m) => isValue(m))
      : others.every(isObject);
    return known ? written.types.flatMap((m) => parameterNamed(m) ?? []) : [];
  };
  const leadsTo = remembered(readLeads);

  const isCircular = remembered((parameter: Parameter): boolean => {
    const seen = new Set<Parameter>(leadsTo(parameter));
    for (const next of seen) for (const p of leadsTo(next)) seen.add(p);
    return seen.has(parameter);
  });

  const givesNoMembers: (parameter: Parameter) => boolean = remembered((parameter) => {
    if (parameter.constraint === undefined || isCircular(parameter)) return true;
    const { kind } = withoutParens(parameter.constraint);
    if (kind === ts.SyntaxKind.AnyKeyword || kind === ts.SyntaxKind.UnknownKeyword) return true;
    if (kind === ts.SyntaxKind.IntersectionType) return false;
    return leadsTo(parameter).some(givesNoMembers);
  });

  return { parameterNamed, leadsTo, isCircular, givesNoMembers };
}

function remembered<R>(read: (parameter: Parameter) => R): (parameter: Parameter) => R {
  const known = new Map<Parameter, R>();
  return (parameter) => {
    if (!known.has(parameter)) known.set(parameter, read(parameter));
    return known.get(parameter)!;
  };
}
