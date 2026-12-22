import {
  isArrayLiteralExpression,
  isIdentifier,
  isStringLiteralLikeNode,
  isVariableStatement,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../src/compiler/ts/program/source-file.js';

export const TEST_GROUPS_PATH = 'scripts/test-groups.ts';

export const KNOWN_PATH_LISTS: readonly string[] = [
  'MOCKS',
  'FP64',
  'NO_INLINING',
  'NO_INLINING_MOCKS',
  'NODE',
  'NODE_PRELOAD',
];

export function pathLists(text: string | undefined): Map<string, string[]> {
  const lists = new Map<string, string[]>();
  if (text === undefined) return lists;
  const source = parseSourceFile(TEST_GROUPS_PATH, text);
  for (const statement of source.statements) {
    if (!isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const initializer = declaration.initializer;
      if (
        !isIdentifier(declaration.name) ||
        !initializer ||
        !isArrayLiteralExpression(initializer)
      ) {
        continue;
      }
      const strings = initializer.elements.filter(isStringLiteralLikeNode).map((e) => e.text);
      if (strings.length > 0) lists.set(declaration.name.text, strings);
    }
  }
  return lists;
}

export function listedPaths(...texts: (string | undefined)[]): Set<string> {
  const listed = new Set<string>();
  for (const text of texts) {
    for (const paths of pathLists(text).values()) for (const path of paths) listed.add(path);
  }
  return listed;
}
