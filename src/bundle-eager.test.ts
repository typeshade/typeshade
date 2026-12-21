import { describe, expect, it } from 'bun:test';
import {
  eagerBlindness,
  eagerGraph,
  eagerProblems,
  EAGER_SLACK_BYTES,
  type Chunk,
} from '../scripts/bundle-boundary/eager-runtime.js';

const chunk = (
  name: string,
  modules: Record<string, number>,
  imports: string[] = [],
  isEntry = false,
): Chunk => ({
  name,
  code: 'x'.repeat(Object.values(modules).reduce((a, b) => a + b, 0)),
  isEntry,
  imports,
  modules,
});

const alone = eagerGraph([
  chunk(
    'entry.js',
    { 'src/runtime/program.ts': 4000, 'src/core/host-entry/layout.ts': 1500 },
    [],
    true,
  ),
]);

const notIgnored = (): boolean => false;

describe('the eager chunk of the runtime with a lazy compiler', () => {
  it('follows the static imports of the entry and not the lazy chunks', () => {
    const graph = eagerGraph([
      chunk('entry.js', { 'a.ts': 10 }, ['shared.js'], true),
      chunk('shared.js', { 'b.ts': 20, 'a.ts': 5 }),
      chunk('lazy.js', { 'c.ts': 400 }, ['shared.js']),
    ]);
    expect(graph.raw).toBe(35);
    expect(graph.chunks).toBe(2);
    expect([...graph.modules]).toEqual([
      ['a.ts', 15],
      ['b.ts', 20],
    ]);
  });

  it('passes when it holds the modules of the runtime alone and a little more', () => {
    const shared = eagerGraph([
      chunk(
        'entry.js',
        {
          'src/runtime/program.ts': 4100,
          'src/core/host-entry/layout.ts': 1500,
          'src/core/tiny.ts': 300,
        },
        [],
        true,
      ),
    ]);
    expect(eagerProblems(alone, shared, notIgnored)).toEqual([]);
  });

  it('names a large module that only the page with the compiler loads', () => {
    const shared = eagerGraph([
      chunk(
        'entry.js',
        {
          'src/runtime/program.ts': 4000,
          'src/core/host-entry/layout.ts': 1500,
          'src/core/host-entry.ts': 3000,
        },
        [],
        true,
      ),
    ]);
    expect(eagerProblems(alone, shared, notIgnored)).toEqual([
      expect.stringContaining('src/core/host-entry.ts (3000 bytes) is in the eager chunk'),
    ]);
  });

  it('spares the module of the measuring entry', () => {
    const shared = eagerGraph([
      chunk('entry.js', { 'src/runtime/program.ts': 4000, 'dist/entry.ts': 2500 }, [], true),
    ]);
    expect(eagerProblems(alone, shared, (m) => m === 'dist/entry.ts')).toEqual([]);
  });

  it('refuses growth past the slack in modules both builds load', () => {
    const shared = eagerGraph([
      chunk(
        'entry.js',
        {
          'src/runtime/program.ts': 4000 + EAGER_SLACK_BYTES + 1,
          'src/core/host-entry/layout.ts': 1500,
        },
        [],
        true,
      ),
    ]);
    expect(eagerProblems(alone, shared, notIgnored)).toEqual([
      expect.stringContaining(`${EAGER_SLACK_BYTES + 1} over the runtime alone`),
    ]);
  });

  it('is blind without a lazy compiler chunk or without the runtime in an eager chunk', () => {
    const lazy = chunk('lazy.js', { 'src/compiler/ts/lower.ts': 100 });
    expect(eagerBlindness(alone, alone, [chunk('entry.js', {}, [], true), lazy])).toEqual([]);
    expect(eagerBlindness(alone, alone, [chunk('entry.js', {}, [], true)])).toEqual([
      expect.stringContaining('no lazy chunk holds a module of src/compiler/'),
    ]);
    const empty = eagerGraph([chunk('entry.js', { 'a.ts': 1 }, [], true)]);
    expect(eagerBlindness(empty, alone, [lazy])).toEqual([
      expect.stringContaining('lacks src/runtime/program.ts'),
    ]);
  });
});
