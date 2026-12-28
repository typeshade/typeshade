// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expression, Node } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isFunctionExpression,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import { f32T, voidT } from '../../../../core/ir/types.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import { functionValueT } from '../registry.js';
import { declaredFunction } from './nearest.js';
import { comparedFunction, originAt } from './origin.js';
import { unwrapped } from './unwrapped.js';

const written = (side: Expression): Node | undefined => {
  const at = unwrapped(side);
  return declaredFunction(at, () => undefined) ?? ownFunction(at);
};

const ownFunction = (x: Expression): Node | undefined =>
  isArrowFunction(x) || isFunctionExpression(x) ? x : undefined;

export function comparedDeclaration(node: Node): Expr {
  return comparedFunction(functionValueT({ params: [f32T], ret: voidT }), originAt(node));
}

export function constantSide(side: Expression): Expr | undefined {
  let at: Node = side;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const whole = at.parent;
  if (!isBinaryExpression(whole)) return undefined;
  if (![whole.left, whole.right].every(written)) return undefined;
  return comparedDeclaration(written(side)!);
}
