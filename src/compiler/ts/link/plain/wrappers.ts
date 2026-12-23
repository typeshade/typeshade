import type { Expression, Node } from 'typescript/ast';
import {
  isAsExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isSatisfiesExpression,
  isTypeAssertion,
} from 'typescript/ast/is';

export type Wrapper = Node & { readonly expression: Expression };

export const isWrapper = (node: Node): node is Wrapper =>
  isParenthesizedExpression(node) ||
  isAsExpression(node) ||
  isSatisfiesExpression(node) ||
  isNonNullExpression(node) ||
  isTypeAssertion(node);
