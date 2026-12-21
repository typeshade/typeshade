import { describe, expect, it } from 'bun:test';
import { SHADE_DTS } from './ambient.js';
import { TypeshadeHost } from './host.js';

const text = (n: number): string => `"use typeshade";\nexport const k = ${String(n)}\n`;
const IMPORTER = '"use typeshade";\nimport { k } from "./b.js"\nexport const m = k\n';

describe('TypeshadeHost script versions', () => {
  it('never repeat for a uri whose text differs, under a repeated or omitted adapter version', () => {
    const host = new TypeshadeHost();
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
      host.openDocument('/a.ts', body, version);
      const scriptVersion = host.getScriptVersion('/a.ts');
      for (const [otherText, otherVersion] of seen) {
        if (otherText !== body) expect(scriptVersion).not.toBe(otherVersion);
      }
      seen.set(body, scriptVersion);
    }
    expect(new Set(seen.values()).size).toBe(seen.size);
  });

  it('never repeat for a uri that is closed and opened again with other text under the same version', () => {
    const host = new TypeshadeHost();
    host.openDocument('/a.ts', text(1), 1);
    const first = host.getScriptVersion('/a.ts');
    host.closeDocument('/a.ts');
    host.openDocument('/a.ts', text(2), 1);
    expect(host.getScriptVersion('/a.ts')).not.toBe(first);
  });

  it('keep one value for the same text under the same version, and move with a new version', () => {
    const host = new TypeshadeHost();
    host.openDocument('/a.ts', text(1), 4);
    const first = host.getScriptVersion('/a.ts');
    host.updateDocument('/a.ts', text(1), 4);
    expect(host.getScriptVersion('/a.ts')).toBe(first);
    host.updateDocument('/a.ts', text(1), 5);
    expect(host.getScriptVersion('/a.ts')).not.toBe(first);
  });

  it('are the same for a uri after a change to another uri', () => {
    const host = new TypeshadeHost();
    host.openDocument('/a.ts', text(1), 1);
    host.openDocument('/c.ts', text(5), 1);
    const before = host.getScriptVersion('/a.ts');
    host.updateDocument('/c.ts', text(6), 1);
    expect(host.getScriptVersion('/a.ts')).toBe(before);
  });

  it('name the ambient lib 1, an unknown uri 0, and a file read from disk apart from a document', () => {
    const host = new TypeshadeHost({
      readDocument: (uri) => (uri === '/b.ts' ? text(2) : undefined),
    });
    host.openDocument('/a.ts', IMPORTER, 1);
    host.getScriptSnapshot('/a.ts');
    host.resolveModuleNameLiterals([{ text: './b.js' } as never], '/a.ts');
    expect(host.getScriptVersion('/never-opened.ts')).toBe('0');
    expect(host.getScriptVersion('/b.ts')).toMatch(/^imported\.\d+$/);
    host.openDocument('/b.ts', text(2), 1);
    expect(host.getScriptVersion('/b.ts')).not.toMatch(/^imported\./);
  });
});

describe('TypeshadeHost imported files', () => {
  it('take a script version imported.<revision> that moves when the disk text changes', () => {
    let disk = text(2);
    const host = new TypeshadeHost({ readDocument: (uri) => (uri === '/b.ts' ? disk : undefined) });
    host.openDocument('/a.ts', IMPORTER, 1);
    const resolve = (): void => {
      host.resolveModuleNameLiterals([{ text: './b.js' } as never], '/a.ts');
    };
    resolve();
    const first = host.getScriptVersion('/b.ts');
    expect(first).toMatch(/^imported\.\d+$/);
    resolve();
    expect(host.getScriptVersion('/b.ts')).toBe(first);
    disk = text(3);
    host.openDocument('/b.ts', disk, 1);
    host.closeDocument('/b.ts');
    resolve();
    const second = host.getScriptVersion('/b.ts');
    expect(second).toMatch(/^imported\.\d+$/);
    expect(second).not.toBe(first);
    expect(host.getDocumentText('/b.ts')).toBe(disk);
  });

  it('give two paths to one package name, version and file the same package identity', () => {
    const manifest = (version: string): string =>
      JSON.stringify({ name: 'lib', version, main: 'x.ts' });
    const files: Record<string, string> = {
      '/p/a/node_modules/lib/package.json': manifest('1.0.0'),
      '/p/a/node_modules/lib/x.ts': text(1),
      '/p/b/node_modules/lib/package.json': manifest('1.0.0'),
      '/p/b/node_modules/lib/x.ts': text(1),
      '/p/c/node_modules/lib/package.json': manifest('2.0.0'),
      '/p/c/node_modules/lib/x.ts': text(1),
    };
    const host = new TypeshadeHost({ readDocument: (uri) => files[uri] });
    const packageIdOf = (from: string): unknown =>
      host.resolveModuleNameLiterals([{ text: 'lib/x.js' } as never], from)[0]!.resolvedModule
        ?.packageId;
    const first = packageIdOf('/p/a/main.ts');
    expect(first).toEqual({ name: 'lib', subModuleName: 'x.ts', version: '1.0.0' });
    expect(packageIdOf('/p/b/main.ts')).toEqual(first);
    expect(packageIdOf('/p/c/main.ts')).not.toEqual(first);
  });
});

describe('TypeshadeHost ambient lib and document store', () => {
  it('serves the ambient lib first and never stores it as a document', () => {
    const host = new TypeshadeHost({ ambientLibUri: '/lib.typeshade.d.ts' });
    host.openDocument('/lib.typeshade.d.ts', 'declare const evil: 1', 3);
    host.openDocument('/a.ts', text(1), 1);
    expect(host.hasDocument('/lib.typeshade.d.ts')).toBe(false);
    expect(host.openUris()).toEqual(['/a.ts']);
    expect(host.getScriptFileNames()[0]).not.toBe('/a.ts');
    expect(host.getScriptFileNames()).toHaveLength(2);
    expect(host.getScriptSnapshot(host.getScriptFileNames()[0]!)?.getText(0, 20)).toBe(
      SHADE_DTS.slice(0, 20),
    );
  });

  it('gives the default lib an empty snapshot and loads no lib of its own', () => {
    const host = new TypeshadeHost();
    const lib = host.getDefaultLibFileName();
    expect(host.getScriptSnapshot(lib)?.getLength()).toBe(0);
    expect(host.getCompilationSettings().lib).toEqual([]);
    expect(host.getScriptFileNames()).not.toContain(lib);
  });

  it('drops a closed document from the program and drops a disk copy once the document is open', () => {
    const host = new TypeshadeHost({ readDocument: () => text(9) });
    host.openDocument('/a.ts', IMPORTER, 1);
    host.resolveModuleNameLiterals([{ text: './b.js' } as never], '/a.ts');
    expect(host.getScriptFileNames()).toContain('/b.ts');
    host.openDocument('/b.ts', text(1), 1);
    expect(host.getScriptFileNames().filter((name) => name === '/b.ts')).toHaveLength(1);
    expect(host.getDocumentText('/b.ts')).toBe(text(1));
    host.closeDocument('/b.ts');
    expect(host.getScriptFileNames()).not.toContain('/b.ts');
    expect(host.hasDocument('/b.ts')).toBe(false);
  });
});
