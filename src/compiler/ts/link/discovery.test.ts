import { describe, expect, it, spyOn } from 'bun:test';
import { withSharedApi } from '../program/session.js';
import { discoverFiles } from './discovery.js';

const D = '"use typeshade";\n';

function parsedBy(files: Readonly<Record<string, string>>) {
  const spy = withSharedApi((api) => spyOn(api, 'createSourceFile'));
  try {
    const discovery = discoverFiles([{ fileName: '/w/main.shade.ts', text: files['main']! }], {
      readDocument: (fileName) => files[fileName.replace('/w/', '').replace('.shade.ts', '')],
    });
    return { discovery, parsed: spy.mock.calls.map(([fileName]) => String(fileName)) };
  } finally {
    spy.mockRestore();
  }
}

describe('the discovery of the files of a program (Rule 3.9)', () => {
  it('parses each shader file once, also one that two files import', () => {
    const { discovery, parsed } = parsedBy({
      main: `${D}import { a } from "./a.shade.ts";\nimport { b } from "./b.shade.ts";\n`,
      a: `${D}import { b } from "./b.shade.ts";\nexport const a = b;\n`,
      b: `${D}export const b = 1.;\n`,
    });
    expect(discovery.diagnostics).toEqual([]);
    expect(discovery.order.map((f) => f.name)).toEqual([
      '/w/main.shade.ts',
      '/w/a.shade.ts',
      '/w/b.shade.ts',
    ]);
    expect(parsed).toEqual(['/w/main.shade.ts', '/w/a.shade.ts', '/w/b.shade.ts']);
  });

  it('keeps a file with no directive out of the shader files', () => {
    const { discovery } = parsedBy({
      main: `${D}import { k } from "./k.shade.ts";\n`,
      k: 'export const k = 1;\n',
    });
    expect(discovery.order.map((f) => f.name)).toEqual(['/w/main.shade.ts']);
    expect(discovery.plain.map((p) => p.target)).toEqual(['/w/k.shade.ts']);
  });
});
