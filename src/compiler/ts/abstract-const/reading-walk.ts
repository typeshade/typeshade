import type { Expression, Node } from 'typescript/ast';
import type { Reading } from './reading.js';

export interface ReadingWalk {
  readonly stack: Set<Node>;
  readonly assumed: Set<Node>;
  steps: number;
  readonly pending: Map<Node, Reading[]>;
  deps: Set<Node | 'cut' | 'steps'>;
  bootstrap: boolean;
}

export class TooDeep {
  constructor(readonly node: Expression) {}
}
export const READING_RESTARTS = 256;

export function freshWalk(): ReadingWalk {
  const deps = new Set<Node | 'cut' | 'steps'>();
  return {
    stack: new Set(),
    assumed: new Set(),
    steps: 0,
    pending: new Map(),
    deps,
    bootstrap: false,
  };
}

export const numberReading = (x: number): Reading => ({
  u32: x,
  ts: x,
  tree: false,
  picks: [],
});
