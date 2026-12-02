import type { Expr } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { lit } from './expr-constructors.js';
import { refuse, shown } from './refusal.js';

export function seedFor(
  fn: string,
  param: string,
  type: ShaderType,
  direction: readonly number[] | undefined,
): Expr {
  if (type.kind === 'scalar' && type.scalar === 'f32') {
    if (direction !== undefined)
      throw refuse(`"${param}" of "${fn}" is an f32; a direction applies to a vector parameter`);
    return lit(1);
  }
  if (type.kind === 'vec' && type.elem === 'f32') {
    if (direction === undefined || direction.length !== type.n)
      throw refuse(
        `"${param}" of "${fn}" is ${shown(type)}; pass opts.direction with ${type.n} numbers, the direction to differentiate along`,
      );
    return { op: 'construct', type, args: direction.map(lit) };
  }
  throw refuse(
    `"${param}" of "${fn}" is ${shown(type)}; grad differentiates with respect to an f32 or an f32 vector`,
  );
}
