import { describe, expect, it } from 'bun:test';
import { SHADE_DTS } from '../ambient.js';
import { LanguageSession } from './language-session.js';
import { AMBIENT_PROGRAM_PATH } from './program-paths.js';

const text = (n: number): string => `"use typeshade";\nexport const k = ${String(n)}\n`;
const IMPORTER = '"use typeshade";\nimport { k } from "./b.js"\nexport const m = k\n';

describe('the plan of a program', () => {
  it('holds the ambient lib first, then the open documents', () => {
    const session = new LanguageSession({});
    session.openDocument('/a.ts', text(1), 1);
    session.openDocument('/c.ts', text(2), 1);
    const plan = session.plan();
    expect(plan.roots).toEqual([AMBIENT_PROGRAM_PATH, '/a.ts', '/c.ts']);
    expect(plan.files.get(AMBIENT_PROGRAM_PATH)).toBe(SHADE_DTS);
  });

  it('serves the text of an ambient lib the host gives', () => {
    const session = new LanguageSession({ ambientLib: 'declare const own: 1;' });
    session.openDocument('/a.ts', text(1), 1);
    expect(session.plan().files.get(AMBIENT_PROGRAM_PATH)).toBe('declare const own: 1;');
  });

  it('holds a file that an open document imports, once, and drops it with its importer', () => {
    const session = new LanguageSession({ readDocument: () => text(9) });
    session.openDocument('/a.ts', IMPORTER, 1);
    expect(session.plan().roots).toEqual([AMBIENT_PROGRAM_PATH, '/a.ts', '/b.ts']);
    session.openDocument('/b.ts', text(1), 1);
    const plan = session.plan();
    expect(plan.roots.filter((root) => root === '/b.ts')).toHaveLength(1);
    expect(plan.files.get('/b.ts')).toBe(text(1));
    session.closeDocument('/b.ts');
    expect(session.plan().files.get('/b.ts')).toBe(text(9));
    session.closeDocument('/a.ts');
    expect(session.plan().roots).toEqual([AMBIENT_PROGRAM_PATH]);
  });

  it('resolves a specifier statically, beside the directory of its importer', () => {
    const session = new LanguageSession({ readDocument: () => text(9) });
    session.openDocument('/dir/a.ts', IMPORTER, 1);
    expect(session.plan().resolutions).toEqual({
      fallback: 'unresolved',
      entries: [
        {
          moduleName: './b.js',
          containingDirectory: '/dir',
          result: { resolvedFileName: '/dir/b.ts' },
        },
      ],
    });
  });

  it('leaves a specifier out when the host reads no file for it', () => {
    const session = new LanguageSession({});
    session.openDocument('/a.ts', IMPORTER, 1);
    expect(session.plan().resolutions.entries).toEqual([]);
    expect(session.plan().roots).toEqual([AMBIENT_PROGRAM_PATH, '/a.ts']);
  });

  it('gives two copies of one package version one package id', () => {
    const manifest = '{"name":"lib","version":"1.0.0","main":"x.ts"}';
    const files: Record<string, string> = {
      '/p/a/node_modules/lib/package.json': manifest,
      '/p/a/node_modules/lib/x.ts': text(1),
      '/p/b/node_modules/lib/package.json': manifest,
      '/p/b/node_modules/lib/x.ts': text(1),
    };
    const session = new LanguageSession({ readDocument: (uri) => files[uri] });
    const user = '"use typeshade";\nimport { k } from "lib/x.js"\nexport const m = k\n';
    session.openDocument('/p/a/main.ts', user, 1);
    session.openDocument('/p/b/main.ts', user, 1);
    const ids = session
      .plan()
      .resolutions.entries.map((entry) => entry.result.packageId)
      .filter((id) => id !== undefined);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toEqual(ids[1]);
    expect(ids[0]).toMatchObject({ name: 'lib', version: '1.0.0', subModuleName: 'x.ts' });
  });

  it('reuses its plan until the store changes', () => {
    const session = new LanguageSession({});
    session.openDocument('/a.ts', text(1), 1);
    const first = session.plan();
    expect(session.plan()).toBe(first);
    session.openDocument('/a.ts', text(2), 1);
    expect(session.plan()).not.toBe(first);
  });

  it('holds the projected text of an open document, and the written text of a file it reads', () => {
    const session = new LanguageSession({ readDocument: () => 'export const n: vec3<f32> = 1;' });
    session.openDocument('/a.ts', IMPORTER, 1);
    const programText = session.plan().programTextOf('/b.ts')!;
    expect(programText).not.toContain('<f32>');
    expect(programText).toHaveLength('export const n: vec3<f32> = 1;'.length);
    expect(session.plan().projectionOf('/a.ts')).toBeDefined();
    expect(session.plan().projectionOf('/b.ts')).toBeUndefined();
  });
});
