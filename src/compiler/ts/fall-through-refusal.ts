import type { Node, Statement } from 'typescript/ast';
import {
  findAncestor,
  isClassLikeDeclaration,
  isFunctionLike,
  isReturnStatement,
  isThrowStatement,
} from 'typescript/ast/is';
import { nodeRunSet } from './source-file/run-state.js';

export const FALL_THROUGH_TAIL =
  'but a path reaches the end of its body without a "return". Return a value on every path.';

const refusedReturnIn = nodeRunSet<Node>();

const holdsReturn = (node: Node): boolean =>
  isReturnStatement(node) ||
  isThrowStatement(node) ||
  (!isFunctionLike(node) &&
    !isClassLikeDeclaration(node) &&
    node.forEachChild((c) => holdsReturn(c) || undefined) === true);

export function noteRefusedStatement(statement: Statement): void {
  if (!holdsReturn(statement)) return;
  const owner = findAncestor(statement.parent, isFunctionLike);
  if (owner !== undefined) refusedReturnIn.add(owner);
}

export const leavesBodyShort = (fn: Node): boolean => refusedReturnIn.has(fn);
