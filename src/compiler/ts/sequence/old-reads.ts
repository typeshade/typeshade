import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { functionValueSignature } from '../function-values/registry.js';
import { optionalInner } from '../optional.js';
import { unionMembers } from '../union/registry.js';
import type { ObjectFate } from './object-writes.js';
import { pendingIn, waitingStatements } from './pending.js';
import { hasWrite, readsAny, writesOfUnseen, type Fn } from './writes.js';

export type Index = Extract<Expr, { op: 'index' }>;

export function isReference(t: ShaderType): boolean {
  if (t.kind === 'array') return true;
  if (t.kind !== 'struct') return false;
  const inner = optionalInner(t);
  if (inner !== undefined) return isReference(inner);
  const members = unionMembers(t);
  if (members !== undefined) return members.some(isReference);
  return functionValueSignature(t) === undefined;
}

export const runsAny = (later: readonly Expr[], fn: Fn): boolean =>
  later.some((a) => hasWrite(a, fn) || pendingIn(a, fn).length > 0);

const wholeValueOf = (e: Expr): Expr =>
  e.op === 'member' && e.base.type.kind === 'vec' ? wholeValueOf(e.base) : e;

const fateAtIndex = ({ base, idx }: Index, later: readonly Expr[], fn: Fn): ObjectFate =>
  fn.objects.fateOf(wholeValueOf(base), [idx, ...later], fn.self, waitingStatements(fn));

export function isTakenBefore(read: Index, fn: Fn): boolean {
  if (!runsAny([read.idx], fn)) return false;
  const fate = fateAtIndex(read, [], fn);
  if (isReference(read.base.type)) return fate.endsWith('replaced');
  return fate !== 'kept' || readsAny(read.base, writesOfUnseen(read.idx, fn), fn);
}

export function writtenAfterIt(e: Expr, later: readonly Expr[], fn: Fn): Index | undefined {
  if (e.op === 'member') return writtenAfterIt(e.base, later, fn);
  if (e.op !== 'index') return undefined;
  const isLost = runsAny([e.idx], fn) && fateAtIndex(e, later, fn) === 'changed and replaced';
  return isLost ? e : writtenAfterIt(e.base, [e.idx, ...later], fn);
}

export function readsAnOldObject(e: Expr, fn: Fn): boolean {
  if (e.op === 'member') return readsAnOldObject(e.base, fn);
  if (e.op !== 'index') return false;
  return isTakenBefore(e, fn) || readsAnOldObject(e.base, fn);
}

export function isOfAReplacedObject(e: Expr, fn: Fn): boolean {
  if (e.op === 'member') return isOfAReplacedObject(e.base, fn);
  if (e.op !== 'index') return false;
  const isLeft = isReference(e.base.type) && runsAny([e.idx], fn);
  if (isLeft && fateAtIndex(e, [], fn) === 'surely replaced') return true;
  return isOfAReplacedObject(e.base, fn);
}

export const readsAnOldValue = (target: Expr, fn: Fn): boolean =>
  target.op === 'index' && !isReference(target.base.type)
    ? isTakenBefore(target, fn) || readsAnOldValue(target.base, fn)
    : (target.op === 'member' || target.op === 'index') && readsAnOldValue(target.base, fn);
