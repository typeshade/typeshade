import type { Node } from 'typescript/ast';
import { isDecorator, isFunctionDeclaration } from 'typescript/ast/is';
import { ATTRIBUTE_DECORATORS, STAGE_DECORATORS } from '../../compiler/ts/decorated-form.js';

const ENTRY_DECORATOR_NAMES: readonly string[] = [...STAGE_DECORATORS, ...ATTRIBUTE_DECORATORS];

export const DECORATOR_NAMES: readonly string[] = [...ENTRY_DECORATOR_NAMES, 'pure'];

export function decoratorNamesAt(slot: Node): readonly string[] {
  let node: Node | undefined = slot;
  while (node !== undefined && !isDecorator(node)) node = node.parent;
  const marked = node?.parent;
  return marked !== undefined && isFunctionDeclaration(marked) && marked.body === undefined
    ? DECORATOR_NAMES
    : ENTRY_DECORATOR_NAMES;
}
