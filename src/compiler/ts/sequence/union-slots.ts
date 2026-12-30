import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import { unionMembers, unionSlotName } from '../union/registry.js';
import { optionalInner } from '../optional.js';
import type { GivenPath } from './given-steps.js';
import { isReference } from './old-reads.js';
import type { Fn } from './writes.js';

type Construct = Extract<Expr, { op: 'construct' }>;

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
  readonly objects: readonly { readonly object: Expr; readonly path: GivenPath }[];
  readonly isWhole: boolean;
}

export function objectsBuiltIn(holder: Construct, path: GivenPath): ObjectsBuiltIn {
  const isUnion: boolean = isBuiltUnion(holder);
  const slots = isUnion ? slotsOf(holder) : holder.args.slice(0, 1);
  const [read, ...rest] = path;
  const isRead = (i: number): boolean =>
    read === undefined ||
    (read.op === 'member' && read.field === (isUnion ? unionSlotName(i) : 'value'));
  return {
    objects: slots
      .filter((slot, i) => isRead(i) && isReference(slot.type) && !isConstant(slot))
      .map((object) => ({ object, path: rest })),
    isWhole: read === undefined,
  };
}

const letsAsWritten = (e: Expr, lets: ReadonlyMap<string, Expr>): Expr => {
  const held = e.op === 'varref' ? lets.get(e.name) : undefined;
  return held ?? mapChildren(e, (c) => letsAsWritten(c, lets));
};

function valuesGivenTo(name: string, statements: readonly Stmt[]): readonly Expr[] {
  const values: Expr[] = [];
  const lets = new Map<string, Expr>();
  const visit = (s: Stmt): void => {
    if (s.s === 'let' && s.name !== name) lets.set(s.name, letsAsWritten(s.expr, lets));
    const value =
      s.s === 'let' && s.name === name
        ? s.expr
        : s.s === 'var' && s.name === name
          ? s.init
          : s.s === 'assign' && s.target.op === 'varref' && s.target.name === name
            ? s.expr
            : undefined;
    if (value !== undefined) values.push(letsAsWritten(value, lets));
    eachStmtExpr(s, () => undefined, visit);
  };
  statements.forEach(visit);
  return values;
}

export function valuesOfTemp(e: Expr, fn: Fn): readonly Expr[] | undefined {
  if (e.op === 'member' || e.op === 'index')
    return valuesOfTemp(e.base, fn)?.map((base) => ({ ...e, base }));
  if (e.op !== 'varref') return undefined;
  const waiting = fn.pending.get(e.name);
  return waiting && valuesGivenTo(e.name, waiting.statements);
}
