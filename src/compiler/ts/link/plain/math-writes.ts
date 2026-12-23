import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isElementAccessExpression,
  isIdentifier,
  isObjectBindingPattern,
  isPropertyAccessExpression,
  isSpreadAssignment,
  isStringLiteral,
  isTypeOfExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { declaresLocally } from './local-names.js';
import { valueIdentifiers } from './value-uses.js';
import { isWritten, wrapped, writeAt } from './writes.js';
import type { Write } from './writes.js';

const HOSTS = new Set(['globalThis', 'window', 'self', 'global']);

const isAccessOf = (parent: Node, object: Node): boolean =>
  (isPropertyAccessExpression(parent) || isElementAccessExpression(parent)) &&
  parent.expression === object;

function throughHost(node: Node): Node | undefined {
  const parent = node.parent;
  if (isPropertyAccessExpression(parent)) {
    return parent.expression === node && parent.name.text === 'Math' ? parent : undefined;
  }
  if (!isElementAccessExpression(parent) || parent.expression !== node) return undefined;
  const key = parent.argumentExpression;
  return isStringLiteral(key) && key.text === 'Math' ? parent : undefined;
}

function readsAlone(node: Node): boolean {
  const parent = node.parent;
  if (isTypeOfExpression(parent) || isSpreadAssignment(parent)) return true;
  if (isBinaryExpression(parent)) {
    return parent.operatorToken.kind === SyntaxKind.InKeyword && parent.right === node;
  }
  return (
    isVariableDeclaration(parent) &&
    parent.initializer === node &&
    isObjectBindingPattern(parent.name) &&
    parent.name.elements.every((element) => element.dotDotDotToken === undefined)
  );
}

function changedBy(math: Node): Node | undefined {
  let node = math;
  let accessed = false;
  for (;;) {
    if (isWritten(node)) return node;
    const parent = node.parent;
    if (isAccessOf(parent, node)) accessed = true;
    else if (wrapped(parent) !== node) break;
    node = parent;
  }
  return accessed || readsAlone(node) ? undefined : math;
}

export function mathWriteOf(sf: SourceFile): Write | undefined {
  let found: Write | undefined;
  valueIdentifiers(sf, (id) => {
    if (found !== undefined || declaresLocally(id, id.text)) return;
    const math =
      id.text === 'Math' && isIdentifier(id)
        ? id
        : HOSTS.has(id.text)
          ? throughHost(id)
          : undefined;
    const changed = math === undefined ? undefined : changedBy(math);
    if (changed !== undefined) found = writeAt(sf, changed);
  });
  return found;
}
