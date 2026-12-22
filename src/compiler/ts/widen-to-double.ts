import type { Expression, NodeArray } from 'typescript/ast';
import type { Expr } from '../../core/ir/nodes.js';
import { f64T, isF64, type ShaderType } from '../../core/ir/types.js';
import { retargetIntLitCtx } from './lit-coerce.js';
import { logicalTypeKey as typeKey } from './optional.js';

export function holdsDoubles(t: ShaderType): boolean {
  return t.kind === 'f64' || t.kind === 'vec64' || (t.kind === 'mat' && t.elem === 'f64');
}

const TYPE_BEFORE_WIDENING = new WeakMap<Expr, ShaderType>();

export function widenToDouble(e: Expr): Expr {
  if (typeKey(e.type) !== 'f32') return e;
  const widened: Expr = { op: 'call', type: f64T, fn: 'f64', args: [e] };
  TYPE_BEFORE_WIDENING.set(widened, e.type);
  return widened;
}

export function typeAsWritten(e: Expr): ShaderType {
  return TYPE_BEFORE_WIDENING.get(e) ?? e.type;
}

export function widenBesideDouble(operands: readonly Expr[]): Expr[] {
  return operands.some((e) => holdsDoubles(e.type)) ? operands.map(widenToDouble) : [...operands];
}

export function widenBesideScalarDouble(left: Expr, right: Expr): readonly [Expr, Expr] {
  return isF64(left.type) || isF64(right.type)
    ? [widenToDouble(left), widenToDouble(right)]
    : [left, right];
}

export function argumentsBesideDouble(
  args: readonly Expr[],
  nodes: NodeArray<Expression>,
  keepsItsType: (index: number) => boolean = () => false,
): Expr[] | undefined {
  if (!args.some((a) => holdsDoubles(a.type))) return undefined;
  return args.map((a, i) => {
    const node = nodes[i];
    if (node === undefined || keepsItsType(i)) return a;
    return widenToDouble(retargetIntLitCtx(a, node, f64T));
  });
}
