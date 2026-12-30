import type { Node } from 'typescript/ast';
import { nodeRunTable } from './run-state.js';

const OUTSIDE = '';

let bodies: readonly string[] = [OUTSIDE];

export const currentBody = (): string => bodies[0]!;

export function inBody<T>(name: string, around: readonly string[], lower: () => T): T {
  const outer = bodies;
  bodies = [name, ...around, OUTSIDE];
  try {
    return lower();
  } finally {
    bodies = outer;
  }
}

export interface BodyTable<K extends Node, V> {
  get(node: K): V | undefined;
  set(node: K, value: V): void;
}

export function bodyTable<K extends Node, V>(): BodyTable<K, V> {
  const byNode = nodeRunTable<K, Map<string, V>>();
  return {
    get: (node) => {
      const notes = byNode.get(node);
      const nearest = notes && bodies.find((name) => notes.has(name));
      return nearest === undefined ? undefined : notes!.get(nearest);
    },
    set: (node, value) => {
      const notes = byNode.get(node) ?? new Map<string, V>();
      byNode.set(node, notes.set(currentBody(), value));
    },
  };
}
