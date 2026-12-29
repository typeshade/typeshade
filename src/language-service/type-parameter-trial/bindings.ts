import type { TypeParameterDeclaration } from 'typescript/ast';
import type { NumericMembers } from './numeric-members.js';

export type Binding = ReadonlyMap<TypeParameterDeclaration, string>;

const MOST_BINDINGS_OF_ONE = 64;

export function bindingsOf(
  parameters: readonly TypeParameterDeclaration[],
  members: NumericMembers,
): readonly Binding[] | undefined {
  let bindings: Binding[] = [new Map()];
  let pending = [...parameters];
  while (pending.length > 0) {
    const next = pending.find((parameter) =>
      members
        .of(parameter)
        ?.every((member) => typeof member === 'string' || bindings[0]!.has(member)),
    );
    if (next === undefined) return undefined;
    const choices = members.of(next)!;
    bindings = bindings.flatMap((binding) => {
      const types = choices.map((member) =>
        typeof member === 'string' ? member : binding.get(member)!,
      );
      return [...new Set(types)].map((type) => new Map([...binding, [next, type]]));
    });
    if (bindings.length > MOST_BINDINGS_OF_ONE) return undefined;
    pending = pending.filter((parameter) => parameter !== next);
  }
  return bindings;
}
