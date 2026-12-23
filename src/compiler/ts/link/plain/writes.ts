import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isDeleteExpression,
  isElementAccessExpression,
  isForInStatement,
  isForOfStatement,
  isIdentifier,
  isNonNullExpression,
  isNumericLiteral,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isSpreadElement,
  isStringLiteral,
  isTypeAssertion,
} from 'typescript/ast/is';
import { declaresLocally } from './local-names.js';

export interface Write {
  readonly line: number;
  readonly target: string;
}

const MUTATORS = new Set([
  'copyWithin',
  'fill',
  'pop',
  'push',
  'reverse',
  'shift',
  'sort',
  'splice',
  'unshift',
]);

export function wrapped(node: Node): Node | undefined {
  return isParenthesizedExpression(node) ||
    isAsExpression(node) ||
    isSatisfiesExpression(node) ||
    isNonNullExpression(node) ||
    isTypeAssertion(node)
    ? node.expression
    : undefined;
}

const PICKING = new Set([
  SyntaxKind.BarBarToken,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.QuestionQuestionToken,
]);

function rootsOf(node: Node): Node[] {
  const inner = wrapped(node);
  if (inner !== undefined) return rootsOf(inner);
  if (isPropertyAccessExpression(node) || isElementAccessExpression(node)) {
    return rootsOf(node.expression);
  }
  if (isConditionalExpression(node)) {
    return [...rootsOf(node.whenTrue), ...rootsOf(node.whenFalse)];
  }
  if (isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    if (PICKING.has(operator)) return [...rootsOf(node.left), ...rootsOf(node.right)];
    return rootsOf(node.right);
  }
  if (isArrayLiteralExpression(node)) return node.elements.flatMap((e) => rootsOf(e));
  if (isObjectLiteralExpression(node)) {
    return node.properties.flatMap((p) => (isPropertyAssignment(p) ? rootsOf(p.initializer) : []));
  }
  return [node];
}

interface MemberCall {
  readonly object: Node;
  readonly name: string | undefined;
}

function memberCall(callee: Node): MemberCall | undefined {
  const inner = wrapped(callee);
  if (inner !== undefined) return memberCall(inner);
  if (isPropertyAccessExpression(callee)) {
    return { object: callee.expression, name: callee.name.text };
  }
  if (!isElementAccessExpression(callee)) return undefined;
  const key = callee.argumentExpression;
  const literal = isStringLiteral(key) || isNumericLiteral(key);
  return { object: callee.expression, name: literal ? key.text : undefined };
}

const mayMutate = (name: string | undefined): boolean => name === undefined || MUTATORS.has(name);

function calledOn(node: CallExpression): Node[] {
  const call = memberCall(node.expression);
  if (call === undefined) return [];
  if (mayMutate(call.name)) return [call.object];
  if (call.name !== 'call' && call.name !== 'apply') return [];
  const method = memberCall(call.object);
  if (method === undefined || !mayMutate(method.name)) return [];
  return [...node.arguments.slice(0, 1), method.object];
}

function targetsOf(node: Node): Node[] {
  const inner = wrapped(node);
  if (inner !== undefined) return targetsOf(inner);
  if (isArrayLiteralExpression(node)) return node.elements.flatMap((e) => targetsOf(e));
  if (isObjectLiteralExpression(node)) {
    return node.properties.flatMap((p) =>
      isPropertyAssignment(p)
        ? targetsOf(p.initializer)
        : isShorthandPropertyAssignment(p)
          ? [p.name]
          : isSpreadAssignment(p)
            ? targetsOf(p.expression)
            : [],
    );
  }
  if (isSpreadElement(node)) return targetsOf(node.expression);
  if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken) {
    return targetsOf(node.left);
  }
  return [node];
}

function writtenBy(node: Node): Node[] {
  if (isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    return operator >= SyntaxKind.FirstAssignment && operator <= SyntaxKind.LastAssignment
      ? targetsOf(node.left)
      : [];
  }
  if (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) {
    const steps =
      node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken;
    return steps ? [node.operand] : [];
  }
  if (isDeleteExpression(node)) return [node.expression];
  if (isForOfStatement(node) || isForInStatement(node)) {
    return node.initializer.kind === SyntaxKind.VariableDeclarationList
      ? []
      : targetsOf(node.initializer);
  }
  return isCallExpression(node) ? calledOn(node) : [];
}

export const writeAt = (sf: SourceFile, target: Node): Write => ({
  line: sf.getLineAndCharacterOfPosition(target.getStart(sf)).line + 1,
  target: sf.text.slice(target.getStart(sf), target.getEnd()),
});

export function writesOf(sf: SourceFile): ReadonlyMap<string, Write> {
  const writes = new Map<string, Write>();
  const visit = (node: Node): void => {
    for (const target of writtenBy(node)) {
      for (const root of rootsOf(target)) {
        if (!isIdentifier(root) || writes.has(root.text) || declaresLocally(root, root.text)) {
          continue;
        }
        writes.set(root.text, writeAt(sf, target));
      }
    }
    node.forEachChild((child) => void visit(child));
  };
  visit(sf);
  return writes;
}

export const isWritten = (node: Node): boolean => writtenBy(node.parent).includes(node);
