// Implements: Rule 5.6 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../core/ir/nodes.js';

export interface NodeMark<T> {
  readonly of: (e: Expr) => T | undefined;
  readonly put: (e: Expr, value: T) => Expr;
}

export function nodeMark<T>(name: string): NodeMark<T> {
  const key = Symbol(name);
  const marks = (e: Expr): Record<symbol, T | undefined> =>
    e as unknown as Record<symbol, T | undefined>;
  return {
    of: (e) => marks(e)[key],
    put: (e, value) => {
      marks(e)[key] = value;
      return e;
    },
  };
}
