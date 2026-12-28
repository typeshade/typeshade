import type { Expr, Stmt } from '../../ir/nodes.js';
import { BOOL, eq, vref } from './expressions.js';

const literal = (value: boolean): Expr => ({ op: 'lit', type: BOOL, value });

export function testsApart(
  s: Stmt,
  stores: (test: Expr) => boolean,
  fresh: () => string,
): readonly Stmt[] | undefined {
  if (s.s === 'if') {
    const at = s.arms.findIndex(({ cond }) => stores(cond));
    if (at === -1) return undefined;
    const arms = s.arms.slice(at);
    if (at > 0) return [{ ...s, arms: s.arms.slice(0, at), elseBody: [{ ...s, arms }] }];
    const name = fresh();
    const first = { ...arms[0]!, cond: vref(name, BOOL) };
    return [
      { s: 'let', name, expr: arms[0]!.cond },
      { ...s, arms: [first, ...arms.slice(1)] },
    ];
  }
  if (s.s === 'switch' && stores(s.scrut)) {
    const name = fresh();
    return [
      { s: 'let', name, expr: s.scrut },
      { ...s, scrut: vref(name, s.scrut.type) },
    ];
  }
  if (s.s === 'for' && stores(s.cond)) {
    const name = fresh();
    const { init, update } = s;
    const leaves: Stmt = {
      s: 'if',
      arms: [{ cond: eq(vref(name, BOOL), literal(false)), body: [{ s: 'break' }] }],
    };
    const body: Stmt[] = [{ s: 'let', name, expr: s.cond }, leaves, ...s.body];
    return [{ s: 'for', init, cond: literal(true), update, body }];
  }
  return undefined;
}
