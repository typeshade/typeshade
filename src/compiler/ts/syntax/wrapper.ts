import type {
  AsExpression,
  Node,
  NonNullExpression,
  ParenthesizedExpression,
  SatisfiesExpression,
  TypeAssertion,
} from 'typescript/ast';
import {
  isAsExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isSatisfiesExpression,
  isTypeAssertion,
} from 'typescript/ast/is';

export type Assertion = AsExpression | TypeAssertion;

export const isAssertion = (node: Node): node is Assertion =>
  isAsExpression(node) || isTypeAssertion(node);

export type Wrapper = Assertion | NonNullExpression | ParenthesizedExpression | SatisfiesExpression;

export const isWrapper = (node: Node): node is Wrapper =>
  isParenthesizedExpression(node) ||
  isNonNullExpression(node) ||
  isSatisfiesExpression(node) ||
  isAssertion(node);
