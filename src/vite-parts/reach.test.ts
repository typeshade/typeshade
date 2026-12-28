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

const word = (name: string): string => `part:w:${name}`;
const device = (name: string): string => `part:d:${name}`;

function graph() {
  const reach = reachOfParts({
    isRegistry: (id) => id === 'pkg:registry',
    isPackage: (id) => id.startsWith('pkg:'),
    isHelper: (id) => id.startsWith('helper:'),
    partImport: (id) => {
      if (!id.startsWith('part:')) return undefined;
      const [, kind] = id.split(':') as [string, string];
      return { part: 'write', word: kind === 'w', device: kind === 'd' };
    },
  });
  const kept = new Map<string, boolean>();
  const entries = new Set<string>();
  const parse = (...args: Parameters<typeof module_>): void =>
    reach.parsed(module_(...args), {
      isEntry: (id) => entries.has(id),
      isExternal: () => false,
      keep: (id, keep) => kept.set(id, keep),
    });
  return { reach, kept, entries, parse };
}

function runtime(g: ReturnType<typeof graph>): void {
  g.parse('pkg:runtime', ['pkg:registry']);
  g.parse('pkg:registry');
}

const on = (g: ReturnType<typeof graph>): string[] =>
  [...g.kept].filter(([, keep]) => keep).map(([id]) => id);

