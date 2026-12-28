import { joined, type Flow } from './flow.js';
import { merged } from './names.js';

export interface Outcome {
  readonly result: Flow;
  readonly names: readonly (readonly [string, Flow])[];
}

export function joinedOutcomes(
  a: Outcome | undefined,
  b: Outcome | undefined,
): Outcome | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  return {
    result: joined(a.result, b.result),
    names: [...(merged([new Map(a.names), new Map(b.names)]) ?? [])],
  };
}
