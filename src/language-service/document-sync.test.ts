import { describe, expect, it } from 'bun:test';
import { isTypeshadeSource } from '../compiler/ts/source-file.js';
import { DocumentSync, type SyncHost } from './document-sync.js';
import { createTypeshadeLanguageService } from './service.js';

const CLEAN = `"use typeshade";

class Color {
  color: location<0, vec4>;
}

export function tint(x: f32): f32 {
  return x * 0.5;
}

@fragment
export function fs(): Color {
  return { color: vec4(tint(1.), 0., 0., 1.) };
}
`;

const CLEAN_WITHOUT_DIRECTIVE = CLEAN.replace('"use typeshade";\n', '');

const LIB = `"use typeshade";

export function double(x: f32): f32 {
  return x * 2.;
}
`;

const MAIN = `"use typeshade";

import { double } from './lib.shade.js';

@fragment
export function fs(): f32 {
  return double(2.);
}
`;

function memoryProject(files: Readonly<Record<string, string>>) {
  const texts = new Map(Object.entries(files));
  const versions = new Map([...texts.keys()].map((name) => [name, 1]));
  let projectVersion = 1;
  const host: SyncHost = {
    getScriptFileNames: () => [...texts.keys()],
    getScriptVersion: (fileName) => String(versions.get(fileName) ?? 0),
    getScriptSnapshot: (fileName) => {
      const text = texts.get(fileName);
      return text === undefined
        ? undefined
        : { getText: (start, end) => text.slice(start, end), getLength: () => text.length };
    },
    readFile: (fileName) => texts.get(fileName),
    getProjectVersion: () => String(projectVersion),
  };
  return {
    host,
    edit(fileName: string, text: string): void {
      texts.set(fileName, text);
      versions.set(fileName, (versions.get(fileName) ?? 1) + 1);
      projectVersion += 1;
    },
    remove(fileName: string): void {
      texts.delete(fileName);
      versions.delete(fileName);
      projectVersion += 1;
    },
  };
}

function setup(files: Readonly<Record<string, string>>) {
  const project = memoryProject(files);
  const shade = createTypeshadeLanguageService({
    readDocument: (uri): string | undefined => sync.readDocument(uri),
  });
  const sync: DocumentSync = new DocumentSync(
    (_, text) => isTypeshadeSource(text),
    project.host,
    shade,
  );
  return { project, shade, sync };
}

const codesFor = (
  shade: ReturnType<typeof createTypeshadeLanguageService>,
  uri: string,
): (number | string)[] => shade.getDiagnostics(uri).map((d) => d.code);

describe('document sync', () => {
  it('opens a shader and keeps it current', () => {
    const { project, shade, sync } = setup({ '/p/a.shade.ts': CLEAN });
    expect(sync.sync('/p/a.shade.ts', true)).toBe(true);
    expect(shade.getDiagnostics('/p/a.shade.ts')).toEqual([]);

    project.edit('/p/a.shade.ts', CLEAN.replace('x * 0.5', 'x * nope'));
    sync.sync('/p/a.shade.ts', true);
    expect(shade.getDiagnostics('/p/a.shade.ts').length).toBeGreaterThan(0);
  });

  it('closes a file that loses its directive, which nothing else can', () => {
    const { shade, sync } = setup({ '/p/a.shade.ts': CLEAN });
    sync.sync('/p/a.shade.ts', true);
    expect(sync.openFileNames()).toEqual(['/p/a.shade.ts']);

    expect(sync.sync('/p/a.shade.ts', false)).toBe(false);
    expect(sync.openFileNames()).toEqual([]);
    expect(shade.getDiagnostics('/p/a.shade.ts')).toEqual([]);
  });

  it('drops a file the project no longer holds, on the next project version', () => {
    const { project, sync } = setup({ '/p/a.shade.ts': CLEAN, '/p/b.shade.ts': LIB });
    sync.sync('/p/a.shade.ts', true);
    sync.sync('/p/b.shade.ts', true);
    expect(sync.openFileNames()).toHaveLength(2);

    project.remove('/p/b.shade.ts');
    sync.sync('/p/a.shade.ts', true);
    expect(sync.openFileNames()).toEqual(['/p/a.shade.ts']);
  });

  it('serves an imported shader, and refuses one that is not a shader', () => {
    const { sync } = setup({
      '/p/lib.shade.ts': LIB,
      '/p/plain.ts': CLEAN_WITHOUT_DIRECTIVE,
    });
    expect(sync.readDocument('/p/lib.shade.ts')).toContain('use typeshade');
    expect(sync.readDocument('/p/plain.ts')).toBeUndefined();
    expect(sync.readDocument('/p/missing.shade.ts')).toBeUndefined();
  });

  it("serves a package's package.json through the host's reader, and never opens it", () => {
    const manifest = '{ "name": "shade-lib", "exports": { "typeshade": "./lib.shade.ts" } }';
    const { shade, sync } = setup({
      '/p/node_modules/shade-lib/package.json': manifest,
      '/p/node_modules/shade-lib/lib.shade.ts': LIB,
      '/p/main.shade.ts': MAIN.replace('./lib.shade.js', 'shade-lib'),
    });
    expect(sync.readDocument('/p/node_modules/shade-lib/package.json')).toBe(manifest);
    sync.sync('/p/main.shade.ts', true);
    expect(codesFor(shade, '/p/main.shade.ts')).toEqual([]);
    sync.sync('/p/main.shade.ts', true);
    expect(sync.openFileNames()).toContain('/p/node_modules/shade-lib/lib.shade.ts');
    expect(sync.openFileNames()).not.toContain('/p/node_modules/shade-lib/package.json');
  });

  it('carries an edit to an imported shader into the importer, without being asked about it', () => {
    const { project, shade, sync } = setup({ '/p/main.shade.ts': MAIN, '/p/lib.shade.ts': LIB });
    sync.sync('/p/main.shade.ts', true);
    expect(codesFor(shade, '/p/main.shade.ts')).toEqual([]);
    sync.sync('/p/main.shade.ts', true);
    expect(sync.openFileNames()).toContain('/p/lib.shade.ts');

    project.edit('/p/lib.shade.ts', LIB.replace('double', 'twice'));
    sync.sync('/p/main.shade.ts', true);
    expect(codesFor(shade, '/p/main.shade.ts')).toEqual(['TS8072']);

    project.edit('/p/lib.shade.ts', LIB);
    sync.sync('/p/main.shade.ts', true);
    expect(codesFor(shade, '/p/main.shade.ts')).toEqual([]);
  });

  it('serves a file again after its directive comes back', () => {
    const { sync } = setup({ '/p/lib.shade.ts': LIB });
    expect(sync.readDocument('/p/lib.shade.ts')).toContain('use typeshade');
    sync.sync('/p/lib.shade.ts', false);
    expect(sync.openFileNames()).toEqual([]);
    expect(sync.readDocument('/p/lib.shade.ts')).toContain('use typeshade');
  });
});
