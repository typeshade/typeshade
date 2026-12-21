import type { Node } from 'typescript/ast';
import {
  isMethodDeclaration,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';
import { isUnionType, type Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';

export function contextualPropertiesOf(
  view: ProgramView,
  node: Node,
): readonly Symbol[] | undefined {
  const element = node.parent;
  if (
    !(
      isPropertyAssignment(element) ||
      isShorthandPropertyAssignment(element) ||
      isMethodDeclaration(element)
    ) ||
    element.name !== node ||
    !isObjectLiteralExpression(element.parent)
  ) {
    return undefined;
  }
  const contextual = view.checker.getContextualType(element.parent);
  const name = (node as { text?: string }).text;
  if (contextual === undefined || name === undefined) return undefined;
  const types = isUnionType(contextual) ? contextual.getTypes() : [contextual];
  const found = types.flatMap((type) => type.getProperty(name) ?? []);
  return found.filter(
    (symbol, index) => found.findIndex((other) => other.id === symbol.id) === index,
  );
}
