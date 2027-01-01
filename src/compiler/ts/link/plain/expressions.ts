import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isBigIntLiteral,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNewExpression,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isStringLiteral,
  isTemplateExpression,
  isTypeOfExpression,
  isVoidExpression,
} from 'typescript/ast/is';
import { arrayOf, objectOf } from './literals.js';
import { memberOf, propertyKeyOf } from './members.js';
import { binary, unary } from './operators.js';
import { isCompound, isRefused, needsRun } from './values.js';
import type { Value } from './values.js';
import { isWrapper } from '../../syntax/wrapper.js';

export interface ExpressionContext {
  readonly sf: SourceFile;
  read(name: Identifier): Value;
}

export function evaluate(node: Expression, context: ExpressionContext): Value {
  const inner = (child: Expression): Value => evaluate(child, context);
  if (isWrapper(node)) return inner(node.expression);
  if (isNumericLiteral(node)) return Number(node.text);
  if (isBigIntLiteral(node)) return BigInt(node.text.replace(/n$/, ''));
  if (isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (node.kind === SyntaxKind.TrueKeyword) return true;
  if (node.kind === SyntaxKind.FalseKeyword) return false;
  if (node.kind === SyntaxKind.NullKeyword) return null;
  if (isIdentifier(node)) return context.read(node);
  if (
    node.kind === SyntaxKind.ArrowFunction ||
    node.kind === SyntaxKind.FunctionExpression ||
    node.kind === SyntaxKind.ClassExpression
  ) {
    return { of: node.kind === SyntaxKind.ClassExpression ? 'class' : 'function' };
  }
  if (node.kind === SyntaxKind.ArrayLiteralExpression) return arrayOf(node, context);
  if (node.kind === SyntaxKind.ObjectLiteralExpression) return objectOf(node, context);
  if (isPropertyAccessExpression(node)) {
    const target = inner(node.expression);
    if (node.questionDotToken !== undefined && (target === null || target === undefined)) {
      return undefined;
    }
    return memberOf(target, node.name.text);
  }
  if (isElementAccessExpression(node)) {
    const target = inner(node.expression);
    const argument = inner(node.argumentExpression);
    if (isRefused(argument)) return argument;
    const key = propertyKeyOf(argument);
    return key === undefined
      ? needsRun('it reads a member by a key that is not a string or a number')
      : memberOf(target, key);
  }
  if (isPrefixUnaryExpression(node)) {
    const result = unary(node.operator, inner(node.operand));
    return result === 'no-operator' ? unreadable(node, context) : result;
  }
  if (isTypeOfExpression(node)) return typeOf(inner(node.expression));
  if (isVoidExpression(node)) {
    const operand = inner(node.expression);
    return isRefused(operand) ? operand : undefined;
  }
  if (isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    const left = inner(node.left);
    if (isRefused(left)) return left;
    if (operator === SyntaxKind.AmpersandAmpersandToken) return left ? inner(node.right) : left;
    if (operator === SyntaxKind.BarBarToken) return left ? left : inner(node.right);
    if (operator === SyntaxKind.QuestionQuestionToken) return left ?? inner(node.right);
    if (operator === SyntaxKind.CommaToken) return inner(node.right);
    const result = binary(operator, left, inner(node.right));
    return result === 'no-operator' ? unreadable(node, context) : result;
  }
  if (isConditionalExpression(node)) {
    const condition = inner(node.condition);
    if (isRefused(condition)) return condition;
    return inner(condition ? node.whenTrue : node.whenFalse);
  }
  if (isTemplateExpression(node)) {
    let text = node.head.text;
    for (const span of node.templateSpans) {
      const value = inner(span.expression);
      if (isRefused(value)) return value;
      if (isCompound(value)) return needsRun('it converts an object to a string');
      text += `${String(value)}${span.literal.text}`;
    }
    return text;
  }
  if (isCallExpression(node)) return call(node, context);
  if (isNewExpression(node))
    return needsRun(`it calls "new ${written(node.expression, context)}()"`);
  return unreadable(node, context);
}

function call(node: Expression, context: ExpressionContext): Value {
  if (!isCallExpression(node)) return unreadable(node, context);
  const callee = evaluate(node.expression, context);
  const calls = needsRun(`it calls "${written(node.expression, context)}()"`);
  if (!isCompound(callee) || callee.of !== 'function' || callee.builtin === undefined) {
    return isRefused(callee) && (callee.kind === 'written' || callee.kind === 'global')
      ? callee
      : calls;
  }
  const values: Value[] = [];
  const list = arrayOf({ elements: node.arguments }, context);
  if (isRefused(list)) return list;
  for (const value of (list as { items: readonly Value[] }).items) {
    if (isRefused(value)) return value;
    if (isCompound(value)) return needsRun('it converts an object to a number');
    values.push(value);
  }
  try {
    return callee.builtin(...values) as Value;
  } catch (error) {
    return needsRun(`it throws ${(error as Error).name}`);
  }
}

function typeOf(value: Value): Value {
  if (!isCompound(value)) return typeof value;
  if (value.of === 'refused') return value;
  return value.of === 'function' || value.of === 'class' ? 'function' : 'object';
}

const written = (node: Node, context: ExpressionContext): string =>
  context.sf.text.slice(node.getStart(context.sf), node.getEnd());

const unreadable = (node: Node, context: ExpressionContext): Value =>
  needsRun(`it needs a run of "${written(node, context)}"`);
