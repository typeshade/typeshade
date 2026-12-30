import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { Steps } from './parts.js';

export type HandleName = Expr & { op: 'varref' | 'param' | 'constref' };

export const MANY = 'many';

export type Root = HandleName | typeof MANY | undefined;

export interface ModuleHolder {
  readonly type: ShaderType;
  readonly rootOf: (part: Steps) => Root;
}

export type Source = { readonly at: string } | HandleName | typeof MANY;

export const isOne = (a: Root, b: Root): boolean =>
  a === b || (typeof a === 'object' && typeof b === 'object' && a.op === b.op && a.name === b.name);

export function joined(a: Root, b: Root): Root {
  if (a === undefined || b === undefined) return a ?? b;
  return isOne(a, b) ? a : MANY;
}

export class HandleFlow {
  private readonly roots = new Map<string, Root>();
  private readonly readers = new Map<string, string[]>();

  valueOf(source: Source): Root {
    return typeof source === 'object' && 'at' in source ? this.roots.get(source.at) : source;
  }

  give(to: string, source: Source): void {
    if (typeof source === 'object' && 'at' in source) {
      const readers = this.readers.get(source.at);
      if (readers === undefined) this.readers.set(source.at, [to]);
      else readers.push(to);
    }
    this.raise(to, this.valueOf(source));
  }

  private raise(start: string, value: Root): void {
    const waiting: [string, Root][] = [[start, value]];
    for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
      const [at, given] = next;
      const before = this.roots.get(at);
      const after = joined(before, given);
      if (isOne(before, after)) continue;
      this.roots.set(at, after);
      for (const reader of this.readers.get(at) ?? []) waiting.push([reader, after]);
    }
  }
}
