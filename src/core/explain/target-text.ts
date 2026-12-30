import type { Backend } from '../backend.js';
import { emitExpr, withDeclaredFns } from '../emit.js';
import type { Expr, ModuleDecl } from '../ir/index.js';
import { mapChildren } from '../ir/visit.js';
import type { Select } from './path-walk.js';

const STANDS_FOR_A_PART = 'x';

export function writesOneArm(module: ModuleDecl, backend: Backend): (e: Select) => boolean {
  const known = new WeakMap<Select, boolean>();
  return (e) => {
    if (e.cond.type.kind === 'vec') return false;
    const before = known.get(e);
    if (before !== undefined) return before;
    const parts = mapChildren(e, ({ type }): Expr => ({
      op: 'varref',
      type,
      name: STANDS_FOR_A_PART,
    }));
    const isOne = withDeclaredFns(module, () => emitExpr(parts, backend)).includes(' ? ');
    known.set(e, isOne);
    return isOne;
  };
}
