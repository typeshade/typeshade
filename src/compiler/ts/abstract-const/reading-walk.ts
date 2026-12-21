import ts from 'typescript';
import type { Reading } from './reading.js';

export interface ReadingWalk {
  readonly stack: Set<ts.Node>;
  readonly assumed: Set<ts.Node>;
  steps: number;
  readonly pending: Map<ts.Node, Reading[]>;
  deps: Set<ts.Node | 'cut' | 'steps'>;
  bootstrap: boolean;
}

export class TooDeep {
  constructor(readonly node: ts.Expression) {}
}
export const READING_RESTARTS = 256;

export function freshWalk(): ReadingWalk {
  const deps = new Set<ts.Node | 'cut' | 'steps'>();
  return {
    stack: new Set(),
    assumed: new Set(),
    steps: 0,
    pending: new Map(),
    deps,
    bootstrap: false,
  };
}

export const numberReading = (x: number): Reading => ({ u32: x, ts: x, tree: false, picks: [] });
