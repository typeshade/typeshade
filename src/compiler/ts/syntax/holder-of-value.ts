import type { Node } from 'typescript/ast';
import { isParenthesizedExpression, isSatisfiesExpression } from 'typescript/ast/is';

export function holderOfValue(node: Node): Node {
  let at = node.parent;
  while (at !== undefined && (isParenthesizedExpression(at) || isSatisfiesExpression(at))) {
    at = at.parent;
  }
  return at;
}
