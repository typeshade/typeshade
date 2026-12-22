import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { heldSnapshots } from '../../testing/typescript-api-handles.js';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';
import { linkProgram } from './link.js';
import { killApiChildProcesses } from './program/api-child-processes.js';
import { withSharedApi } from './program/session.js';

const D = '"use typeshade";\n';

type Files = Readonly<Record<string, string>>;

function linked(files: Files, entry: string, reads: string[] = []) {
  return linkProgram([{ fileName: entry, text: files[entry]! }], {
    readDocument: (fileName) => {
      reads.push(fileName);
      return files[fileName];
    },
  });
}

const DIAMOND: Files = {
  '/w/main.shade.ts': `${D}import { a } from "./a.shade.ts";\nimport { b } from "./b.shade.ts";\nimport { n } from "shade-noise";\nexport function f(): f32 { return a() + b() + n(); }\n`,
  '/w/a.shade.ts': `${D}import { c } from "./c.shade.ts";\nimport { n } from "shade-noise";\nexport function a(): f32 { return c() + n(); }\n`,
  '/w/b.shade.ts': `${D}import { c } from "./c.shade.ts";\nexport function b(): f32 { return c(); }\n`,
  '/w/c.shade.ts': `${D}export function c(): f32 { return 1.; }\n`,
  '/w/node_modules/shade-noise/package.json': JSON.stringify({
    name: 'shade-noise',
    version: '1.0.0',
    exports: { typeshade: './index.shade.ts' },
  }),
  '/w/node_modules/shade-noise/index.shade.ts': `${D}export function n(): f32 { return 2.; }\n`,
};

describe('what the linker reads (Rule 3.9)', () => {
  it('reads each file once, and each package.json once, in a diamond of imports', () => {
    const reads: string[] = [];
    const result = linked(DIAMOND, '/w/main.shade.ts', reads);
    expect(result.diagnostics).toEqual([]);
    const counts = new Map<string, number>();
    for (const name of reads) counts.set(name, (counts.get(name) ?? 0) + 1);
    expect([...counts.values()].every((count) => count === 1)).toBe(true);
    expect([...counts.keys()].sort()).toEqual(
      [
        '/w/a.shade.ts',
        '/w/b.shade.ts',
        '/w/c.shade.ts',
        '/w/node_modules/shade-noise/index.shade.ts',
        '/w/node_modules/shade-noise/package.json',
      ].sort(),
    );
  });

  it('refuses an import that exists on disk when readDocument gives no text for it', () => {
    const directory = mkdtempSync(join(tmpdir(), 'typeshade-link-'));
    try {
      const lib = join(directory, 'lib.shade.ts').replaceAll('\\', '/');
      const main = join(directory, 'main.shade.ts').replaceAll('\\', '/');
      writeFileSync(lib, `${D}export function g(): f32 { return 1.; }\n`);
      const text = `${D}import { g } from "./lib.shade.ts";\nexport function f(): f32 { return g(); }\n`;
      const result = linkProgram([{ fileName: main, text }], { readDocument: () => undefined });
      expect(result.diagnostics.map((d) => d.message)).toEqual([
        `Cannot find the shader module "./lib.shade.ts" (looked for "${lib}").`,
      ]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('the trees of a link', () => {
  it('stay readable after the link, after the process that parsed them died, and hold no snapshot', () => {
    const before = withSharedApi(heldSnapshots);
    const result = linked(DIAMOND, '/w/main.shade.ts');
    expect(withSharedApi(heldSnapshots)).toBe(before);
    killApiChildProcesses();
    for (const file of result.files) {
      expect(file.sourceFile.getText()).toBe(DIAMOND[file.name]);
      expect(file.sourceFile.statements.length).toBeGreaterThan(0);
    }
  });
});

describe('the diagnostics of a link', () => {
  const FILES: Files = {
    '/w/main.shade.ts': `${D}import { a } from "./a.shade.ts";\nimport { gone } from "./gone.shade.ts";\nexport function f(): f32 { return a(); }\n`,
    '/w/a.shade.ts': `${D}import { missing } from "./c.shade.ts";\nexport function a(): f32 { return 1u; }\n`,
    '/w/c.shade.ts': `${D}export function c(): f32 { return 1.; }\n`,
  };

  it('put the import refusals first, then the syntax refusals in discovery order', () => {
    const result = linked(FILES, '/w/main.shade.ts');
    expect(result.fatal).toBe(true);
    expect(result.diagnostics.map((d) => [d.fileName, d.message])).toEqual([
      [
        '/w/main.shade.ts',
        'Cannot find the shader module "./gone.shade.ts" (looked for "/w/gone.shade.ts").',
      ],
      [
        '/w/a.shade.ts',
        'A number has no type suffix. Write "1" in place of "1u": its type comes from where it is used.',
      ],
    ]);
  });

  it('carry no virtual name, and spans that fit the text of their own file', () => {
    const files: Files = {
      ...FILES,
      '/w/a.shade.ts': `${D}import { missing } from "./c.shade.ts";\nexport function a(): f32 { return 1.; }\nexport { nowhere as x } from "./c.shade.ts";\n`,
    };
    const result = linked(files, '/w/main.shade.ts');
    expect(result.diagnostics.length).toBeGreaterThan(0);
    for (const d of result.diagnostics) {
      expect(d.fileName).not.toContain('/link/');
      const text = files[d.fileName]!;
      expect(d.start + d.length).toBeLessThanOrEqual(text.length);
      expect(text.slice(d.start, d.start + d.length)).not.toBe('');
    }
    expect(result.files.map((file) => file.name)).toEqual([
      '/w/main.shade.ts',
      '/w/a.shade.ts',
      '/w/c.shade.ts',
    ]);
    expect(result.fileName).toBe('/w/main.shade.ts.linked.ts');
  });
});

describe('the diagnostics of a linked compile', () => {
  it('name the files that the host named, for a refusal in a file that is not the entry', () => {
    const files: Files = {
      '/w/main.shade.ts': `${D}import { a } from "./a.shade.ts";\nexport function f(): f32 { return a(); }\n`,
      '/w/a.shade.ts': `export function a(): f32 { return 1.; }\n${D}`,
    };
    const result = compile(files['/w/main.shade.ts']!, {
      fileName: '/w/main.shade.ts',
      readDocument: (fileName) => files[fileName],
    });
    expect(result.diagnostics.map((d) => [d.code, d.fileName])).toEqual([
      [TS_CODES.MISPLACED_DIRECTIVE, '/w/a.shade.ts'],
    ]);
  });
});
