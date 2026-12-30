import { describe, expect, it } from 'bun:test';
import { shader } from '../../testing/results-cli.js';
import { hosted, results } from '../../testing/host-cli.js';

const DECLARED = `@pure declare function hostScale(value: f32, by: f32): f32;
declare const hostGain: extern<f32>;
export function lit(x: f32): f32 {
  return hostScale(x, 2.) * hostGain;
}
`;

describe('what --host defines (change 0231, rules 2 to 5)', () => {
  it('takes an exported function with other parameter names and an exported constant', () => {
    const { status, stdout, stderr } = hosted(
      `export const hostScale = (a: f32, b: f32): f32 => a * b;
const half: f32 = 0.5;
export const hostGain: f32 = half * 2.;
`,
      DECLARED,
    );
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toContain(
      'host functions from host.shade.ts: hostScale\nhost values from host.shade.ts: hostGain\n',
    );
    expect(stdout).toContain('1 function, 64 runs each\n   1  run\n');
  });

  it('takes a definition under the name that an export list gives it', () => {
    const { status, stdout } = hosted(
      `function impl(a: f32, b: f32): f32 { return a * b; }
export { impl as hostScale };
export const hostGain: f32 = 1.;
`,
      DECLARED,
    );
    expect(status).toBe(0);
    expect(stdout).toContain('host functions from host.shade.ts: hostScale\n');
  });

  it.each([
    [
      'another result type',
      'export function hostScale(a: f32, b: f32): vec2 { return vec2(a, b); }',
      '2 does not fit "hostScale" of a.shade.ts:2. Declared: hostScale(value: f32, by: f32): f32. Given: hostScale(a: f32, b: f32): vec2.',
    ],
    [
      'another parameter count',
      'export function hostScale(a: f32): f32 { return a; }',
      '2 does not fit "hostScale" of a.shade.ts:2. Declared: hostScale(value: f32, by: f32): f32. Given: hostScale(a: f32): f32.',
    ],
    [
      'a generic function',
      'export function hostScale<T>(a: T, b: T): T { return a; }',
      '2 does not fit "hostScale" of a.shade.ts:2. Declared: hostScale(value: f32, by: f32): f32. Given: hostScale<T>(a: T, b: T): T.',
    ],
    [
      'a constant for a function',
      'export const hostScale: f32 = 1.;',
      '2 does not fit "hostScale" of a.shade.ts:2. Declared: hostScale(value: f32, by: f32): f32. Given: hostScale: f32.',
    ],
    [
      'a constant of another type',
      'export const hostGain: i32 = 1;',
      '2 does not fit "hostGain" of a.shade.ts:3. Declared: hostGain: extern<f32>. Given: hostGain: i32.',
    ],
  ])('stops with status 2 and no output for %s', (_, host, said) => {
    expect(hosted(host, DECLARED)).toEqual({
      status: 2,
      stdout: '',
      stderr: `typeshade results: --host host.shade.ts:${said}\n`,
    });
  });

  it('checks the declarations of an imported file, also one that no shader uses', () => {
    const files = {
      'lib.shade.ts': shader(`declare function hostA(x: f32): f32;
declare function hostB(x: f32): f32;
export function viaLib(x: f32): f32 { return hostA(x); }
`),
      'a.shade.ts': shader(`import { viaLib } from './lib.shade';
export function a(x: f32): f32 { return viaLib(x); }
`),
      'host.shade.ts': shader(`export function hostA(x: f32): f32 { return x; }
export function hostB(x: i32): i32 { return x; }
`),
    };
    expect(results(files, '--host', 'host.shade.ts', 'a.shade.ts')).toEqual({
      status: 2,
      stdout: '',
      stderr:
        'typeshade results: --host host.shade.ts:3 does not fit "hostB" of lib.shade.ts:3. ' +
        'Declared: hostB(x: f32): f32. Given: hostB(x: i32): i32.\n',
    });
  });

  it('refuses two shaders that declare one name with two signatures', () => {
    const files = {
      'a.shade.ts': shader(`declare function hostA(x: f32): f32;
export function a(x: f32): f32 { return hostA(x); }
`),
      'b.shade.ts': shader(`declare function hostA(x: vec2): vec2;
export function b(x: vec2): vec2 { return hostA(x); }
`),
      'host.shade.ts': shader('export function hostA(x: f32): f32 { return x; }\n'),
    };
    const run = results(files, '--host', 'host.shade.ts', 'a.shade.ts', 'b.shade.ts');
    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toBe(
      'typeshade results: --host host.shade.ts:2 does not fit "hostA" of b.shade.ts:2. ' +
        'Declared: hostA(x: vec2): vec2. Given: hostA(x: f32): f32.\n',
    );
  });

  it.each([
    ['a struct', 'interface vec2 { x: f32 }\nexport function f(x: vec2): f32 { return x.x; }', 3],
    [
      'an array alias that the body writes',
      'type vec2 = array<f32, 2>;\nexport function f(x: vec2): f32 { x[0] = 1.; return x[0]; }',
      3,
    ],
  ])('names the cause when the host file declares a built-in name as %s', (_, host, line) => {
    const run = hosted(
      `${host}\n`,
      `declare function f(x: vec2): f32;
export function g(x: vec2): f32 { return f(x); }
`,
    );
    expect(run.stderr).toBe(
      `typeshade results: --host host.shade.ts:${String(line)} does not fit "f" of a.shade.ts:2. ` +
        'Declared: f(x: vec2): f32. Given: f(x: vec2): f32. ' +
        'The host file declares "vec2" itself, so it is not the built-in type there.\n',
    );
  });

  it('names the parameter that the definition writes, since a host function gets a copy', () => {
    const { status, stdout, stderr } = hosted(
      'export function f(on: bool, v: vec3b): vec3b { v.x = on; return v; }',
      `declare function f(on: bool, v: vec3b): vec3b;
export function g(x: f32): f32 { return f(x > 0., vec3b(true)).x ? 1. : 2.; }
`,
    );
    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toBe(
      'typeshade results: --host host.shade.ts:2 does not fit "f" of a.shade.ts:2. ' +
        'Declared: f(on: bool, v: vec3b): vec3b. Given: f(on: bool, v: vec3b): vec3b. ' +
        'It writes a part of its parameter "v": copy the parameter to a let and write that.\n',
    );
  });
});
