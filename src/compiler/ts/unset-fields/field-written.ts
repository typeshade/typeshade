import type { Expr } from '../../../core/ir/nodes.js';

export function fieldWritten(target: Expr): {
  readonly root: string | undefined;
  readonly field: string | undefined;
} {
  let at = target;
  let field: string | undefined;
  while (at.op === 'member' || at.op === 'index') {
    field = at.op === 'member' ? at.field : undefined;
    at = at.base;
  }
  return { root: at.op === 'varref' ? at.name : undefined, field };
}
