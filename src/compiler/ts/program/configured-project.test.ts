import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Project } from 'typescript/sync';
import { afterAll, describe, expect, it } from 'bun:test';
import { diagnosticLines } from '../../../testing/diagnostic-lines.js';
import { heldSnapshots } from '../../../testing/typescript-api-handles.js';
import { openConfiguredProject, withConfiguredProject } from './configured-project.js';
import { withSharedApi } from './session.js';

const root = mkdtempSync(join(tmpdir(), 'typeshade-configured-project-'));
const config = join(root, 'tsconfig.json');
const broken = join(root, 'broken.json');

writeFileSync(
  config,
  JSON.stringify({
    compilerOptions: {
      module: 'esnext',
      moduleResolution: 'bundler',
      allowImportingTsExtensions: true,
      noEmit: true,
      noLib: true,
      types: [],
    },
    include: ['a.ts'],
  }),
);
writeFileSync(join(root, 'a.ts'), 'export const a: number = 1;\n');
writeFileSync(broken, '{ "compilerOptions": { "module": "nope" }, "include": ["a.ts"] }');

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const WRONG = {
  fileName: join(root, 'wrong.ts'),
  text: "import { a } from './a.ts';\nexport const f: string = a;\n",
};

function fileDiagnostics(project: Project) {
  return project.program.getSemanticDiagnostics().filter((d) => d.fileName !== undefined);
}

describe('withConfiguredProject', () => {
  it('reads the files of the configuration and finds no error in them', () => {
    const names = withConfiguredProject(config, ({ program }) => program.getRootFileNames());
    expect<unknown>(names).toEqual([join(root, 'a.ts')]);
    expect(withConfiguredProject(config, fileDiagnostics)).toEqual([]);
  });

  it('adds a file of its own to the configuration and reads its error', () => {
    const found = withConfiguredProject(config, fileDiagnostics, { files: [WRONG] });
    expect(diagnosticLines(found, root)).toEqual([
      "wrong.ts(2): TS2322 Type 'number' is not assignable to type 'string'.",
    ]);
  });

  it('lets the options it is given replace the options of the configuration', () => {
    const found = withConfiguredProject(config, ({ program }) => program.getRootFileNames(), {
      rootFiles: [WRONG.fileName],
      files: [WRONG],
    });
    expect<unknown>(found).toEqual([WRONG.fileName]);
  });

  it('throws for a configuration that has an error', () => {
    expect(() => withConfiguredProject(broken, () => undefined)).toThrow(broken);
  });
});

describe('openConfiguredProject', () => {
  it('holds the project until close()', () => {
    const before = withSharedApi(heldSnapshots);
    const open = openConfiguredProject(config, { files: [WRONG] });
    expect(withSharedApi(heldSnapshots)).toBe(before + 1);
    expect(open.use(fileDiagnostics)).toHaveLength(1);
    open.close();
    expect(withSharedApi(heldSnapshots)).toBe(before);
  });
});
