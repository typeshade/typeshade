import type { Expr } from '../../../core/ir/nodes.js';
import { constValue, type Env } from '../../../core/passes/const-value.js';
import { intElemOf } from '../../../core/passes/opt/expr-utils.js';
import type { LoweringScope } from '../context.js';

const EXACT_FLOAT_CALLS: ReadonlySet<string> = new Set(
  'abs,ceil,f32,floor,max,min,sign,sqrt,trunc'.split(','),
);

const convertsFloat = (e: Extract<Expr, { op: 'call' }>): boolean =>
  (e.fn === 'i32' || e.fn === 'u32') && e.args.some((a) => intElemOf(a.type) === undefined);

function roundsNowhere(e: Expr, scope: LoweringScope): boolean {
  const consts = {
    get: (name: string) => {
      const value = scope.resolveIr(name)?.constValue;
      return typeof value === 'number' ? [value] : undefined;
    },
  } as Env['consts'];
  const [wide, narrow] = [Number, Math.fround].map(
    (round) => constValue(e, { consts, round })?.[0],
  );
  return wide !== undefined && wide === narrow && wide === Math.fround(wide);
}

export function sameOnEveryTarget(e: Expr, scope: LoweringScope): boolean {
  const exact = (x: Expr): boolean => sameOnEveryTarget(x, scope);
  const isInt = intElemOf(e.type) !== undefined;
  switch (e.op) {
    case 'lit':
    case 'constref':
      return isInt || roundsNowhere(e, scope);
    case 'unop':
      return exact(e.a);
    case 'binop':
      return exact(e.a) && exact(e.b) && (isInt || roundsNowhere(e, scope));
    case 'call':
      if (convertsFloat(e) || !e.args.every(exact)) return false;
      return isInt || (EXACT_FLOAT_CALLS.has(e.fn) && roundsNowhere(e, scope));
    default:
      return false;
  }
}
