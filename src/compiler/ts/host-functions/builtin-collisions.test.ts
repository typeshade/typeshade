// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { reflect } from '../../../core/reflect.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';

const HOSTS = `${D}declare function sin(x: f32): f32;
declare function saturate(x: f32): f32;
declare function step(): i32;
`;

const out = 'location<0, vec4>';

const calls = (text: string, call: string): number => text.split(call).length - 1;

describe('a host function with the name of a builtin (Rule 9.5)', () => {
  it('is the one a helper and a loop call, each time it is written', () => {
    const { result } = bothTake(`${HOSTS}function h(x: f32): f32 { return sin(x) + saturate(0.5); }
@fragment
export function fs(x: location<0, f32>): ${out} {
  let n = 0.;
  for (let i = 0; i < 3; i++) { n += h(x) + f32(step()); }
  return vec4(n + sin(0.) + saturate(5.));
}
`);
    for (const text of [result.wgsl!, result.glsl!.fragment]) {
      expect(calls(text, 'sin_(0.0)')).toBe(1);
      expect(calls(text, 'step_()')).toBeGreaterThanOrEqual(1);
    }
    expect(calls(result.wgsl!, 'saturate_(5.0)')).toBe(1);
    expect(reflect(result.module).requires.map((r) => r.wgsl)).toEqual([
      'sin_',
      'saturate_',
      'step_',
    ]);
  });

  it('does not reach a kernel as the builtin', () => {
    const { result, compiler } = bothHalves(`${HOSTS}export function k(xs: array<f32>) {
  for (let i = 0; i < xs.length; i++) { xs[i] = sin(xs[i]) + saturate(2.); }
}
`);
    expect(compiler).toEqual([]);
    expect(result.diagnostics.map((d) => [d.code, d.message.split(', which')[0]])).toEqual([
      ['TS8070', 'This loop runs on the CPU because line 6 calls sin()'],
    ]);
    expect(result.module.externs?.map((x) => x.name)).toEqual(['sin', 'saturate', 'step']);
  });

  it('is not folded in a constant position', () => {
    bothRefuse(`${HOSTS}const a = sin(1.);\n`, 'TS8003', [
      'Module const "a" must be constant, and "sin(1.)" calls a function the host supplies. No ' +
        'host function runs at compile time, so read it inside a function.',
    ]);
  });

  it('leaves the builtin to another file that calls it', () => {
    const lib = `${D}export function other(x: f32): f32 { return sin(x) + step(0.5, x); }\n`;
    const { result } = bothTake(
      `${HOSTS}import { other } from './lib.shade.ts';
@fragment
export function fs(x: location<0, f32>): ${out} { return vec4(other(x) + sin(x) + f32(step())); }
`,
      { compile: { readDocument: (f) => (f.endsWith('lib.shade.ts') ? lib : undefined) } },
    );
    expect(result.wgsl).toContain('sin(x) + step(0.5, x)');
    expect(calls(result.wgsl!, 'sin_(x)')).toBe(1);
    expect(reflect(result.module).requires.map((r) => r.wgsl)).toEqual(['sin_', 'step_']);
  });

  it('keeps the name of a builtin that neither target predeclares', () => {
    const { result } = bothTake(`${D}declare function push(x: f32): f32;
declare function random(x: f32): f32;
@fragment
export function fs(x: location<0, f32>): ${out} { return vec4(push(x) + random(2.)); }
`);
    expect(reflect(result.module).requires.map((r) => r.wgsl)).toEqual(['push', 'random']);
  });

  for (const name of ['f32', 'vec2', 'array']) {
    it(`refuses "${name}", whose call builds a value`, () => {
      bothRefuse(
        `${D}declare function ${name}(x: f32): f32;\n`,
        'TS8099',
        `"${name}" is a value constructor, so a call of it builds a value and never reaches a ` +
          `host function of that name (Rule 9.5): give the function another name in the host's ` +
          `text and here.`,
      );
    });
  }
});
