// Verifies: Rule 7.8, Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const held = `"use typeshade";
type N = f32 | vec3;
function make(x: f32, t: bool): N {
  if (t) {
    return x;
  }
  return vec3(x);
}
function keep(n: N): N {
  return n;
}
export function f(x: f32): f32 {
  const a = keep(make(x, true));
  const b: N = a;
  const c: N = 1.5;
  return x;
}`;

describe('a union of GPU types is a struct with a tag (change 0160)', () => {
  it('both halves take a union that is held, passed and returned', () => {
    const { result } = bothTake(held);
    expect(result.wgsl).toContain('struct _union_f32_vec3_f32_ {');
    expect(result.wgsl).toContain('tag: u32,');
  });

  it('sets the tag from the member written', () => {
    const { result } = bothTake(held);
    expect(result.wgsl).toContain('return _union_f32_vec3_f32_(0u, x, vec3<f32>(0.0, 0.0, 0.0));');
    expect(result.wgsl).toContain('return _union_f32_vec3_f32_(1u, 0.0, vec3<f32>(x));');
    expect(result.glsl?.fragment).toContain('uint tag;');
  });

  it('both halves refuse a union in an entry point parameter as not supported yet', () => {
    bothRefuse(
      `"use typeshade";
@fragment
export function g(a: location<0, f32 | vec3>): vec4 {
  return vec4(1);
}`,
      'TS8002',
      '"f32 | vec3" holds a tag beside its value, and a union in an entry point\'s parameter is not supported yet: the host layout of a tag is not written. Carry a u32 tag beside the value.',
    );
  });
});
