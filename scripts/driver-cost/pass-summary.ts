import type { Entry } from './types.js';

export interface Change {
  readonly id: string;
  readonly delta: number;
}

export interface PassSummary {
  readonly changed: number;
  readonly lowers: number;
  readonly raises: number;
  readonly net: number;
  readonly wins: readonly Change[];
  readonly losses: readonly Change[];
  readonly failed: readonly string[];
}

export function summarizePass(
  withPass: readonly Entry[],
  without: readonly Entry[],
  emitChanged: ReadonlySet<string>,
): PassSummary {
  const other = new Map(without.map((e) => [e.id, e]));
  const changes: Change[] = [];
  const failed: string[] = [];
  for (const entry of withPass) {
    if (entry.stats === undefined) continue;
    const alone = other.get(entry.id);
    if (alone?.stats === undefined) failed.push(entry.id);
    else
      changes.push({
        id: entry.id,
        delta: entry.stats.instructions - alone.stats.instructions,
      });
  }
  const wins = changes.filter((c) => c.delta < 0).sort((a, b) => a.delta - b.delta);
  const losses = changes.filter((c) => c.delta > 0).sort((a, b) => b.delta - a.delta);
  return {
    changed: emitChanged.size,
    lowers: wins.length,
    raises: losses.length,
    net: changes.reduce((sum, c) => sum + c.delta, 0),
    wins: wins.slice(0, 3),
    losses: losses.slice(0, 3),
    failed,
  };
}
