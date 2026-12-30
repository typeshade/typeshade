import type { ModuleDecl } from '../ir/index.js';
import { inlineSmall } from './inline-small.js';
import { specializeCalls } from './specialize-calls.js';

export interface SettleNames {
  readonly reserved: Iterable<string>;
  readonly always: ReadonlySet<string>;
}

type Inliner = (m: ModuleDecl, always?: ReadonlySet<string>) => ModuleDecl;

const inlineSmallOr: Inliner = (m, always) => inlineSmall(m, undefined, always);

let inliner = inlineSmallOr;

export function setSmallInlining(on: boolean): void {
  inliner = on ? inlineSmallOr : (m) => m;
}

export function withInliner<T>(other: Inliner, run: () => T): T {
  const before = inliner;
  inliner = other;
  try {
    return run();
  } finally {
    inliner = before;
  }
}

export const specializeAndInline = (m: ModuleDecl, how?: SettleNames): ModuleDecl =>
  inliner(specializeCalls(m, how?.reserved), how?.always);
