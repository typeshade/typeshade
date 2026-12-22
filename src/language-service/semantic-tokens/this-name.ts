import type { Node } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';

// Why: 7.1 parses the name of a `this` parameter as an identifier, and the 5.6 classifier gave it the keyword type.
export function isThisName(node: Node): boolean {
  return isIdentifier(node) && node.text === 'this';
}
