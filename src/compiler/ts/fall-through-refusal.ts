import { ts } from './api/index.js';

export const FALL_THROUGH_TAIL =
  'but a path reaches the end of its body without a "return". Return a value on every path.';

const refusedReturnIn = new WeakSet<ts.Node>();

const holdsReturn = (node: ts.Node): boolean =>
  ts.isReturnStatement(node) ||
  ts.isThrowStatement(node) ||
  (!ts.isFunctionLike(node) &&
    !ts.isClassLike(node) &&
    ts.forEachChild(node, (c) => holdsReturn(c) || undefined) === true);

export function noteRefusedStatement(statement: ts.Statement): void {
  if (!holdsReturn(statement)) return;
  const owner = ts.findAncestor(statement.parent, ts.isFunctionLike);
  if (owner !== undefined) refusedReturnIn.add(owner);
}

export const leavesBodyShort = (fn: ts.Node): boolean => refusedReturnIn.has(fn);
