// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../../core/ir/nodes.js';
import { isCellMaker } from './registry.js';

export const calledFunction = (e: Expr): string | undefined =>
  e.op === 'call' && (e.declRef !== undefined || isCellMaker(e.fn)) ? e.fn : undefined;
