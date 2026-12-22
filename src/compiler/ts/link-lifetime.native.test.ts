import { describe, expect, it } from 'bun:test';
import { heldSnapshots } from '../../testing/typescript-api-handles.js';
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
