import type { ModuleDecl } from '../ir/index.js';
import { inlineSmall } from './inline-small.js';
import { specializeCalls } from './specialize-calls.js';

type Inliner = (m: ModuleDecl) => ModuleDecl;

let inliner: Inliner = inlineSmall;

export function setSmallInlining(on: boolean): void {
  inliner = on ? inlineSmall : (m) => m;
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

export const specializeAndInline = (m: ModuleDecl): ModuleDecl => inliner(specializeCalls(m));
