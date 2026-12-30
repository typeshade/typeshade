import { describe, expect, it } from 'bun:test';
import { shader } from '../../testing/results-cli.js';
import { hosted, results } from '../../testing/host-cli.js';

const A = `declare function f(x: f32): f32;
export function g(x: f32): f32 { return f(x); }
`;

const ONLY = 'and a host file holds only functions, constants and types';

describe('the host file (change 0231, rules 1 and 12)', () => {
  it.each([
    ['declare function', 'declare function h(x: f32): f32;', `2: "h" is a "declare", ${ONLY}`],
    [
      'an extern',
      'declare const k: extern<f32>;',
      `2: "k" is an extern<T>, ${ONLY}: write a constant with its value`,
    ],
    ['a binding', 'declare const u: uniform<f32>;', `2: "u" is a binding, ${ONLY}`],
    ['a module variable', 'let n: f32 = 0.;', `2: "n" is a module variable, ${ONLY}`],
    [
      'a written static field',
      'class C { static s: f32 = 0.; }',
      `2: "C.s" is a module variable, ${ONLY}`,
    ],
    [
      'an entry',
      '@fragment export function fs(): location<0, vec4> { return vec4(1.); }',
      `2: "fs" is an entry, ${ONLY}`,
    ],
    [
      'an import',
      "import { z } from './z.shade';",
      '2: it imports a file, and the saved results hold the host file alone: write it here',
    ],
  ])('refuses %s with its line', (_, line, said) => {
    expect(hosted(`${line}\n`, A)).toEqual({
      status: 2,
      stdout: '',
      stderr: `typeshade results: --host host.shade.ts:${said}.\n`,
    });
  });

  it('prints the diagnostics of a host file with an error and gives no report', () => {
    const run = hosted('export function f(x: f32): f32 { return y; }\n', A);
    expect({ status: run.status, stdout: run.stdout }).toEqual({ status: 2, stdout: '' });
    expect(run.stderr).toStartWith(
      'typeshade results: --host host.shade.ts has errors:\nhost.shade.ts:2:',
    );
    expect(run.stderr).toContain('TS8022: Unknown identifier "y".');
  });

  it('says in one sentence that a file is missing or has no directive', () => {
    const a = { 'a.shade.ts': shader(A), 'plain.ts': 'export const x = 1;\n' };
    expect(results(a, '--host', 'nope.shade.ts', 'a.shade.ts')).toEqual({
      status: 2,
      stdout: '',
      stderr: 'typeshade results: --host: no file at nope.shade.ts.\n',
    });
    expect(results(a, '--host', 'plain.ts', 'a.shade.ts')).toEqual({
      status: 2,
      stdout: '',
      stderr: 'typeshade results: --host plain.ts has no "use typeshade" directive.\n',
    });
  });
});
