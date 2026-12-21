import { describe, expect, it } from 'bun:test';
import { DocumentStore } from './document-store.js';
import { PackageManifests } from './package-manifests.js';
import { RevisionClock } from './revision-clock.js';

const MANIFEST = '/p/node_modules/lib/package.json';

function manifests(files: Record<string, string>) {
  const reads: string[] = [];
  const store = new DocumentStore(new RevisionClock(), undefined);
  const read = new PackageManifests(store, (uri) => {
    reads.push(uri);
    return files[uri];
  });
  return { store, read: read.read, reads };
}

describe('the package manifests of a session', () => {
  it('read one package.json once until the store changes', () => {
    const { read, reads, store } = manifests({ [MANIFEST]: '{"name":"lib"}' });
    expect(read(MANIFEST)).toBe('{"name":"lib"}');
    expect(read(MANIFEST)).toBe('{"name":"lib"}');
    expect(reads).toEqual([MANIFEST]);
    store.store('/p/a.ts', '"use typeshade";', 1);
    read(MANIFEST);
    expect(reads).toEqual([MANIFEST, MANIFEST]);
  });

  it('find a package installed while a document is open at the next store change', () => {
    const files: Record<string, string> = {};
    const { read, store } = manifests(files);
    expect(read(MANIFEST)).toBeUndefined();
    files[MANIFEST] = '{"name":"lib","version":"1.0.0"}';
    expect(read(MANIFEST)).toBeUndefined();
    store.store('/p/a.ts', '"use typeshade";', 1);
    expect(read(MANIFEST)).toBe('{"name":"lib","version":"1.0.0"}');
  });

  it('prefer an open document over the disk', () => {
    const { read, store } = manifests({ [MANIFEST]: 'disk' });
    store.store(MANIFEST, 'open', 1);
    expect(read(MANIFEST)).toBe('open');
  });

  it('read no file that is not a package.json', () => {
    const { read, reads } = manifests({ '/p/a.ts': 'x' });
    expect(read('/p/a.ts')).toBeUndefined();
    expect(reads).toEqual([]);
  });
});
