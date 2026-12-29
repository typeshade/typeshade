// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';
import { boolT, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { keysOf } from '../key-types.js';
import { fullMask, tagsOf } from './classes.js';
import { unionMembers, unionSlotName, unionTagCount } from './registry.js';
import type { Held } from './held.js';

export interface KeyTest {
  readonly name: string;
  readonly value: string;
}

const literal = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });

const compare = (cop: '==' | '!=', a: Expr, value: number): Expr => ({
  op: 'compare',
  type: boolT,
  cop,
  a,
  b: { op: 'lit', type: u32T, value },
});

const tagOf = (value: Expr): Expr => ({ op: 'member', type: u32T, base: value, field: 'tag' });

export const either = (tests: readonly Expr[]): Expr =>
  tests.length === 0
    ? literal(false)
    : tests.reduce((a, b) => ({ op: 'logical', type: boolT, lop: '||', a, b }));

export function tagIn(value: Expr, mask: number, count: number): Expr {
  const tags = tagsOf(mask, count);
  if (tags.length === count) return literal(true);
  return either(tags.map((k) => compare('==', tagOf(value), k)));
}

export function heldTest(
  value: Expr,
  held: Held,
  key: KeyTest | undefined,
  unequal: boolean,
  scope: LoweringScope,
): Expr {
  const count = unionTagCount(value.type);
  const certain = unequal ? fullMask(count) & ~held.may : held.sure;
  const open = tagsOf(held.may & ~held.sure, count);
  if (key === undefined || open.length === 0) return tagIn(value, certain, count);
  const members = unionMembers(value.type)!;
  const byKey = open.map((tag): Expr => {
    const member = members[tag]!;
    const fields = member.kind === 'struct' ? scope.structByName(member.name)?.fields : undefined;
    const type = fields!.find((f) => f.name === key.name)!.type;
    const slot: Expr = { op: 'member', type: member, base: value, field: unionSlotName(tag) };
    const field: Expr = { op: 'member', type, base: slot, field: key.name };
    return {
      op: 'logical',
      type: boolT,
      lop: '&&',
      a: compare('==', tagOf(value), tag),
      b: compare(unequal ? '!=' : '==', field, keysOf(type)!.indexOf(key.value)),
    };
  });
  return either([...(certain === 0 ? [] : [tagIn(value, certain, count)]), ...byKey]);
}
