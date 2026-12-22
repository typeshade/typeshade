import { logicalTypeKey as typeKey } from './optional.js';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { f32T, f64T, isF64 } from '../../core/ir/types.js';

import { authorTypeText } from './context.js';
import type { ExpandId } from './math-expand-id.js';

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const call = (fn: string, type: ShaderType, args: readonly Expr[]): Expr => ({
  op: 'call',
  type,
  fn,
  args,
});
const bin = (bop: '+' | '-' | '*' | '/', a: Expr, b: Expr): Expr => ({
  op: 'binop',
  type: a.type,
  bop,
  a,
  b,
});

export const EXPAND_ARITY: Readonly<Record<ExpandId, readonly [fewest: number, most: number]>> = {
  log10: [1, 1],
  log1p: [1, 1],
  expm1: [1, 1],
  cbrt: [1, 1],
  hypot: [2, 3],
};

interface Expansion {
  readonly id: ExpandId;
  readonly args: readonly Expr[];
}

const expansions = new WeakMap<Expr, Expansion>();

export const expansionOf = (expr: Expr): Expansion | undefined => expansions.get(expr);

export function expandMath(id: ExpandId, args: readonly Expr[]): Expr | string {
  const expanded = expansion(id, args);
  if (typeof expanded !== 'string') expansions.set(expanded, { id, args });
  return expanded;
}

function expansion(id: ExpandId, args: readonly Expr[]): Expr | string {
  const [fewest, most] = EXPAND_ARITY[id];
  if (args.length < fewest || args.length > most) {
    return fewest === most
      ? `${id} expects ${fewest} argument${fewest === 1 ? '' : 's'}.`
      : `${id} expects ${fewest} or ${most} arguments.`;
  }
  if (id === 'hypot') {
    const double = args.some((a) => isF64(a.type));
    const scalar = double ? f64T : f32T;
    for (const a of args) {
      if (typeKey(a.type) !== typeKey(scalar))
        return `hypot arguments must be ${authorTypeText(scalar)}, got ${authorTypeText(a.type)}.`;
    }
    const n = args.length === 2 ? 2 : 3;
    const ctorType: ShaderType = double ? { kind: 'vec64', n } : { kind: 'vec', n, elem: 'f32' };
    const vec: Expr = { op: 'construct', type: ctorType, args: [...args] };
    return call('length', scalar, [vec]);
  }
  const x = args[0]!;
  if (isF64(x.type)) return call(`f64${id[0]!.toUpperCase()}${id.slice(1)}`, f64T, [x]);
  if (typeKey(x.type) !== 'f32') return `${id} expects f32, got ${authorTypeText(x.type)}.`;
  switch (id) {
    case 'log10':
      return bin('*', call('log', f32T, [x]), lit(Math.LOG10E));
    case 'log1p':
      return call('log', f32T, [bin('+', x, lit(1))]);
    case 'expm1':
      return bin('-', call('exp', f32T, [x]), lit(1));
    case 'cbrt':
      // Why: WGSL leaves pow undefined for x < 0 (§17.5.46) and so does GLSL ES 3.00 (§8.2); sign(x) * pow(abs(x), 1/3) keeps pow in its domain.
      return bin(
        '*',
        call('sign', f32T, [x]),
        call('pow', f32T, [call('abs', f32T, [x]), lit(1 / 3)]),
      );
  }
}
