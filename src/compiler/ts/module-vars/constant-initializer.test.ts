// Verifies: Rule 6.3, Rule 6.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../../core/backends/glsl.js';
import { emitModule } from '../../../core/backends/wgsl.js';
import { splitF64 } from '../../../core/fp64/df64-lib/split.js';
import { compileModule } from '../../../core/oracle.js';
import { fp64Lower } from '../../../core/passes/fp64-lower.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

describe('a module variable of doubles starts at a value, not at a call', () => {
  it.each([
    ['f64', 'f64(0.1) * 3.', 'k', 0.1 * 3],
    ['f64', 'sqrt(2) / 2', 'k', Math.sqrt(2) / 2],
    ['f64', 'C * 3.', 'k', 0.1 * 3],
    ['f64', '-C', 'k', -0.1],
    ['vec2f64', 'vec2f64(1., 2.) / 3.', 'k.y', 2 / 3],
    ['mat2<f64>', 'mat2<f64>(1., 2., 3., 4.) * 0.1', 'k[1].y', 4 * 0.1],
    ['array<f64, 2>', '[f64(0.1) * 3., C]', 'k[0]', 0.1 * 3],
    ['T', '{ a: f64(0.1) * 3., b: 1. }', 'k.a', 0.1 * 3],
    ['vec2f64', 'vec2f64(f64(HALF), 1.)', 'k.x', 0.5],
    ['array<f64, 2>', '[f64(HALF), 1.]', 'k[0]', 0.5],
    ['f64', 'Math.cbrt(64.)', 'k', 4],
    ['f64', 'Math.log10(C * 10000.)', 'k', 3],
    ['array<f64, 2>', '[Math.cbrt(f64(64.)), 1.]', 'k[0]', 4],
    ['T', '{ a: 2. * Math.cbrt(64.), b: 1. }', 'k.a', 8],
  ] as const)('%s = %s', (type, value, read, want) => {
    const { result } = bothTake(`"use typeshade";
class T { a: f64; b: f32; }
const C: f64 = 0.1;
const HALF: f32 = 0.5;
let k: ${type} = ${value};
export function start(): f64 { return ${read}; }
`);
    expect(result.eval('start', [])).toBe(want);
    for (const flavor of ['float', 'integer'] as const) {
      const lowered = fp64Lower(result.module, { flavor });
      expect(compileModule(lowered, { precision: 'f32' }).fns.start!()).toEqual(splitF64(want));
      const wgsl = emitModule(result.module, { fp64Flavor: flavor });
      const glsl = emitGlslModule(result.module, undefined, { fp64Flavor: flavor });
      expect(wgsl.split('\n').find((l) => l.includes('var<private> k'))).not.toContain('df64_');
      expect(glsl.split('\n').find((l) => / k = /.test(l))).not.toContain('df64_');
    }
  });

  it.each([
    ['f32', 'f32(f64(0.1) * 3.) * 2.', 'var<private> k: f32 = (0.30000000000000004 * 2.0);'],
    ['vec2i', 'vec2i(vec2f64(7.5, 8.5) * 2.)', 'var<private> k: vec2<i32> = vec2<i32>(15, 17);'],
    ['f32', 'f32(Math.cbrt(f64(64.)))', 'var<private> k: f32 = 4.0;'],
  ] as const)('%s = %s converts a double that is a value', (type, value, declared) => {
    const { result } = bothTake(`"use typeshade";
let k: ${type} = ${value};
export function start(): ${type} { return k; }
`);
    expect(result.wgsl).toContain(declared);
  });

  it.each([
    ['f64', 'f64(1e30) * 1e30', 1e30 * 1e30],
    ['f64', 'log(f64(0.))', -Infinity],
    ['vec2f64', 'vec2f64(1., 2.) / vec2f64(0., 1.)', [Infinity, 2]],
    ['f32', 'f32(f64(1e30) * 1e30)', 1e30 * 1e30],
    ['vec2', 'vec2(vec2f64(1e30, 1.) * 1e30)', [1e30 * 1e30, 1e30]],
  ] as const)('%s = %s has no pair of finite words, so each entry sets it', (type, value, want) => {
    const { result } = bothTake(`"use typeshade";
let k: ${type} = ${value};
declare const out: storage<array<f32>, "read_write">;
export function start(): ${type} { return k; }
@compute([1])
export function main(): void { const x = k; out[0] = ${type === 'f64' ? 'f32(x)' : type === 'f32' ? 'x' : 'f32(x.y)'}; }
`);
    expect(result.eval('start', [])).toEqual(want as number | number[]);
    for (const fp64Flavor of ['float', 'integer'] as const) {
      const wgsl = emitModule(result.module, { fp64Flavor });
      expect(wgsl).toMatch(/^var<private> k: [^=]*;$/m);
      expect(wgsl.slice(wgsl.indexOf('fn main'))).toMatch(/^ {2}k = [^\n]*df64_/m);
    }
  });

  it('refuses a call of a declared function with the sentence of every module variable', () => {
    bothRefuse(
      `"use typeshade";
function twice(x: f64): f64 { return x * 2.; }
let k: f64 = twice(f64(2.));
export function start(): f64 { return k; }
`,
      'TS8033',
      '"k" needs a constant initializer (a literal, a module const, arithmetic or a math builtin ' +
        'over those); "twice(f64(2.))" is not one. Assign it inside the entry.',
    );
  });
});
