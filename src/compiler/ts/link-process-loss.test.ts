import { afterEach, describe, expect, it } from 'bun:test';
import { mock } from 'bun:test';
import * as linkSymbolsModule from './link/link-symbols.js';
import { killApiChildProcesses } from './program/api-child-processes.js';
import { TypeScriptProcessLost } from './program/transport-failure.js';

const armed = { kill: false };

const linkSymbolsReal = { ...linkSymbolsModule };
mock.module('./link/link-symbols.js', () => ({
  ...linkSymbolsReal,
  createLinkSymbols: (...args: Parameters<typeof linkSymbolsReal.createLinkSymbols>) => {
    if (armed.kill) {
      armed.kill = false;
      killApiChildProcesses();
    }
    return linkSymbolsReal.createLinkSymbols(...args);
  },
}));

const { compile } = await import('./compile.js');

const D = '"use typeshade";\n';
const FILES: Readonly<Record<string, string>> = {
  '/w/main.shade.ts': `${D}import { twice } from "./lib.shade.ts";\nexport function f(x: f32): f32 { return twice(x); }\n`,
  '/w/lib.shade.ts': `${D}export function twice(x: f32): f32 { return x * 2.; }\n`,
};

function linkedCompile(reads: string[]) {
  return compile(FILES['/w/main.shade.ts']!, {
    fileName: '/w/main.shade.ts',
    readDocument: (fileName) => (reads.push(fileName), FILES[fileName]),
  });
}

afterEach(() => {
  armed.kill = false;
});

describe('a linked compile that loses the TypeScript process during the link snapshot', () => {
  it('throws TypeScriptProcessLost after one read of each file, and the next compile matches', () => {
    const expected = linkedCompile([]);
    armed.kill = true;
    const reads: string[] = [];
    expect(() => linkedCompile(reads)).toThrow(TypeScriptProcessLost);
    expect(reads).toEqual(['/w/lib.shade.ts']);
    const again = linkedCompile([]);
    expect(again.diagnostics).toEqual([]);
    expect(again.wgsl).toBe(expected.wgsl);
    killApiChildProcesses();
  });
});
