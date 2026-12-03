import type { Stmt } from '../../ir/nodes.js';

export function containsBreak(body: readonly Stmt[]): boolean {
  return body.some(
    (s) =>
      s.s === 'break' ||
      (s.s === 'if' &&
        (s.arms.some((a) => containsBreak(a.body)) ||
          (s.elseBody !== undefined && containsBreak(s.elseBody)))),
  );
}
