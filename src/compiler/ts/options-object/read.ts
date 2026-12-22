import type { LiteralExpression, TypeNode } from 'typescript/ast';
import { optionLiteralOf, optionValueOf, type OptionLiteral } from '../option-value.js';
import type { OptionName } from '../option-member.js';
import { gatherType } from './gather.js';
import { NO_BINDINGS, type OptionMember, type OptionsRead, type OptionsRefusal } from './types.js';
import { nodeRunTable } from '../source-file/run-state.js';

const literalKey = (read: OptionLiteral): string | undefined =>
  read.kind === 'literal'
    ? `${String(read.node.literal.kind)}:${(read.node.literal as LiteralExpression).text}`
    : undefined;

function valueKeyOf(member: OptionMember): string | undefined {
  const { type, bindings } = member;
  if (type === undefined) return undefined;
  const read = optionLiteralOf(type, bindings);
  if (read.kind === 'literal') return literalKey(read);
  if (read.kind === 'tuple') {
    const keys = read.elements.map((element) => literalKey(optionLiteralOf(element, bindings)));
    return keys.every((key) => key !== undefined) ? `[${keys.join(',')}]` : undefined;
  }
  const value = optionValueOf(type, bindings);
  return value === 'true' || value === 'false' ? value : undefined;
}

function settle(all: readonly OptionMember[]): OptionsRead {
  const first = new Map<OptionName, OptionMember>();
  const kept: OptionMember[] = [];
  for (const member of all) {
    const earlier = first.get(member.name);
    if (earlier === undefined) {
      first.set(member.name, member);
      kept.push(member);
      continue;
    }
    const was = valueKeyOf(earlier);
    const now = valueKeyOf(member);
    const differ = was !== undefined && now !== undefined && was !== now;
    if (differ) {
      return {
        kind: 'refused',
        refusal: { kind: 'conflict', key: member.name, first: earlier.type!, second: member.type! },
      };
    }
    if (earlier.member !== member.member && earlier.member.parent === member.member.parent) {
      return { kind: 'refused', refusal: { kind: 'twice', key: member.name } };
    }
    if (was === undefined || now === undefined) kept.push(member);
  }
  return { kind: 'members', members: kept };
}

const reads = nodeRunTable<TypeNode, OptionsRead>();

export function optionsOf(options: TypeNode): OptionsRead {
  const known = reads.get(options);
  if (known !== undefined) return known;
  const gathered = gatherType(options, NO_BINDINGS, []);
  const read: OptionsRead =
    gathered.refusal === undefined
      ? settle(gathered.members)
      : { kind: 'refused', refusal: gathered.refusal as OptionsRefusal };
  reads.set(options, read);
  return read;
}

export function optionMemberOf(
  options: TypeNode | undefined,
  name: OptionName,
): OptionMember | undefined {
  if (options === undefined) return undefined;
  const read = optionsOf(options);
  return read.kind === 'members' ? read.members.find((m) => m.name === name) : undefined;
}
