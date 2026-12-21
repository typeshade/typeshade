import { afterEach, describe, expect, it, vi } from 'vitest';
import { compile } from './compile.js';
import { killApiChildProcesses } from './program/api-child-processes.js';
import { TypeScriptProcessLost } from './program/transport-failure.js';

const armed = vi.hoisted(() => ({ kill: false }));

vi.mock('./link/link-symbols.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./link/link-symbols.js')>();
  const { killApiChildProcesses: kill } = await import('./program/api-child-processes.js');
  return {
    ...actual,
    createLinkSymbols: (...args: Parameters<typeof actual.createLinkSymbols>) => {
      if (armed.kill) {
        armed.kill = false;
        kill();
      }
      return actual.createLinkSymbols(...args);
    },
  };
});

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
