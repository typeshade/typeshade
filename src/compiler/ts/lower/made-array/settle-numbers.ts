// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { settledExpr, settledStmt } from '../../settle-constants.js';
import { type GrownLoop, type GrownTerm, madeArrayOf, setMadeArray } from './registry.js';

const settledLoop = <L extends GrownLoop>(loop: L): L => ({
  ...loop,
  low: settledExpr(loop.low),
  high: settledExpr(loop.high),
});

const settledTerm = ({ inner, when, ...term }: GrownTerm): GrownTerm => ({
  ...settledLoop(term),
  ...(inner && { inner: inner.map(settledLoop) }),
  ...(when && { when: settledExpr(when) }),
});

export function settleMadeNumbers(funcs: readonly FuncDecl[]): void {
  for (const f of funcs) {
    const made = madeArrayOf(f);
    if (made === undefined) continue;
    const { length, fill, capacity } = made;
    setMadeArray(f, {
      ...made,
      ...(length && { length: settledExpr(length) }),
      ...(fill && { fill: settledExpr(fill) }),
      ...(capacity && { capacity: capacity.map(settledTerm) }),
      prelude: made.prelude.map(settledStmt),
    });
  }
}
