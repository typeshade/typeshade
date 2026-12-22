import { describe, expect, it } from 'bun:test';
import { DocumentStore } from './document-store.js';
import { RevisionClock } from './revision-clock.js';

const text = (n: number): string => `"use typeshade";\nexport const k = ${String(n)}\n`;
const newStore = (ignoredUri?: string): DocumentStore =>
  new DocumentStore(new RevisionClock(), ignoredUri);

describe('the version key of a stored document', () => {
  it('never repeats for a uri whose text differs, under a repeated or omitted adapter version', () => {
    const store = newStore();
    const seen = new Map<string, string>();
    const sequence: [string, number | undefined][] = [
      [text(1), 1],
      [text(2), 1],
      [text(1), 1],
      [text(3), undefined],
      [text(1), undefined],
      [text(2), 7],
      [text(1), 7],
    ];
    for (const [body, version] of sequence) {
      store.store('/a.ts', body, version);
      const key = store.versionKeyOf('/a.ts')!;
      for (const [otherText, otherKey] of seen) {
        if (otherText !== body) expect(key).not.toBe(otherKey);
      }
      seen.set(body, key);
    }
    expect(new Set(seen.values()).size).toBe(seen.size);
  });

  it('never repeats for a uri that is closed and opened again with other text under the same version', () => {
    const store = newStore();
    store.store('/a.ts', text(1), 1);
    const first = store.versionKeyOf('/a.ts');
    store.close('/a.ts');
    store.store('/a.ts', text(2), 1);
    expect(store.versionKeyOf('/a.ts')).not.toBe(first);
  });

  it('keeps one value for the same text under the same version, and moves with a new version', () => {
    const store = newStore();
    store.store('/a.ts', text(1), 4);
    const first = store.versionKeyOf('/a.ts');
    store.store('/a.ts', text(1), 4);
    expect(store.versionKeyOf('/a.ts')).toBe(first);
    store.store('/a.ts', text(1), 5);
    expect(store.versionKeyOf('/a.ts')).not.toBe(first);
  });

  it('stays the same for a uri after a change to another uri', () => {
    const store = newStore();
    store.store('/a.ts', text(1), 1);
    store.store('/c.ts', text(5), 1);
    const before = store.versionKeyOf('/a.ts');
    store.store('/c.ts', text(6), 1);
    expect(store.versionKeyOf('/a.ts')).toBe(before);
  });

  it('is undefined for a uri that was never stored', () => {
    expect(newStore().versionKeyOf('/never-opened.ts')).toBeUndefined();
  });
});

describe('the generation of a store', () => {
  it('moves on every store and every close, whether or not a text changed', () => {
    const store = newStore();
    const start = store.generation;
    store.store('/a.ts', text(1), 1);
    store.store('/a.ts', text(1), 1);
    expect(store.generation).toBe(start + 2);
    store.close('/a.ts');
    expect(store.generation).toBe(start + 3);
  });
});

describe('the documents of a store', () => {
  it('never keeps the ambient lib uri as a document', () => {
    const store = newStore('/lib.typeshade.d.ts');
    store.store('/lib.typeshade.d.ts', 'declare const evil: 1', 3);
    store.store('/a.ts', text(1), 1);
    expect(store.has('/lib.typeshade.d.ts')).toBe(false);
    expect(store.uris()).toEqual(['/a.ts']);
  });

  it('reads one document under the native and the slash spelling of a Windows path', () => {
    const store = newStore();
    store.store('C:\\project\\main.shade.ts', 'const value = 1;', undefined);
    const version = store.versionKeyOf('C:/project/main.shade.ts');
    expect(store.textOf('C:/project/main.shade.ts')).toBe('const value = 1;');
    store.store('C:/project/main.shade.ts', 'const value = 2;', undefined);
    expect(store.textOf('C:\\project\\main.shade.ts')).toBe('const value = 2;');
    expect(store.versionKeyOf('C:\\project\\main.shade.ts')).not.toBe(version);
    expect(store.uris()).toEqual(['C:/project/main.shade.ts']);
    store.close('C:\\project\\main.shade.ts');
    expect(store.has('C:/project/main.shade.ts')).toBe(false);
  });
});
