import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { functionValueSignature } from '../function-values/registry.js';
import { optionalInner } from '../optional.js';
import { isUnion } from '../union/registry.js';
import { isReadAtCall } from './moved.js';
import { isOrderedSelect } from './ordered-select.js';
import { pendingIn } from './pending.js';
import { fateOf } from './stored-objects.js';
import { hasWrite, isPlace, placeArg, type Call, type Fn } from './writes.js';

export interface Child {
  readonly expr: Expr;
  readonly place?: boolean;
  readonly live?: boolean;
}

function isReference(t: ShaderType): boolean {
  if (t.kind === 'array') return true;
  if (t.kind !== 'struct') return false;
  const inner = optionalInner(t);
  if (inner !== undefined) return isReference(inner);
  return !isUnion(t) && functionValueSignature(t) === undefined;
}

const isConstant = (e: Expr): boolean =>
  e.op === 'lit' || (e.op === 'construct' && e.args.every(isConstant));

function objectsIn(e: Expr, fn: Fn): readonly Expr[] | undefined {
  if (isPlace(e)) return [e];
  if (isConstant(e)) return [];
  if (e.op === 'construct' && optionalInner(e.type) !== undefined) return objectsIn(e.args[0]!, fn);
  if (e.op !== 'select' || isOrderedSelect(e) || e.cond.type.kind === 'vec') return undefined;
  if ([e.ifTrue, e.ifFalse].some((arm) => hasWrite(arm, fn) || pendingIn(arm, fn).length > 0))
    return undefined;
  const yes = objectsIn(e.ifTrue, fn);
  const no = objectsIn(e.ifFalse, fn);
  return yes && no && [...yes, ...no];
}

function refuseLostObject(call: Call, fn: Fn): void {
  const span = call.span;
  const text = span && fn.sourceFile.text.slice(span.start, span.start + span.length);
  const message =
    `${text === undefined ? 'A call' : `"${text}"`} passes an object, and a later argument may ` +
    `write into that object and also put another one in its place. The function then reads the ` +
    `object from before, with what was written into it, which is not supported yet. Take the ` +
    `later argument in a const on a line of its own first, if the function may read the new object.`;
  if (fn.diagnostics.some((d) => d.message === message)) return;
  fn.diagnostics.push(
    diagnosticAtSpan(fn.sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
  );
}

export function argumentsOf(call: Call, fn: Fn): Child[] {
  return call.args.map((expr, i) => {
    if (placeArg(call, i, fn)) return { expr, place: true };
    if (isReadAtCall(expr)) return { expr, live: true, place: isPlace(expr) };
    if (!fn.byName.has(call.fn) || !isReference(expr.type)) return { expr };
    const later = call.args.slice(i + 1);
    const fates = objectsIn(expr, fn)?.map((o) =>
      fateOf(o, later, fn.pending, fn.stores(), fn.byName),
    );
    if (fates?.includes('replaced and written')) refuseLostObject(call, fn);
    return { expr, place: fates?.every((fate) => fate === 'kept') === true };
  });
}
