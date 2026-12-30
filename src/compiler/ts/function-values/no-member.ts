// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';
import { voidT, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { zeroOfInner } from '../optional/values.js';

const EMPTY = 'no_function';

export function resultOfNoMember(type: ShaderType, scope: LoweringScope): Expr {
  if (type.kind === 'scalar') return { op: 'lit', type, value: 0 };
  if (type.kind !== 'void') return zeroOfInner(type, (name) => scope.structByName(name));
  const empty = scope.buildFunction(EMPTY, EMPTY, EMPTY, [], (name) => ({
    name,
    params: [],
    ret: voidT,
    body: [],
  }));
  return empty === undefined
    ? { op: 'lit', type, value: 0 }
    : { op: 'call', type, fn: empty.name, args: [], declRef: empty };
}
