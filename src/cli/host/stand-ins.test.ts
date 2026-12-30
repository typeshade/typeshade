import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { shader } from '../../testing/results-cli.js';
import { standIns, standInStem } from './stand-ins.js';

const of = (declared: string, use: string) => {
  const { module, diagnostics } = compile(
    shader(`${declared}
@fragment export function fs(p: builtin<"position">): vec4 { ${use} }
`),
  );
  expect(diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return standIns(module, 'fs', undefined, 's');
};

describe('the stand-in of a host symbol (change 0232, rules 17 to 19)', () => {
  it('weighs every component of every argument with powers of a uniform that FXC does not know', () => {
    expect(
      of(
        'declare function h(a: vec2, b: bool, c: i32, d: mat2): vec4;',
        'return h(p.xy, p.x > 1., i32(p.y), mat2(p.x, 0., 0., 0.));',
      ).text,
    ).toBe(`uniform vec4 s0;
uniform float s0_k;
vec4 h(vec2 s0_0, bool s0_1, int s0_2, mat2 s0_3) { return s0 + (((((((s0_0.x * s0_k + s0_0.y) * s0_k + float(s0_1)) * s0_k + float(s0_2)) * s0_k + s0_3[0].x) * s0_k + s0_3[0].y) * s0_k + s0_3[1].x) * s0_k + s0_3[1].y); }
`);
  });

  it('converts to the element of an integer result, and a bool to 0 or 1', () => {
    expect(
      of(
        'declare function h(a: f32, b: bool, c: u32): vec2u;',
        'return vec4(vec2(h(p.x, p.x > 1., u32(p.y))), 0., 1.);',
      ).text,
    ).toContain(
      'uniform uint s0_k;\nuvec2 h(float s0_0, bool s0_1, uint s0_2) { return s0 + ((uint(s0_0) * s0_k + uint(s0_1)) * s0_k + s0_2); }',
    );
  });

  it('compares the two for a bool', () => {
    expect(of('declare function h(a: f32): bool;', 'return h(p.x) ? p : vec4(0.);').text).toContain(
      'uniform bool s0;\nbool h(float s0_0) { return s0 == (s0_0 != 0.0); }',
    );
    expect(
      of('declare function h(a: f32): vec2b;', 'return h(p.x).x ? p : vec4(0.);').text,
    ).toContain('return equal(s0, bvec2(s0_0 != 0.0));');
  });

  it('weighs the arguments of a bool in float', () => {
    expect(
      of('declare function h(a: f32, b: i32): bool;', 'return h(p.x, i32(p.y)) ? p : vec4(0.);')
        .text,
    ).toContain(
      'uniform bool s0;\nuniform float s0_k;\nbool h(float s0_0, int s0_1) { return s0 == (s0_0 * s0_k + float(s0_1) != 0.0); }',
    );
  });

  it('gives the uniform alone without an argument, and nothing for void', () => {
    const { text, names } = of(
      `declare function h(): vec4;
declare function log(a: f32): void;
declare const gain: extern<mat2>;
declare function unused(a: f32): f32;`,
      'log(p.x); return h() * gain[0].x;',
    );
    expect(text).toBe(`uniform vec4 s0;
vec4 h() { return s0; }
void log_(float s1_0) {}
uniform mat2 gain;
`);
    expect(names).toEqual([
      { name: 'h', kind: 'function' },
      { name: 'log', kind: 'void function' },
      { name: 'gain', kind: 'value' },
    ]);
  });

  it('takes a name that no text holds', () => {
    expect(standInStem('float standin = 1.;')).toBe('standin');
    expect(standInStem('float standin0; float standinx3;')).toBe('standinxx');
  });
});
