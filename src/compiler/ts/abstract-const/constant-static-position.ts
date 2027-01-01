import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyDeclaration,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { loweredTypeOf } from '../symbols.js';
import { isCodeSignature } from '../syntax/code-signature.js';
import { calleeAt } from './callee-at.js';
import { ARITH, BITWISE, writtenResultText, writtenTypeText } from './written-syntax.js';
import { isAssertion } from '../syntax/wrapper.js';

const DIVISIONS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

export type IsTyped = (node: Expression) => boolean;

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

const isInteger = (type: string | undefined): boolean => type === 'u32' || type === 'i32';

function resultTypeAt(node: Node): string | undefined {
  let f: Node | undefined = node.parent;
  while (f !== undefined && !isCodeSignature(f)) f = f.parent;
  return f === undefined ? undefined : writtenResultText(f, node.getSourceFile());
}

function parameterType(call: CallExpression, argument: Expression): string | undefined {
  if (!isIdentifier(call.expression)) return undefined;
  const p = calleeAt(call.expression.text, call)?.parameters[call.arguments.indexOf(argument)];
  return p === undefined ? undefined : writtenTypeText(p, p.getSourceFile());
}

function reachesWrittenInteger(node: Expression): boolean {
  const parent = node.parent;
  if (isParenthesizedExpression(parent) || isPrefixUnaryExpression(parent)) {
    return reachesWrittenInteger(parent);
  }
  if (isConditionalExpression(parent)) {
    return parent.condition !== node && reachesWrittenInteger(parent);
  }
  if (isBinaryExpression(parent)) {
    const op = parent.operatorToken.kind;
    const keeps = (ARITH.has(op) || BITWISE.has(op)) && !DIVISIONS.has(op);
    return keeps && reachesWrittenInteger(parent);
  }
  if (isVariableDeclaration(parent) || isPropertyDeclaration(parent)) {
    return isInteger(writtenTypeText(parent, parent.getSourceFile()));
  }
  if (isAssertion(parent)) return isInteger(parent.type.getText());
  if (isReturnStatement(parent)) return isInteger(resultTypeAt(parent));
  return isCallExpression(parent) && isInteger(parameterType(parent, node));
}

export const readsConstantStatic = (read: Expression, isTyped: IsTyped): boolean =>
  reachesWrittenInteger(read) || besideTypedPeer(read, (peer) => isTyped(peer) && isUnsigned(peer));
