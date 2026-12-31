// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expr } from '../../../core/ir/nodes.js';
import { boolT, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { keysOf } from '../key-types.js';
import { optionalInner } from '../optional/registry.js';
import { notOf, presentFlagOf, valueOf } from '../optional/values.js';
import { fullMask, NO_TAG, tagsOf, type TagSet } from './classes.js';
import { unionMembers, unionSlotName, unionTagCount } from './registry.js';
import type { Held } from './held.js';

interface KeyTest {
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

const both = (a: Expr, b: Expr): Expr => ({ op: 'logical', type: boolT, lop: '&&', a, b });

function holdsKey(field: Expr, value: string, unequal: boolean): Expr {
  const inner = optionalInner(field.type);
  if (inner === undefined)
    return compare(unequal ? '!=' : '==', field, keysOf(field.type)!.indexOf(value));
  const held = both(presentFlagOf(field), holdsKey(valueOf(field, inner), value, false));
  return unequal ? notOf(held) : held;
}

export const either = (tests: readonly Expr[]): Expr =>
  tests.length === 0
    ? literal(false)
    : tests.reduce((a, b) => ({ op: 'logical', type: boolT, lop: '||', a, b }));

export function tagIn(value: Expr, mask: TagSet, count: number): Expr {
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
    return both(compare('==', tagOf(value), tag), holdsKey(field, key.value, unequal));
  });
  return either([...(certain === NO_TAG ? [] : [tagIn(value, certain, count)]), ...byKey]);
}
