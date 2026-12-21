import { describe, it, expect } from 'bun:test';
import { MUTATION_KINDS, mutate, mutationKindsOf, type MutationKind } from './source-mutation.js';

const SOURCE = `"use typeshade";

interface Clip {
  pos: builtin<"position">;
}

@vertex
export function vs(i: builtin<"vertex_index">): Clip {
  const x: f32 = 0.25 * f32(i) + 1;
  return { pos: vec4(x, 0, 0, 1) };
}

@fragment
export function fs(): vec4 {
  return vec4(vec3(1, 0, 0), 1);
}

@compute([64, 1, 1])
export function cs(): void {}
`;

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

function lines(text: string): string[] {
  return text.split('\n');
}

describe('mutate', () => {
  it('finds a site for every kind in a source that has one', () => {
    expect(mutationKindsOf(SOURCE)).toEqual(MUTATION_KINDS);
  });

  it('returns the same mutant for the same seed', () => {
    for (const seed of SEEDS) expect(mutate(SOURCE, seed)).toEqual(mutate(SOURCE, seed));
  });

  it('varies with the seed', () => {
    const distinct = new Set(SEEDS.map((seed) => mutate(SOURCE, seed)!.source));
    expect(distinct.size).toBeGreaterThan(10);
  });

  it('returns no mutant for a source with no site', () => {
    expect(mutate('"use typeshade";\n', 1)).toBeUndefined();
  });

  for (const kind of MUTATION_KINDS) {
    it(`${kind} changes the source at one site`, () => {
      for (const seed of SEEDS) {
        const mutant = mutate(SOURCE, seed, kind as MutationKind)!;
        expect(mutant.kind).toBe(kind);
        expect(mutant.source).not.toBe(SOURCE);
        expect(mutant.before).not.toBe(mutant.after);
        const before = lines(SOURCE);
        const after = lines(mutant.source);
        const differing = after.filter((line, i) => line !== before[i]).length;
        expect(differing).toBeGreaterThan(0);
        expect(lines(mutant.source)[mutant.line - 1]).toBe(mutant.after);
        expect(before[mutant.line - 1]).toBe(mutant.before);
      }
    });
  }

  it('mutates a type name only where it names a type', () => {
    const mutant = mutate('"use typeshade";\nconst f32x = 1;\nlet a: u32 = 1;\n', 3, 'type-swap')!;
    expect(mutant.before).toBe('let a: u32 = 1;');
  });

  it('drops the comma with the last argument', () => {
    const source = '"use typeshade";\nconst a = max(1, 2);\n';
    const dropped = new Set(
      SEEDS.map((seed) => mutate(source, seed, 'arg-drop')!.after).filter(
        (line) => !line.includes('2') || !line.includes('1'),
      ),
    );
    expect([...dropped].sort()).toEqual(['const a = max(1);', 'const a = max(2);']);
  });
});
