import type { BindingName, Node } from 'typescript/ast';
import { isBindingElement, isIdentifier } from 'typescript/ast/is';
import type { Tracked } from './state.js';

export function declarePattern(
  pattern: BindingName,
  into: Map<string, Tracked | null>,
  isConst: boolean,
): void {
  const each = (n: Node): void => {
    if (isBindingElement(n) && n.name !== undefined && isIdentifier(n.name)) {
      into.set(n.name.text, { name: n.name.text, isConst });
    }
    n.forEachChild(each);
  };
  each(pattern);
}
