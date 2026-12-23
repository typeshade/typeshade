import type { Expr } from '../../ir/nodes.js';
import { type ShaderType, typeKey } from '../../ir/types.js';
import { F32, bin, call, lit } from '../grad/expr-constructors.js';
import { refuse, shown } from '../grad/refusal.js';
import { ilit } from './expressions.js';

export function unb(x: Expr, U: ShaderType): Expr {
  const T = x.type;
  if (typeKey(T) === typeKey(U)) return x;
  if (U.kind === 'scalar' && T.kind === 'vec')
    return call('dot', [x, { op: 'construct', type: T, args: [lit(1)] }], F32);
  if (U.kind === 'scalar' && T.kind === 'mat') {
    const col: ShaderType = { kind: 'vec', n: T.rows, elem: 'f32' };
    const ones: Expr = { op: 'construct', type: col, args: [lit(1)] };
    let s: Expr | null = null;
    for (let j = 0; j < T.cols; j++) {
      const term = call('dot', [{ op: 'index', type: col, base: x, idx: ilit(j) }, ones], F32);
      s = s === null ? term : bin('+', s, term, F32);
    }
    return s!;
  }
  throw refuse(`cannot sum a ${shown(T)} adjoint down to ${shown(U)}`);
}
