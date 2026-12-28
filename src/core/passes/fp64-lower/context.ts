import type { Shape } from '../../fp64/df64-lib/matrix.js';
import type { Width } from '../../fp64/df64-lib/vector-types.js';
import type { Expr, Stmt } from '../../ir/nodes.js';
import { isMat64, isVec64, type ShaderType } from '../../ir/types.js';
import type { FnWrites } from '../effects.js';

export interface LowerCtx {
  readonly used: Set<string>;
  readonly vecWidths: Set<Width>;
  readonly matShapes: Map<string, Shape>;
  readonly writes: FnWrites;
  readonly runtimeNames: ReadonlyMap<string, string>;
  readonly constTypes: ReadonlySet<string>;
  readonly fnNames: ReadonlySet<string>;
  readonly settlesLoads: boolean;
  readonly computed: ReadonlySet<string>;
  readonly settledWrites: ReadonlySet<Stmt>;
  readonly joinsProducts: boolean;
  readonly unrounded: ReadonlySet<string>;
  readonly fresh: () => string;
}

export type Walk = (e: Expr) => Expr;

export function recordShapes(t: ShaderType, ctx: LowerCtx): void {
  if (isVec64(t)) ctx.vecWidths.add(t.n);
  else if (isMat64(t)) {
    ctx.matShapes.set(`${t.cols}x${t.rows}`, t);
    ctx.vecWidths.add(t.rows);
  } else if (t.kind === 'array') recordShapes(t.elem, ctx);
}
