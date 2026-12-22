import ts from 'typescript';
import { nameAt } from '../abstract-const/name-at.js';
import { SUPPORTED_TYPE_NAMES } from '../type-map.js';
import { writtenText } from '../written-context.js';

type Parameter = ts.TypeParameterDeclaration;

const withoutParens = (t: ts.TypeNode): ts.TypeNode =>
  ts.isParenthesizedTypeNode(t) ? withoutParens(t.type) : t;

export function declarationOfType(t: ts.TypeNode): ts.Node | null | undefined {
  if (!ts.isTypeReferenceNode(t) || !ts.isIdentifier(t.typeName)) return undefined;
  return nameAt(t.typeName.text, t, 'type');
}

export function parameterNamed(t: ts.TypeNode): Parameter | undefined {
  const written = withoutParens(t);
  if (!ts.isTypeReferenceNode(written) || written.typeArguments !== undefined) return undefined;
  const found = declarationOfType(written);
  return found && ts.isTypeParameterDeclaration(found) ? found : undefined;
}

const VALUE_KEYWORDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.NumberKeyword,
  ts.SyntaxKind.BooleanKeyword,
  ts.SyntaxKind.UndefinedKeyword,
  ts.SyntaxKind.NeverKeyword,
]);

const WITHOUT_MEMBERS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.AnyKeyword,
  ts.SyntaxKind.UnknownKeyword,
  ts.SyntaxKind.ObjectKeyword,
]);

const SHADER_TYPES: ReadonlySet<string> = new Set([...SUPPORTED_TYPE_NAMES, 'array']);

const isStruct = (n: ts.Node): boolean => ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n);

const isObject = (t: ts.TypeNode): boolean => {
  const found = declarationOfType(t);
  return ts.isTypeLiteralNode(t) || (!!found && isStruct(found));
};

function isValue(t: ts.TypeNode, through: readonly ts.Node[] = []): boolean {
  if (ts.isParenthesizedTypeNode(t)) return isValue(t.type, through);
  if (ts.isUnionTypeNode(t)) return t.types.every((m) => isValue(m, through));
  if (VALUE_KEYWORDS.has(t.kind) || ts.isTypeLiteralNode(t) || ts.isArrayTypeNode(t)) return true;
  if (!ts.isTypeReferenceNode(t) || !ts.isIdentifier(t.typeName)) return false;
  const found = declarationOfType(t);
  if (found === undefined) return SHADER_TYPES.has(t.typeName.text);
  if (found === null || through.includes(found)) return false;
  if (ts.isTypeAliasDeclaration(found))
    return found.typeParameters === undefined && isValue(found.type, [...through, found]);
  return isStruct(found) || ts.isEnumDeclaration(found);
}

export function leadsTo(parameter: Parameter): readonly Parameter[] {
  if (parameter.constraint === undefined) return [];
  const written = withoutParens(parameter.constraint);
  const one = parameterNamed(written);
  if (one !== undefined) return [one];
  if (!ts.isUnionTypeNode(written) && !ts.isIntersectionTypeNode(written)) return [];
  const members = written.types.map(withoutParens);
  const others = members.filter((m) => parameterNamed(m) === undefined);
  const known = ts.isUnionTypeNode(written)
    ? others.every((m) => isValue(m))
    : others.every(isObject);
  return known ? members.flatMap((m) => parameterNamed(m) ?? []) : [];
}

export function isCircular(parameter: Parameter): boolean {
  const seen = new Set<Parameter>();
  const queue = [...leadsTo(parameter)];
  for (let i = 0; i < queue.length; i++) {
    const next = queue[i]!;
    if (next === parameter) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    queue.push(...leadsTo(next));
  }
  return false;
}

export function givesNoMembers(parameter: Parameter): boolean {
  if (parameter.constraint === undefined || isCircular(parameter)) return true;
  const written = withoutParens(parameter.constraint);
  if (WITHOUT_MEMBERS.has(written.kind)) return true;
  if (ts.isTypeLiteralNode(written)) return written.members.length === 0;
  if (ts.isIntersectionTypeNode(written)) return false;
  return leadsTo(parameter).some(givesNoMembers);
}

export function parameterText(parameter: Parameter, constraint: string): string {
  const bound = constraint === '' ? '' : ` extends ${constraint}`;
  const otherwise = parameter.default === undefined ? '' : ` = ${writtenText(parameter.default)}`;
  return `<${parameter.name.text}${bound}${otherwise}>`;
}

export function withoutParameters(parameter: Parameter): string {
  const written = withoutParens(parameter.constraint!);
  if (!ts.isUnionTypeNode(written) && !ts.isIntersectionTypeNode(written))
    return parameterText(parameter, '');
  const rest = written.types.filter((t) => parameterNamed(t) === undefined);
  const by = ts.isUnionTypeNode(written) ? ' | ' : ' & ';
  return parameterText(parameter, rest.map(writtenText).join(by));
}
