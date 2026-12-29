import type { ShaderType } from '../../../../core/ir/types.js';
import { keepsIds, keyFlow } from '../../key-flow.js';
import { logicalTypeKey } from '../../optional.js';
import { identityKey } from '../../optional/logical-key.js';

type Part = string | undefined | readonly (string | number)[];
type Types = readonly ShaderType[];

export const copyKey = (...parts: readonly Part[]): string => JSON.stringify(parts);

const everyType = (
  a: Types,
  b: Types,
  agree: (one: ShaderType, other: ShaderType) => boolean,
): boolean => a.length === b.length && a.every((t, i) => agree(t, b[i]!));

const isOne = (a: ShaderType, b: ShaderType): boolean => identityKey(a) === identityKey(b);

const goesInto = (a: ShaderType, b: ShaderType): boolean =>
  logicalTypeKey(a) === logicalTypeKey(b) && keepsIds(keyFlow(a, b));

export class CopiesByType<C> {
  private readonly made = new Map<string, { readonly types: Types; readonly copy: C }[]>();

  get(key: string, types: Types): C | undefined {
    const beside = this.made.get(key) ?? [];
    const found =
      beside.find((c) => everyType(types, c.types, isOne)) ??
      beside.find((c) => everyType(types, c.types, goesInto));
    return found?.copy;
  }

  set(key: string, types: Types, copy: C): void {
    this.made.set(key, [...(this.made.get(key) ?? []), { types, copy }]);
  }
}
