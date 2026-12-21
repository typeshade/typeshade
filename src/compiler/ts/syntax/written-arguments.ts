import type { Expression } from 'typescript/ast';
import { isCallExpression, isNewExpression } from 'typescript/ast/is';

export const writtenArgumentsOf = (node: Expression): readonly Expression[] =>
  isCallExpression(node) || isNewExpression(node) ? (node.arguments ?? []) : [];
