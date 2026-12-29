import { describe, expect, it } from 'bun:test';
import { KNOWN } from '../../testing/made-names/known.js';
import { KINDS } from '../../testing/made-names/kinds.js';
import { createMetamorphicRunner } from '../../testing/made-names/metamorphic.js';
import { PROGRAMS } from '../../testing/made-names/programs.js';

const run = createMetamorphicRunner();
const pair = (p: { from: string; to: string }): string => `${p.from} -> ${p.to}`;

describe('a local renamed to a name the compiler makes changes only names', () => {
  it('lists known pairs of the programs only', () => {
    const programs = new Set(PROGRAMS.map((p) => p.name));
    expect(KNOWN.filter((k) => !programs.has(k.program))).toEqual([]);
  });

  it('has a program for each kind of made name', () => {
    const targeted = new Set<string>(
      PROGRAMS.flatMap((p) => [...p.targets, ...(p.also ?? []).map(([, kind]) => kind)]),
    );
    expect(Object.keys(KINDS).filter((kind) => !targeted.has(kind))).toEqual([]);
  });

  it.each(PROGRAMS.map((p) => [p.name, p] as const))('%s', (name, program) => {
    const { missing, failures } = run(program);
    expect(missing).toEqual([]);
    const known = new Set(KNOWN.filter((k) => k.program === name).map(pair));
    const failed = new Set(failures.map(pair));
    const added = failures.filter((f) => !known.has(pair(f)));
    expect(added.map((f) => `${pair(f)}: ${f.symptom}`)).toEqual([]);
    expect([...known].filter((k) => !failed.has(k))).toEqual([]);
  });
});
