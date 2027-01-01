import type {
  BindingName,
  Identifier,
  Node,
  ObjectBindingPattern,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBindingElement,
  isIdentifier,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { takersOf, writtenParts, type Taker } from '../patterns/written-parts.js';
import { isShorthandProperty } from '../syntax/shorthand-property.js';
import { isWrapper } from '../syntax/wrapper.js';
import type { Use } from './uses.js';

export function isShorthandBinding(id: Identifier): boolean {
  const { parent } = id;
  return (
    isBindingElement(parent) &&
    parent.name === id &&
    parent.propertyName === undefined &&
    isObjectBindingPattern(parent.parent)
  );
}

export const isBindingKey = (id: Identifier): boolean =>
  isShorthandBinding(id) || (isBindingElement(id.parent) && id.parent.propertyName === id);

interface Over<Name extends BindingName> {
  readonly decl: VariableDeclaration;
  readonly names: readonly Name[];
}

function namesOver(source: Node): Over<BindingName> | undefined {
  let at = source;
  while (isWrapper(at.parent)) at = at.parent;
  const { parent } = at;
  if (isVariableDeclaration(parent))
    return parent.initializer === at ? { decl: parent, names: [parent.name] } : undefined;
  const isProperty = isPropertyAssignment(parent) || isShorthandProperty(parent);
  const literal = isProperty ? parent.parent : parent;
  if (!isObjectLiteralExpression(literal) && !isArrayLiteralExpression(literal)) return undefined;
  const outer = namesOver(literal);
  const key = writtenParts(literal)?.find((part) => part.value === at)?.key;
  if (outer === undefined || key === undefined) return undefined;
  const isObject = isObjectLiteralExpression(literal);
  const patterns = outer.names.flatMap((name) =>
    isIdentifier(name) || isObjectBindingPattern(name) !== isObject ? [] : [name],
  );
  if (patterns.length !== outer.names.length) return undefined;
  const names = patterns.flatMap(takersOf).filter((taker) => taker.key === key);
  return { decl: outer.decl, names: names.map((taker) => taker.name) };
}

export function patternsOver(source: Node): Over<ObjectBindingPattern> | undefined {
  const over = namesOver(source);
  if (over === undefined || over.names.length === 0) return undefined;
  return over.names.every(isObjectBindingPattern) ? { ...over, names: over.names } : undefined;
}

export function takersFrom(module: Identifier): readonly Taker[] | undefined {
  return patternsOver(module)?.names.flatMap(takersOf);
}

export function moduleLiteral(
  module: Identifier,
  uses: readonly Use[],
  emittedName: (use: Use) => string,
): string {
  const parts = new Map(uses.map((use) => [use.key, emittedName(use)]));
  const fields = [...parts].map(([key, name]) => `${JSON.stringify(key)}: ${name}`);
  return withShorthandKey(module, `{ ${fields.join(', ')} }`);
}

export const withShorthandKey = (node: Node, text: string): string =>
  isShorthandProperty(node.parent) ? `${node.getText()}: ${text}` : text;
