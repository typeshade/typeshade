import type { FuncDecl } from '../../../core/ir/nodes.js';
import { either, keyOf, type Shape } from './shape.js';

const MOST_ENTRIES_OF_A_BODY = 64;

export class Entries {
  private readonly known = new Map<string, { seen: Set<string>; args: readonly Shape[] }>();

  clear(): void {
    this.known.clear();
  }

  argumentsOf(f: FuncDecl, handed: readonly Shape[]): readonly Shape[] {
    const given = f.params.map((_, i) => handed[i] ?? 'set');
    const { seen, args } = this.known.get(f.name) ?? { seen: new Set<string>(), args: given };
    const joined = given.map((a, i) => either(a, args[i]!));
    const isBeyond = seen.size >= MOST_ENTRIES_OF_A_BODY;
    if (!isBeyond) seen.add(given.map(keyOf).join());
    this.known.set(f.name, { seen, args: joined });
    return isBeyond ? joined : given;
  }
}
