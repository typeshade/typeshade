// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { reachOfParts, type ParsedModule } from './reach.js';

const module_ = (
  id: string,
  imports: readonly string[] = [],
  lazy: readonly string[] = [],
  outside: readonly string[] = [],
): ParsedModule => ({
  id,
  importedIdResolutions: [
    ...imports.map((child) => ({ id: child })),
    ...outside.map((child) => ({ id: child, external: true })),
  ],
  dynamicallyImportedIdResolutions: lazy.map((child) => ({ id: child })),
});

function graph() {
  const reach = reachOfParts(
    (id) => id === 'registry',
    (id) => id.startsWith('virtual:'),
  );
  const kept = new Map<string, boolean>();
  return {
    reach,
    kept,
    parse: (...args: Parameters<typeof module_>) =>
      reach.parsed(module_(...args), (id, keep) => kept.set(id, keep)),
  };
}

describe('which parts a build keeps (change 0220)', () => {
  it('keeps every part while a module is outstanding, then keeps the reached ones', () => {
    const { parse, kept } = graph();
    parse('entry', ['runtime', 'near']);
    parse('runtime', ['registry']);
    parse('other', ['far']);
    parse('near', ['virtual:near']);
    parse('virtual:near', ['part']);
    expect(kept.get('virtual:near')).toBe(true);
    parse('far', ['virtual:far']);
    parse('virtual:far', ['part']);
    parse('registry');
    parse('part', ['registry']);
    expect([...kept]).toEqual([
      ['virtual:near', true],
      ['virtual:far', false],
    ]);
  });

  it('keeps every part again when a module appears after a decision', () => {
    const { parse, kept } = graph();
    parse('a', ['virtual:a']);
    parse('virtual:a');
    expect(kept.get('virtual:a')).toBe(false);
    parse('b', ['runtime']);
    expect(kept.get('virtual:a')).toBe(true);
    parse('runtime', ['registry', 'a']);
    parse('registry');
    expect(kept.get('virtual:a')).toBe(true);
  });

  it('follows a dynamic import and a cycle, and no external module', () => {
    const { parse, kept } = graph();
    parse('entry', [], ['a'], ['typeshade/runtime']);
    parse('a', ['b', 'virtual:a']);
    parse('b', ['a'], ['registry']);
    parse('registry');
    parse('virtual:a');
    expect(kept.get('virtual:a')).toBe(true);
  });

  it('forgets the graph of the build before', () => {
    const { reach, parse, kept } = graph();
    parse('a', ['registry', 'virtual:a']);
    parse('registry');
    parse('virtual:a');
    expect(kept.get('virtual:a')).toBe(true);
    reach.reset();
    parse('a', ['virtual:a']);
    parse('virtual:a');
    expect(kept.get('virtual:a')).toBe(false);
  });
});
