import type { Expr } from './nodes.js';

export const isConsoleCall = (e: Expr): boolean =>
  e.op === 'call' && e.declRef === undefined && e.fn.startsWith('console.');
