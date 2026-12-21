import { describe, expect, it } from 'bun:test';
import { Workspace } from './workspace.js';

const text = (n: number): string => `"use typeshade";\nexport const k = ${String(n)}\n`;

describe('the version key of a uri in a workspace', () => {
  it('is 0 for an unknown uri, imported.<revision> for a read file, and the document key for an open one', () => {
    const workspace = new Workspace({
      readDocument: (uri) => (uri === '/b.ts' ? text(2) : undefined),
    });
    expect(workspace.versionKeyOf('/never-opened.ts')).toBe('0');
    expect(workspace.versionKeyOf('/b.ts')).toMatch(/^imported\.\d+$/);
    workspace.store.store('/b.ts', text(2), 1);
    expect(workspace.versionKeyOf('/b.ts')).not.toMatch(/^imported\./);
  });
});

describe('the text of a uri in a workspace', () => {
  it('is the open document before the file the host reads', () => {
    const workspace = new Workspace({ readDocument: () => text(9) });
    expect(workspace.textOf('/b.ts')).toBe(text(9));
    workspace.store.store('/b.ts', text(1), 1);
    expect(workspace.textOf('/b.ts')).toBe(text(1));
    workspace.store.close('/b.ts');
    expect(workspace.textOf('/b.ts')).toBe(text(9));
  });

  it('is the package.json that the host reads, for the default import rule', () => {
    const manifest = '/p/node_modules/lib/package.json';
    const workspace = new Workspace({
      readDocument: (uri) =>
        uri === manifest ? '{"name":"lib","version":"1.0.0","main":"x.ts"}' : undefined,
    });
    expect(workspace.textOf(manifest)).toContain('"version":"1.0.0"');
  });

  it('is the text of a Windows document under both spellings', () => {
    const workspace = new Workspace({});
    workspace.store.store('C:\\project\\main.shade.ts', text(1), undefined);
    expect(workspace.textOf('C:/project/main.shade.ts')).toBe(text(1));
    expect(workspace.isOpen('C:\\project\\main.shade.ts')).toBe(true);
  });
});

describe('the import rule of a workspace', () => {
  it('resolves a relative specifier against the importing document', () => {
    const workspace = new Workspace({});
    expect(workspace.resolveImportUri('file:///src/main.ts', '../lib.js')).toBe('file:///lib.ts');
    expect(workspace.resolveImportUri('C:\\project\\main.ts', './lib/noise.shade.ts')).toBe(
      'C:/project/lib/noise.shade.ts',
    );
  });

  it('takes the rule the host gives', () => {
    const workspace = new Workspace({ resolveImport: (from, specifier) => `${from}:${specifier}` });
    expect(workspace.resolveImportUri('/a.ts', 'x')).toBe('/a.ts:x');
  });

  it('finds a package through the package.json that the host reads', () => {
    const files: Record<string, string> = {
      '/p/node_modules/lib/package.json': '{"name":"lib","exports":"./x.ts"}',
    };
    const workspace = new Workspace({ readDocument: (uri) => files[uri] });
    expect(workspace.resolveImportUri('/p/a/main.ts', 'lib')).toBe('/p/node_modules/lib/x.ts');
  });
});

describe('the ambient lib of a workspace', () => {
  it('is never a document, under the uri the adapter wrote it to', () => {
    const workspace = new Workspace({ ambientLibUri: 'C:\\lib.typeshade.d.ts' });
    workspace.store.store('C:/lib.typeshade.d.ts', 'declare const evil: 1', 3);
    expect(workspace.isOpen('C:/lib.typeshade.d.ts')).toBe(false);
    expect(workspace.ambientLibUri).toBe('C:/lib.typeshade.d.ts');
  });
});
