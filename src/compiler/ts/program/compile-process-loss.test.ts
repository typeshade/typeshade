import { describe, expect, it } from 'bun:test';
import { compile } from '../compile.js';
import { compileTsProgram } from '../source-file.js';
import { apiChildProcesses, killApiChildProcesses } from './api-child-processes.js';
import { withSourceUnit } from './compile-unit.js';
import { TypeScriptProcessLost } from './transport-failure.js';

const D = '"use typeshade";\n';

const RECORD_SHADER = `${D}export function f(t: Record<0 | 1, f32>): f32 { return t[0]; }\n`;

const LINKED: Readonly<Record<string, string>> = {
  '/w/main.shade.ts': `${D}import { twice } from "./lib.shade.ts";\nexport function f(x: f32): f32 { return twice(x); }\n`,
  '/w/lib.shade.ts': `${D}export function twice(x: f32): f32 { return x * 2.; }\n`,
};

describe('a compile that loses the TypeScript process (compile-pipeline design, test 5)', () => {
  it('throws TypeScriptProcessLost when the process dies inside the compile, and the next compile works', () => {
    const lost = () =>
      withSourceUnit('/w/record.shade.ts', RECORD_SHADER, (unit) => {
        killApiChildProcesses();
        return compileTsProgram(RECORD_SHADER, { unit });
      });
    expect(lost).toThrow(TypeScriptProcessLost);
    expect(compile(RECORD_SHADER).diagnostics).toEqual([]);
    expect(apiChildProcesses()).toHaveLength(1);
  });

  it('reads each file once, and returns the normal result, when the process dies during the first read', () => {
    const expected = compile(LINKED['/w/main.shade.ts']!, {
      fileName: '/w/main.shade.ts',
      readDocument: (fileName) => LINKED[fileName],
    });
    const reads: string[] = [];
    const result = compile(LINKED['/w/main.shade.ts']!, {
      fileName: '/w/main.shade.ts',
      readDocument: (fileName) => {
        if (reads.length === 0) killApiChildProcesses();
        reads.push(fileName);
        return LINKED[fileName];
      },
    });
    expect(reads).toEqual(['/w/lib.shade.ts']);
    expect(result.diagnostics).toEqual([]);
    expect(result.wgsl).toBe(expected.wgsl);
    expect(apiChildProcesses()).toHaveLength(1);
  });
});
