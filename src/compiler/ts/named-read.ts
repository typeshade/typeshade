import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';

export type NamedRead = 'everywhere' | 'outside a quotient' | 'none';

export type QuotientAt = (
  target: ShaderType,
  declared: boolean,
  named: boolean,
) => Expr | undefined;

let held = false;

export const namedReadsHeld = (): boolean => held;

export function holdingNamedReads<T>(run: () => T): T {
  const outer = held;
  held = true;
  try {
    return run();
  } finally {
    held = outer;
  }
}
