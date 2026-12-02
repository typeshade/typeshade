import type { FnWrites } from '../effects.js';

export interface LowerCtx {
  readonly used: Set<string>;
  readonly vecWidths: Set<2 | 3 | 4>;
  readonly matWidths: Set<2 | 3 | 4>;
  readonly writes: FnWrites;
  readonly runtimeNames: ReadonlyMap<string, string>;
  readonly constTypes: ReadonlySet<string>;
  readonly fnNames: ReadonlySet<string>;
}
