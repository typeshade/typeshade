import type { Expr } from '../ir/nodes.js';

export function typingOperands(e: Expr): readonly Expr[] | undefined {
  switch (e.op) {
    case 'binop':
      return e.bop === '<<' || e.bop === '>>' ? [e.a] : [e.a, e.b];
    case 'unop':
      return [e.a];
    case 'call':
      return e.fn === '~' && e.args.length === 1 ? e.args : undefined;
    default:
      return undefined;
  }
}
