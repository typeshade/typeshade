import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isConditionalExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import { writtenStaticFields } from '../class-names.js';
import { loweredTypeOf } from '../symbols.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { writtenMemberName } from '../class-names/member-names.js';

const DIVISIONS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

type IsTyped = (node: Expression) => boolean;

function isUnsigned(node: Expression): boolean {
  const type = loweredTypeOf(node.getSourceFile(), node);
  return type?.kind === 'vec'
    ? type.elem === 'u32'
    : type?.kind === 'scalar' && type.scalar === 'u32';
}

function besideTypedPeer(node: Expression, isTyped: IsTyped): boolean {
  const parent = node.parent;
  if (isParenthesizedExpression(parent)) return besideTypedPeer(parent, isTyped);
  if (isBinaryExpression(parent)) {
    if (isTyped(parent.left === node ? parent.right : parent.left)) return true;
    return !DIVISIONS.has(parent.operatorToken.kind) && besideTypedPeer(parent, isTyped);
  }
  if (isConditionalExpression(parent) && parent.condition !== node) {
    if (isTyped(parent.whenTrue === node ? parent.whenFalse : parent.whenTrue)) return true;
    return besideTypedPeer(parent, isTyped);
  }
  if (isCallExpression(parent) && isIdentifier(parent.expression)) {
    return parent.arguments.some((a) => a !== node && isTyped(a));
  }
  return false;
}

export function constantStaticInitializer(
  member: Node,
  read: Expression,
  isTyped: IsTyped,
): Expression | undefined {
  if (!isPropertyDeclaration(member) || !isStaticMember(member)) return undefined;
  const owner = member.parent;
  if (!isClassDeclaration(owner) || owner.name === undefined) return undefined;
  const field = `${owner.name.text}.${writtenMemberName(member.name) ?? ''}`;
  if (writtenStaticFields(member.getSourceFile()).has(field)) return undefined;
  return besideTypedPeer(read, (peer) => isTyped(peer) && isUnsigned(peer))
    ? member.initializer
    : undefined;
}