describe('which parts a build keeps (change 0220)', () => {
  it('keeps the word where every entry that reaches it has the runtime', () => {
    const g = graph();
    g.parse('one', ['pkg:runtime', 'shared']);
    g.parse('two', ['pkg:runtime', 'shared']);
    g.parse('shared', [word('shared')]);
    g.parse(word('shared'));
    runtime(g);
    expect(on(g)).toEqual([word('shared')]);
  });

  it('moves a shared word to the device module of the entry that has the runtime', () => {
    const g = graph();
    g.parse('play', ['pkg:runtime', 'shared', device('play')]);
    g.parse('guide', ['shared']);
    g.parse('other', ['pkg:runtime', device('other')]);
    g.parse('shared', [word('shared')]);
    for (const id of [device('play'), device('other'), word('shared')]) g.parse(id);
    runtime(g);
    expect(on(g)).toEqual([device('play')]);
  });

  it.each([
    ['imports the runtime with no device import of its own', 'alias', []],
    ['has a word of its own and no device import', 'worded', [word('worded')]],
  ])('leaves a shared word where a module %s', (_label, name, own) => {
    const g = graph();
    g.parse('play', ['shared', name]);
    g.parse(name, ['pkg:runtime', ...own]);
    g.parse('guide', ['shared']);
    g.parse('shared', [word('shared')]);
    for (const id of [...own, word('shared')]) g.parse(id);
    runtime(g);
    expect(g.kept.get(word('shared'))).toBe(true);
  });

  it('takes no external import for a module to wait for, or for a way to the runtime', () => {
    const g = graph();
    g.parse('page', ['near'], [], ['pkg:runtime']);
    g.parse('near', [word('near')], [], ['pkg:registry']);
    g.parse(word('near'));
    expect([...g.kept]).toEqual([[word('near'), false]]);
  });

  it('keeps every word, and no device import, while a module is outstanding', () => {
    const g = graph();
    g.parse('page', ['near', 'later', device('page')]);
    g.parse('near', [word('near')]);
    g.parse(word('near'));
    g.parse(device('page'));
    expect([g.kept.get(word('near')), g.kept.get(device('page'))]).toEqual([true, false]);
    g.parse('later');
    expect(g.kept.get(word('near'))).toBe(false);
  });

  it('waits for a module that is loading and that no module names yet', () => {
    const g = graph();
    g.reach.loading('page');
    g.reach.loading('second');
    g.parse('page', [word('page')]);
    g.parse(word('page'));
    expect(g.kept.get(word('page'))).toBe(true);
    g.parse('second');
    expect(g.kept.get(word('page'))).toBe(false);
  });

  it('keeps every word again when a module appears after a decision', () => {
    const g = graph();
    g.parse('a', [word('a')]);
    g.parse(word('a'));
    expect(g.kept.get(word('a'))).toBe(false);
    g.parse('b', ['pkg:runtime']);
    expect(g.kept.get(word('a'))).toBe(true);
    g.parse('pkg:runtime', ['pkg:registry', 'a']);
    g.parse('pkg:registry');
    expect(g.kept.get(word('a'))).toBe(true);
  });

  it('follows a dynamic import and a cycle from an entry that another module imports', () => {
    const g = graph();
    g.entries.add('a');
    g.parse('a', ['b', word('a')]);
    g.parse('b', ['a'], ['pkg:runtime']);
    g.parse(word('a'));
    runtime(g);
    expect(on(g)).toEqual([word('a')]);
  });

  it('waits for no module that imports itself', () => {
    const g = graph();
    g.parse('a', ['a', word('a')]);
    g.parse(word('a'));
    expect(g.kept.get(word('a'))).toBe(false);
  });

  it('counts no module that imports only a part of the package without the runtime', () => {
    const g = graph();
    g.parse('play', ['pkg:runtime', 'shared', device('play'), 'tool']);
    g.parse('tool', ['pkg:compiler', device('tool')]);
    g.parse('guide', ['shared']);
    g.parse('shared', [word('shared')]);
    g.parse('pkg:compiler');
    for (const id of [device('play'), device('tool'), word('shared')]) g.parse(id);
    runtime(g);
    expect(on(g)).toEqual([device('play')]);
  });

  it('moves the word to the module that imports the runtime when the runtime is lazy', () => {
    const g = graph();
    g.parse('one', ['shared'], ['lazy']);
    g.parse('shared', [word('shared')]);
    g.parse('lazy', ['pkg:runtime', device('lazy')]);
    for (const id of [word('shared'), device('lazy')]) g.parse(id);
    runtime(g);
    expect(on(g)).toEqual([device('lazy')]);
  });

  it('keeps the word of a lazy module that imports the runtime itself', () => {
    const g = graph();
    g.parse('one', [], ['lazy']);
    g.parse('lazy', ['pkg:runtime', 'shared', device('lazy')]);
    g.parse('shared', [word('shared')]);
    for (const id of [word('shared'), device('lazy')]) g.parse(id);
    runtime(g);
    expect(on(g)).toEqual([word('shared')]);
  });

  it('follows import() from an entry without the runtime to a file another entry imports', () => {
    const g = graph();
    g.parse('play', ['pkg:runtime', 'shared', device('play')]);
    g.parse('guide', [], ['demo']);
    g.parse('demo', ['shared']);
    g.parse('shared', [word('shared')]);
    for (const id of [device('play'), word('shared')]) g.parse(id);
    runtime(g);
    expect(on(g)).toEqual([device('play')]);
  });

  it('joins two entries through an external module both import', () => {
    const g = graph();
    g.parse('play', ['pkg:runtime', device('play')], [], ['store']);
    g.parse('guide', ['words'], [], ['store']);
    g.parse('words', [word('words')]);
    for (const id of [device('play'), word('words')]) g.parse(id);
    runtime(g);
    expect(on(g)).toEqual([device('play')]);
  });

  it('joins no two entries through a helper of the bundler or a module of the package', () => {
    const g = graph();
    g.parse('play', ['pkg:runtime', 'pkg:compiler', 'helper:preload', device('play')]);
    g.parse('guide', ['pkg:compiler', 'helper:preload', 'words']);
    g.parse('words', [word('words')]);
    for (const id of ['pkg:compiler', 'helper:preload', device('play'), word('words')]) g.parse(id);
    runtime(g);
    expect(on(g)).toEqual([]);
  });

  it('keeps the words of an entry that shares a module with one that takes a device unseen', () => {
    const g = graph();
    g.parse('play', ['other', 'store']);
    g.parse('other', ['pkg:runtime']);
    g.parse('guide', ['store', 'words']);
    g.parse('words', [word('words')]);
    g.parse('store');
    g.parse(word('words'));
    runtime(g);
    expect(on(g)).toEqual([word('words')]);
  });

  it('keeps the word of a module of the package, in each group that reaches it', () => {
    const g = graph();
    g.parse('one', ['pkg:runtime', 'pkg:face']);
    g.parse('two', ['pkg:runtime', 'pkg:face']);
    g.parse('pkg:face', [word('face')]);
    g.parse(word('face'));
    runtime(g);
    expect(on(g)).toEqual([word('face')]);
  });
});
