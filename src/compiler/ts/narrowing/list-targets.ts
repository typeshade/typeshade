import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  Node,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isForOfStatement,
  isIdentifier,
  isObjectLiteralExpression,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { takesAbsent, type NarrowingOf } from './absent-sources.js';
import { skipParens } from './paths.js';

const tables = fileRunTable<ReadonlySet<string>>();

function targetsIn(sourceFile: SourceFile): ReadonlySet<string> {
  const names = new Set<string>();
  const everyName = (n: Node): void => {
    if (isIdentifier(n)) names.add(n.text);
    n.forEachChild(everyName);
  };
  const isList = (n: Node): boolean => isArrayLiteralExpression(n) || isObjectLiteralExpression(n);
  const visit = (n: Node): void => {
    if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken) {
      const target = skipParens(n.left);
      if (isList(target)) everyName(target);
    }
    if (isForOfStatement(n) && isList(n.initializer)) everyName(n.initializer);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return names;
}

export function isListTarget(
  place: Identifier | PropertyAccessExpression,
  sourceFile: SourceFile,
): boolean {
  let names = tables.get(sourceFile);
  if (names === undefined) tables.set(sourceFile, (names = targetsIn(sourceFile)));
  return names.has(isIdentifier(place) ? place.text : place.name.text);
}

export const takesCleared = (
  value: Expression,
  sourceFile: SourceFile,
  narrowingOf: NarrowingOf,
): boolean =>
  takesAbsent(value, (id) => (isListTarget(id, sourceFile) ? undefined : narrowingOf(id)));
