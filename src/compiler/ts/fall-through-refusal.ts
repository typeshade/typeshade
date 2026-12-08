import ts from 'typescript';

export const FALL_THROUGH_TAIL =
  'but a path reaches the end of its body without a "return". Return a value on every path.';

export const ENDLESS_LOOP_TAIL =
  'but its body holds a loop that never exits, and a function needs a "return" after such a loop. Write a "return" after the loop.';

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
