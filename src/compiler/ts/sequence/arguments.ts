import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { functionValueSignature } from '../function-values/registry.js';
import { optionalInner } from '../optional.js';
import { isUnion } from '../union/registry.js';
import { isReadAtCall } from './moved.js';
import { mayReplace } from './replaced-objects.js';
import { isPlace, placeArg, type Call, type Fn } from './writes.js';

export interface Child {
  readonly expr: Expr;
  readonly place?: boolean;
  readonly live?: boolean;
}

function isReference(t: ShaderType): boolean {
  if (t.kind === 'array') return true;
  if (t.kind !== 'struct') return false;
  return optionalInner(t) === undefined && !isUnion(t) && functionValueSignature(t) === undefined;
}

export function argumentsOf(call: Call, fn: Fn): Child[] {
  return call.args.map((expr, i) => {
    if (placeArg(call, i, fn)) return { expr, place: true };
    if (isReadAtCall(expr)) return { expr, live: true, place: isPlace(expr) };
    const passed = fn.byName.has(call.fn) && isPlace(expr) && isReference(expr.type);
    const later = call.args.slice(i + 1);
    return {
      expr,
      place: passed && !mayReplace(expr, later, fn.pending, fn.replaced(), fn.byName),
    };
  });
}
