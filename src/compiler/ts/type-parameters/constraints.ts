import { SyntaxKind } from 'typescript/ast';
import type { Node, TypeNode, TypeParameterDeclaration } from 'typescript/ast';
import {
  findAncestor,
  isArrayTypeNode,
  isClassDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
  isParenthesizedTypeNode,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { HANDLE_TYPE_NAMES, SUPPORTED_TYPE_NAMES } from '../type-map.js';
import { declarationAt, type Scopes } from './scopes.js';

type Parameter = TypeParameterDeclaration;

export const withoutParens = (t: TypeNode): TypeNode =>
  isParenthesizedTypeNode(t) ? withoutParens(t.type) : t;

const VALUE_KEYWORDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.NumberKeyword,
  SyntaxKind.BooleanKeyword,
  SyntaxKind.UndefinedKeyword,
  SyntaxKind.NeverKeyword,
]);

const SHADER_TYPES: ReadonlySet<string> = new Set(
  SUPPORTED_TYPE_NAMES.filter((name) => !HANDLE_TYPE_NAMES.has(name)),
);

const isStruct = (n: Node): boolean => isClassDeclaration(n) || isInterfaceDeclaration(n);

export interface Constraints {
  readonly parameterNamed: (t: TypeNode) => Parameter | undefined;
  readonly leadsTo: (parameter: Parameter) => readonly Parameter[];
  readonly isCircular: (parameter: Parameter) => boolean;
  readonly givesNoMembers: (parameter: Parameter) => boolean;
}

export function constraintsIn(scopes: Scopes, trustsImports: boolean): Constraints {
  const declarationOf = (t: TypeNode): Node | 'unclear' | undefined =>
    isTypeReferenceNode(t) && isIdentifier(t.typeName)
      ? declarationAt(scopes, t.typeName.text, t, 'type')
      : undefined;

  const parameterNamed = (t: TypeNode): Parameter | undefined => {
    const written = withoutParens(t);
    if (!isTypeReferenceNode(written) || written.typeArguments !== undefined) return undefined;
    const found = declarationOf(written);
    return found !== undefined && found !== 'unclear' && isTypeParameterDeclaration(found)
      ? found
      : undefined;
  };

  const isImported = (t: TypeNode): boolean => {
    if (!trustsImports || !isTypeReferenceNode(t)) return false;
    if (!isIdentifier(t.typeName)) return true;
    const found = declarationOf(t);
    return found !== undefined && found !== 'unclear' && !!findAncestor(found, isImportDeclaration);
  };

  const isObject = (t: TypeNode): boolean => {
    const found = declarationOf(t);
    return (
      isTypeLiteralNode(t) ||
      isImported(t) ||
      (found !== undefined && found !== 'unclear' && isStruct(found))
    );
  };

  const isValue = (t: TypeNode, through: readonly Node[] = []): boolean => {
    if (isParenthesizedTypeNode(t)) return isValue(t.type, through);
    if (isUnionTypeNode(t)) return t.types.every((m) => isValue(m, through));
    if (VALUE_KEYWORDS.has(t.kind) || isArrayTypeNode(t) || isObject(t)) return true;
    if (!isTypeReferenceNode(t) || !isIdentifier(t.typeName)) return false;
    const found = declarationOf(t);
    if (found === undefined)
      return t.typeName.text === 'array'
        ? t.typeArguments !== undefined
        : SHADER_TYPES.has(t.typeName.text);
    if (found === 'unclear' || through.includes(found)) return false;
    if (isTypeAliasDeclaration(found))
      return found.typeParameters === undefined && isValue(found.type, [...through, found]);
    return isEnumDeclaration(found);
  };

  const readLeads = (parameter: Parameter): readonly Parameter[] => {
    if (parameter.constraint === undefined) return [];
    const written = withoutParens(parameter.constraint);
    const one = parameterNamed(written);
    if (one !== undefined) return [one];
    if (!isUnionTypeNode(written) && !isIntersectionTypeNode(written)) return [];
    const others = written.types.map(withoutParens).filter((m) => !parameterNamed(m));
    const known = isUnionTypeNode(written)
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
    if (kind === SyntaxKind.AnyKeyword || kind === SyntaxKind.UnknownKeyword) return true;
    if (kind === SyntaxKind.IntersectionType) return false;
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
