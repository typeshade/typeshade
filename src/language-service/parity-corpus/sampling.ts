import { CONSTRUCT_CLASSES, classesOf } from './constructs.js';
import { positionOfOffset, tokenize } from './tokens.js';

export interface SampledPosition {
  readonly line: number;
  readonly character: number;
  readonly word: string;
  readonly classes: readonly string[];
}

export function samplePositions(text: string, fullIdentifiers: boolean): SampledPosition[] {
  const tokens = tokenize(text);
  const classes = classesOf(tokens);
  const seen = new Set<string>();
  const sampled: SampledPosition[] = [];
  tokens.forEach((token, index) => {
    if (token.kind !== 'id') return;
    const own = classes.get(index) ?? [];
    const fresh = own.filter((name) => !seen.has(name));
    if (!fullIdentifiers && fresh.length === 0) return;
    for (const name of fresh) seen.add(name);
    sampled.push({ ...positionOfOffset(text, token.offset), word: token.text, classes: own });
  });
  return sampled;
}

export function uncoveredClasses(positions: readonly SampledPosition[]): string[] {
  const covered = new Set(positions.flatMap((p) => p.classes));
  return CONSTRUCT_CLASSES.filter((name) => !covered.has(name));
}
