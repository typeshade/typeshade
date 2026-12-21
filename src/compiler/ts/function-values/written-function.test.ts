// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
let log: i32 = 0;
function half(a: f32): f32 { return a / 2.; }
function c(): boolean { log = log * 10 + 3; return true; }
class Box { k: f32; constructor(k: f32) { this.k = k; } m(a: f32): f32 { return a * this.k; } bump(a: f32): f32 { this.k = this.k + 1.; return a + this.k; } }
function mk(): Box { log = log * 10 + 8; return new Box(3.); }
`;

const program = (body: string): string =>
  `${head}function go(p: boolean): vec4 {
  const xs: array<f32, 3> = [1., 2., 3.];
${body}
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return go(uv.x > 0.5); }
`;

const UV = [[0.75, 0.25]] as const;

function runs(body: string, expected: number[]): void {
  const { result } = bothTake(program(body));
  expect(result.eval('fs', UV)).toEqual(expected);
  expect(compileModuleJs(result.module).fns['fs']!(...UV)).toEqual(expected);
}

describe('a method read as a value evaluates its receiver once, where it is read (Rule 7.9)', () => {
  it('xs.map(mk().m) calls mk once', () => {
    runs(
      `  const ys = xs.map(mk().m);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [8, 3, 6, 9],
    );
  });

  it('const h = mk().m calls mk once, however often h is called', () => {
    runs(
      `  const h = mk().m;
  const a = h(1.) + h(2.);
  return vec4(f32(log), a, 0., 0.);`,
      [8, 9, 0, 0],
    );
  });

  it('xs.map(c() ? mk().m : half) calls c, then mk, once each', () => {
    runs(
      `  const ys = xs.map(c() ? mk().m : half);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [38, 3, 6, 9],
    );
  });

  it('xs.map(c() ? mk().m : (a: f32): f32 => a) calls c, then mk, once each', () => {
    runs(
      `  const ys = xs.map(c() ? mk().m : (a: f32): f32 => a);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`,
      [38, 3, 6, 9],
    );
  });

  it('a method that writes its object, read from a call, is refused as an object held by reference', () => {
    bothRefuse(
      program(`  const ys = xs.map(mk().bump);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`),
      'TS8099',
      '"mk().bump" is a function value, and it reads "mk()", an object that a function value ' +
        'would hold by reference: that is not supported yet (change 0162, deviation D5: the cell ' +
        'of a by-reference capture). Pass "mk()" as an argument, or call "mk().bump" where its ' +
        'value is needed.',
    );
  });

  it('the WGSL reads the receiver from the value, and calls mk once before the loop', () => {
    const { result } = bothTake(
      program(`  const ys = xs.map(mk().m);
  return vec4(f32(log), ys[0], ys[1], ys[2]);`),
    );
    expect(result.wgsl).toContain(
      '  mk_into(&_seq0);\n  var ys: array<f32, 3> = array_map_go_f(&xs, _fn_f32_f32_(0u, _seq0));',
    );
    expect(result.wgsl).toContain('  out[0] = ((*xs)[0] * callback.c0.k);');
  });
});
