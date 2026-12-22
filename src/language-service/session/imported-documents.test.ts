import { describe, expect, it } from 'bun:test';
import { DocumentStore } from './document-store.js';
import { ImportedDocuments } from './imported-documents.js';
import { RevisionClock } from './revision-clock.js';

const text = (n: number): string => `"use typeshade";\nexport const k = ${String(n)}\n`;

function imported(disk: { text: string }, reads: string[] = []) {
  const clock = new RevisionClock();
  const store = new DocumentStore(clock, undefined);
  const documents = new ImportedDocuments(store, clock, (uri) => {
    reads.push(uri);
    return uri === '/b.ts' ? disk.text : undefined;
  });
  return { store, documents, reads };
}

describe('the documents read through readDocument', () => {
  it('take the version key imported.<revision>', () => {
    const { documents } = imported({ text: text(2) });
    expect(documents.versionKeyOf('/b.ts')).toMatch(/^imported\.\d+$/);
    expect(documents.read('/b.ts')?.text).toBe(text(2));
  });

  it('are absent when the host knows no such uri', () => {
    const { documents } = imported({ text: text(2) });
    expect(documents.read('/never-opened.ts')).toBeUndefined();
    expect(documents.versionKeyOf('/never-opened.ts')).toBeUndefined();
  });

  it('are read once until the store changes', () => {
    const { documents, reads, store } = imported({ text: text(2) });
    documents.read('/b.ts');
    documents.read('/b.ts');
    expect(reads).toEqual(['/b.ts']);
    store.store('/a.ts', text(1), 1);
    documents.read('/b.ts');
    expect(reads).toEqual(['/b.ts', '/b.ts']);
  });

  it('keep their version key when the disk text is the same after a store change', () => {
    const { documents, store } = imported({ text: text(2) });
    const first = documents.versionKeyOf('/b.ts');
    store.store('/a.ts', text(1), 1);
    expect(documents.versionKeyOf('/b.ts')).toBe(first);
  });

  it('take a new version key when the disk text changes and the store changes', () => {
    const disk = { text: text(2) };
    const { documents, store } = imported(disk);
    const first = documents.versionKeyOf('/b.ts');
    disk.text = text(3);
    expect(documents.versionKeyOf('/b.ts')).toBe(first);
    store.store('/b.ts', disk.text, 1);
    store.close('/b.ts');
    const second = documents.versionKeyOf('/b.ts');
    expect(second).toMatch(/^imported\.\d+$/);
    expect(second).not.toBe(first);
    expect(documents.read('/b.ts')?.text).toBe(text(3));
  });
});
