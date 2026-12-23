// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../../core/ir/nodes.js';

export const CELL_MAKER = 'cell_new_';

export const calledFunction = (e: Expr): string | undefined =>
  e.op === 'call' && (e.declRef !== undefined || e.fn.startsWith(CELL_MAKER)) ? e.fn : undefined;
