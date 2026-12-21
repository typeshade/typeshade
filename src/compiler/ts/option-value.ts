import { SyntaxKind } from 'typescript/ast';
import type {
  EntityName,
  Identifier,
  LiteralExpression,
  LiteralTypeNode,
  TypeNode,
} from 'typescript/ast';
import {
  isConditionalTypeNode,
  isEnumDeclaration,
  isIdentifier,
  isIndexedAccessTypeNode,
  isIntersectionTypeNode,
  isLiteralTypeNode,
  isNamedTupleMember,
  isOptionalTypeNode,
  isParenthesizedTypeNode,
  isQualifiedName,
  isRestTypeNode,
  isTupleTypeNode,
  isTypeAliasDeclaration,
  isTypeOperatorNode,
  isTypeQueryNode,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { NO_BINDINGS, type Bindings } from './options-object/types.js';
import { declaresNamespacedType } from './namespaced-type.js';
import { aliasTargetsOf } from './type-map/alias-targets.js';

export type OptionValue =
  'true' | 'false' | 'boolean' | 'unreadable' | 'unsupported' | 'foreign' | 'enum' | 'namespaced';

export type OptionLiteral =
  | { readonly kind: 'literal'; readonly node: LiteralTypeNode }
  | { readonly kind: 'tuple'; readonly elements: readonly TypeNode[] }
  | { readonly kind: 'union' | 'other' | 'unsupported' | 'foreign' | 'namespaced' };

type Settled = 'true' | 'false' | 'boolean';

type Leaf =
  | { readonly kind: 'type'; readonly node: TypeNode }
  | {
      readonly kind:
        | 'unsupported'
        | 'enum'
        | 'enumNamespace'
        | 'foreign'
        | 'unreadable'
        | 'notYet'
        | 'namespaced';
    };

const isSettled = (value: OptionValue): value is Settled =>
  value === 'true' || value === 'false' || value === 'boolean';

function joinUnion(members: readonly OptionValue[]): OptionValue {
  if (members.includes('unsupported')) return 'unsupported';
  if (members.includes('namespaced')) return 'namespaced';
  const settled = members.filter(isSettled);
  if (settled.length !== members.length) return 'unreadable';
  return new Set(settled).size === 1 ? settled[0]! : 'boolean';
}

function qualifiedPathOf(name: EntityName): readonly Identifier[] | undefined {
  if (isIdentifier(name)) return [name];
  const left = qualifiedPathOf(name.left);
  return left === undefined || !isIdentifier(name.right) ? undefined : [...left, name.right];
}

function isEnumName(name: Identifier): boolean {
  return name
    .getSourceFile()
    .statements.some((stmt) => isEnumDeclaration(stmt) && stmt.name.text === name.text);
}

function isGenericAliasName(name: Identifier): boolean {
  return name
    .getSourceFile()
    .statements.some(
      (stmt) =>
        isTypeAliasDeclaration(stmt) &&
        stmt.name.text === name.text &&
        (stmt.typeParameters?.length ?? 0) > 0,
    );
}

function leavesOf(
  type: TypeNode,
  aliases: ReadonlyMap<string, TypeNode>,
  followed: ReadonlySet<string>,
  bindings: Bindings,
): readonly Leaf[] {
  if (isParenthesizedTypeNode(type)) return leavesOf(type.type, aliases, followed, bindings);
  if (isUnionTypeNode(type)) {
    return type.types.flatMap((member) => leavesOf(member, aliases, followed, bindings));
  }
  if (
    isTypeOperatorNode(type) &&
    type.operator === SyntaxKind.ReadonlyKeyword &&
    isTupleTypeNode(type.type)
  ) {
    return [{ kind: 'type', node: type.type }];
  }
  if (isIndexedAccessTypeNode(type) || isConditionalTypeNode(type) || isTypeQueryNode(type)) {
    return [{ kind: 'unsupported' }];
  }
  if (isIntersectionTypeNode(type) || isOptionalTypeNode(type) || isRestTypeNode(type))
    return [{ kind: 'notYet' }];
  if (isNamedTupleMember(type) && (type.questionToken ?? type.dotDotDotToken) !== undefined)
    return [{ kind: 'notYet' }];
  if (!isTypeReferenceNode(type)) return [{ kind: 'type', node: type }];
  if (isQualifiedName(type.typeName)) {
    const path = qualifiedPathOf(type.typeName);
    if (path === undefined) return [{ kind: 'foreign' }];
    const namespaced = declaresNamespacedType(path);
    if (isEnumName(path[0]!)) return [{ kind: namespaced ? 'enumNamespace' : 'enum' }];
    return [{ kind: namespaced ? 'namespaced' : 'foreign' }];
  }
  const name = type.typeName.text;
  if (type.typeArguments !== undefined)
    return [{ kind: isGenericAliasName(type.typeName) ? 'notYet' : 'unreadable' }];
  const bound = bindings.get(name);
  if (bound !== undefined) return leavesOf(bound, aliases, followed, NO_BINDINGS);
  const target = aliases.get(name);
  if (target === undefined || followed.has(name)) return [{ kind: 'unreadable' }];
  return leavesOf(target, aliases, new Set([...followed, name]), bindings);
}

function leavesOfOption(type: TypeNode, bindings: Bindings): readonly Leaf[] {
  return leavesOf(type, aliasTargetsOf(type.getSourceFile()), new Set(), bindings);
}

function settledOf(leaf: Leaf): OptionValue {
  if (leaf.kind === 'notYet') return 'unreadable';
  if (leaf.kind === 'enumNamespace') return 'namespaced';
  if (leaf.kind !== 'type') return leaf.kind;
  const { node } = leaf;
  if (node.kind === SyntaxKind.BooleanKeyword) return 'boolean';
  if (!isLiteralTypeNode(node)) return 'unreadable';
  if (node.literal.kind === SyntaxKind.TrueKeyword) return 'true';
  return node.literal.kind === SyntaxKind.FalseKeyword ? 'false' : 'unreadable';
}

export function optionValueOf(type: TypeNode, bindings: Bindings = NO_BINDINGS): OptionValue {
  const members = leavesOfOption(type, bindings).map(settledOf);
  return members.length === 1 ? members[0]! : joinUnion(members);
}

function literalNodeOf(leaf: Leaf): LiteralTypeNode | undefined {
  if (leaf.kind !== 'type' || !isLiteralTypeNode(leaf.node)) return undefined;
  const kind = leaf.node.literal.kind;
  const written =
    kind === SyntaxKind.StringLiteral ||
    kind === SyntaxKind.NumericLiteral ||
    kind === SyntaxKind.NoSubstitutionTemplateLiteral;
  return written ? leaf.node : undefined;
}

const sameLiteral = (a: LiteralTypeNode, b: LiteralTypeNode): boolean =>
  a.literal.kind === b.literal.kind &&
  (a.literal as LiteralExpression).text === (b.literal as LiteralExpression).text;

const tupleElementOf = (element: TypeNode): TypeNode =>
  isNamedTupleMember(element) &&
  element.questionToken === undefined &&
  element.dotDotDotToken === undefined
    ? element.type
    : element;

export function optionLiteralOf(type: TypeNode, bindings: Bindings = NO_BINDINGS): OptionLiteral {
  const leaves = leavesOfOption(type, bindings);
  if (leaves.some((leaf) => ['unsupported', 'enum', 'enumNamespace', 'notYet'].includes(leaf.kind)))
    return { kind: 'unsupported' };
  if (leaves.some((leaf) => leaf.kind === 'namespaced')) return { kind: 'namespaced' };
  const only = leaves[0]!;
  if (leaves.length === 1 && only.kind === 'foreign') return { kind: 'foreign' };
  if (leaves.length === 1 && only.kind === 'type' && isTupleTypeNode(only.node)) {
    return { kind: 'tuple', elements: only.node.elements.map(tupleElementOf) };
  }
  const literals = leaves.map(literalNodeOf);
  const written = literals.filter((node): node is LiteralTypeNode => node !== undefined);
  if (written.length !== leaves.length) return { kind: 'other' };
  const first = written[0]!;
  return written.every((node) => sameLiteral(node, first))
    ? { kind: 'literal', node: first }
    : { kind: 'union' };
}
