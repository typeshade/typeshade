import type { Expr } from '../../../core/ir/nodes.js';
import { unionMembers, unionSlotName } from '../union/registry.js';
import { optionalInner } from '../optional.js';
import { isReference } from './old-reads.js';
import type { Fn } from './writes.js';

type Construct = Extract<Expr, { op: 'construct' }>;
type Member = Extract<Expr, { op: 'member' }>;

export const isConstant = (e: Expr): boolean =>
  e.op === 'lit' || (e.op === 'construct' && e.args.every(isConstant));

export const isBuiltUnion = (e: Expr): e is Construct =>
  e.op === 'construct' && unionMembers(e.type) !== undefined;

export const slotsOf = (union: Construct): readonly Expr[] => union.args.slice(1);

export const objectSlotsOf = (union: Construct): readonly Expr[] =>
  slotsOf(union).filter((slot) => isReference(slot.type));

export const isBuiltAround = (e: Expr): e is Construct =>
  e.op === 'construct' &&
  (unionMembers(e.type) !== undefined || optionalInner(e.type) !== undefined);

interface ObjectsBuiltIn {
  readonly objects: readonly { readonly object: Expr; readonly path: readonly Member[] }[];
  readonly isWhole: boolean;
}

export function objectsBuiltIn(holder: Construct, path: readonly Member[]): ObjectsBuiltIn {
  const isUnion: boolean = isBuiltUnion(holder);
  const slots = isUnion ? slotsOf(holder) : holder.args.slice(0, 1);
  const [read, ...rest] = path;
  const isRead = (i: number): boolean =>
    read === undefined || read.field === (isUnion ? unionSlotName(i) : 'value');
  return {
    objects: slots
      .filter((slot, i) => isRead(i) && isReference(slot.type) && !isConstant(slot))
      .map((object) => ({ object, path: rest })),
    isWhole: read === undefined,
  };
}

export function valueOfTemp(e: Expr, fn: Fn): Expr | undefined {
  if (e.op === 'member') {
    const base = valueOfTemp(e.base, fn);
    return base && { ...e, base };
  }
  if (e.op !== 'varref') return undefined;
  const statements = fn.pending.get(e.name)?.statements;
  const [only] = statements ?? [];
  return statements?.length === 1 && only?.s === 'let' ? only.expr : undefined;
}
