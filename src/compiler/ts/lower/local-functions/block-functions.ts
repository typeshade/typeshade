import type { Statement } from 'typescript/ast';
import { blockNamesAt } from './block-names.js';

type LocalNames = ReadonlyMap<string, string>;

export class BlockFunctions {
  private readonly blocks: { readonly names: LocalNames; readonly frame: number }[] = [];

  namesInside(base: LocalNames | undefined): LocalNames | undefined {
    if (this.blocks.length === 0) return base;
    return new Map([...(base ?? []), ...this.blocks.flatMap(({ names }) => [...names])]);
  }

  frameOf(name: string): number {
    const declaring = this.blocks.filter(({ names }) => names.has(name));
    return declaring.at(-1)?.frame ?? 0;
  }

  within<T>(
    base: LocalNames | undefined,
    statements: readonly Statement[],
    frame: number,
    lower: () => T,
  ): T {
    const names = blockNamesAt(base, statements);
    if (names === undefined) return lower();
    this.blocks.push({ names, frame });
    try {
      return lower();
    } finally {
      this.blocks.pop();
    }
  }
}
