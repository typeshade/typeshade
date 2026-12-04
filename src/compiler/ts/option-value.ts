import ts from 'typescript';
import { aliasTargetsOf } from './type-map/alias-targets.js';

export type OptionValue = 'true' | 'false' | 'boolean' | 'unreadable' | 'unsupported' | 'foreign';

type Settled = 'true' | 'false' | 'boolean';

const isSettled = (value: OptionValue): value is Settled =>
  value === 'true' || value === 'false' || value === 'boolean';

function joinUnion(members: readonly OptionValue[]): OptionValue {
  if (members.includes('unsupported')) return 'unsupported';
  const settled = members.filter(isSettled);
  if (settled.length !== members.length) return 'unreadable';
  return new Set(settled).size === 1 ? settled[0]! : 'boolean';
}

function read(
  type: ts.TypeNode,
  aliases: ReadonlyMap<string, ts.TypeNode>,
  followed: ReadonlySet<string>,
): OptionValue {
  if (ts.isParenthesizedTypeNode(type)) return read(type.type, aliases, followed);
  if (type.kind === ts.SyntaxKind.BooleanKeyword) return 'boolean';
  if (ts.isLiteralTypeNode(type)) {
    if (type.literal.kind === ts.SyntaxKind.TrueKeyword) return 'true';
    return type.literal.kind === ts.SyntaxKind.FalseKeyword ? 'false' : 'unreadable';
  }
  if (ts.isUnionTypeNode(type)) {
    return joinUnion(type.types.map((member) => read(member, aliases, followed)));
  }
  if (
    ts.isIndexedAccessTypeNode(type) ||
    ts.isConditionalTypeNode(type) ||
    ts.isTypeQueryNode(type)
  ) {
    return 'unsupported';
  }
  if (ts.isTypeReferenceNode(type) && ts.isQualifiedName(type.typeName)) return 'foreign';
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return 'unreadable';
  if (type.typeArguments !== undefined) return 'unreadable';
  const name = type.typeName.text;
  const target = aliases.get(name);
  if (target === undefined || followed.has(name)) return 'unreadable';
  return read(target, aliases, new Set([...followed, name]));
}

export function optionValueOf(type: ts.TypeNode): OptionValue {
  return read(type, aliasTargetsOf(type.getSourceFile()), new Set());
}
