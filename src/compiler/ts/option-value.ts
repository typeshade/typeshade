import ts from 'typescript';
import { NO_BINDINGS, type Bindings } from './options-object/types.js';
import { writtenFile } from './written-context.js';
import { aliasTargetsOf } from './type-map/alias-targets.js';

export type OptionValue =
  'true' | 'false' | 'boolean' | 'unreadable' | 'unsupported' | 'foreign' | 'enum' | 'namespaced';

export type OptionLiteral =
  | { readonly kind: 'literal'; readonly node: ts.LiteralTypeNode }
  | { readonly kind: 'tuple'; readonly elements: readonly ts.TypeNode[] }
  | { readonly kind: 'union' | 'other' | 'unsupported' | 'foreign' | 'namespaced' };

type Settled = 'true' | 'false' | 'boolean';

type Leaf =
  | { readonly kind: 'type'; readonly node: ts.TypeNode }
  | { readonly kind: 'unsupported' | 'enum' | 'foreign' | 'unreadable' | 'notYet' | 'namespaced' };

const isSettled = (value: OptionValue): value is Settled =>
  value === 'true' || value === 'false' || value === 'boolean';

function joinUnion(members: readonly OptionValue[]): OptionValue {
  if (members.includes('unsupported')) return 'unsupported';
  if (members.includes('namespaced')) return 'namespaced';
  const settled = members.filter(isSettled);
  if (settled.length !== members.length) return 'unreadable';
  return new Set(settled).size === 1 ? settled[0]! : 'boolean';
}

function declaresNamespacedType(namespace: ts.Identifier, member: string): boolean {
  return namespace
    .getSourceFile()
    .statements.some(
      (stmt) =>
        ts.isModuleDeclaration(stmt) &&
        stmt.name.text === namespace.text &&
        writtenFile(stmt.name) === writtenFile(namespace) &&
        stmt.body !== undefined &&
        ts.isModuleBlock(stmt.body) &&
        stmt.body.statements.some(
          (inner) =>
            (ts.isTypeAliasDeclaration(inner) || ts.isInterfaceDeclaration(inner)) &&
            inner.name.text === member,
        ),
    );
}

function isEnumName(name: ts.Identifier): boolean {
  return name
    .getSourceFile()
    .statements.some((stmt) => ts.isEnumDeclaration(stmt) && stmt.name.text === name.text);
}

function isGenericAliasName(name: ts.Identifier): boolean {
  return name
    .getSourceFile()
    .statements.some(
      (stmt) =>
        ts.isTypeAliasDeclaration(stmt) &&
        stmt.name.text === name.text &&
        (stmt.typeParameters?.length ?? 0) > 0,
    );
}

function leavesOf(
  type: ts.TypeNode,
  aliases: ReadonlyMap<string, ts.TypeNode>,
  followed: ReadonlySet<string>,
  bindings: Bindings,
): readonly Leaf[] {
  if (ts.isParenthesizedTypeNode(type)) return leavesOf(type.type, aliases, followed, bindings);
  if (ts.isUnionTypeNode(type)) {
    return type.types.flatMap((member) => leavesOf(member, aliases, followed, bindings));
  }
  if (
    ts.isTypeOperatorNode(type) &&
    type.operator === ts.SyntaxKind.ReadonlyKeyword &&
    ts.isTupleTypeNode(type.type)
  ) {
    return [{ kind: 'type', node: type.type }];
  }
  if (
    ts.isIndexedAccessTypeNode(type) ||
    ts.isConditionalTypeNode(type) ||
    ts.isTypeQueryNode(type)
  ) {
    return [{ kind: 'unsupported' }];
  }
  if (ts.isIntersectionTypeNode(type) || ts.isOptionalTypeNode(type) || ts.isRestTypeNode(type))
    return [{ kind: 'notYet' }];
  if (ts.isNamedTupleMember(type) && (type.questionToken ?? type.dotDotDotToken) !== undefined)
    return [{ kind: 'notYet' }];
  if (!ts.isTypeReferenceNode(type)) return [{ kind: 'type', node: type }];
  if (ts.isQualifiedName(type.typeName)) {
    const { left, right } = type.typeName;
    if (!ts.isIdentifier(left)) return [{ kind: 'foreign' }];
    if (isEnumName(left)) return [{ kind: 'enum' }];
    return [{ kind: declaresNamespacedType(left, right.text) ? 'namespaced' : 'foreign' }];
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

function leavesOfOption(type: ts.TypeNode, bindings: Bindings): readonly Leaf[] {
  return leavesOf(type, aliasTargetsOf(type.getSourceFile()), new Set(), bindings);
}

function settledOf(leaf: Leaf): OptionValue {
  if (leaf.kind === 'notYet') return 'unreadable';
  if (leaf.kind !== 'type') return leaf.kind;
  const { node } = leaf;
  if (node.kind === ts.SyntaxKind.BooleanKeyword) return 'boolean';
  if (!ts.isLiteralTypeNode(node)) return 'unreadable';
  if (node.literal.kind === ts.SyntaxKind.TrueKeyword) return 'true';
  return node.literal.kind === ts.SyntaxKind.FalseKeyword ? 'false' : 'unreadable';
}

export function optionValueOf(type: ts.TypeNode, bindings: Bindings = NO_BINDINGS): OptionValue {
  const members = leavesOfOption(type, bindings).map(settledOf);
  return members.length === 1 ? members[0]! : joinUnion(members);
}

function literalNodeOf(leaf: Leaf): ts.LiteralTypeNode | undefined {
  if (leaf.kind !== 'type' || !ts.isLiteralTypeNode(leaf.node)) return undefined;
  const kind = leaf.node.literal.kind;
  const written =
    kind === ts.SyntaxKind.StringLiteral ||
    kind === ts.SyntaxKind.NumericLiteral ||
    kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral;
  return written ? leaf.node : undefined;
}

const sameLiteral = (a: ts.LiteralTypeNode, b: ts.LiteralTypeNode): boolean =>
  a.literal.kind === b.literal.kind &&
  (a.literal as ts.LiteralExpression).text === (b.literal as ts.LiteralExpression).text;

const tupleElementOf = (element: ts.TypeNode): ts.TypeNode =>
  ts.isNamedTupleMember(element) &&
  element.questionToken === undefined &&
  element.dotDotDotToken === undefined
    ? element.type
    : element;

export function optionLiteralOf(
  type: ts.TypeNode,
  bindings: Bindings = NO_BINDINGS,
): OptionLiteral {
  const leaves = leavesOfOption(type, bindings);
  if (leaves.some((leaf) => ['unsupported', 'enum', 'notYet'].includes(leaf.kind)))
    return { kind: 'unsupported' };
  if (leaves.some((leaf) => leaf.kind === 'namespaced')) return { kind: 'namespaced' };
  const only = leaves[0]!;
  if (leaves.length === 1 && only.kind === 'foreign') return { kind: 'foreign' };
  if (leaves.length === 1 && only.kind === 'type' && ts.isTupleTypeNode(only.node)) {
    return { kind: 'tuple', elements: only.node.elements.map(tupleElementOf) };
  }
  const literals = leaves.map(literalNodeOf);
  const written = literals.filter((node): node is ts.LiteralTypeNode => node !== undefined);
  if (written.length !== leaves.length) return { kind: 'other' };
  const first = written[0]!;
  return written.every((node) => sameLiteral(node, first))
    ? { kind: 'literal', node: first }
    : { kind: 'union' };
}
