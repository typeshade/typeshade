// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const SOURCE = `"use typeshade";
function h(sqrt: f32, atan: f32): f32 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += Math.sqrt(sqrt) + Math.atan2(atan, 1.); }
  return s;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(h(uv.x, uv.y), 0., 0., 1.); }
`;

describe('a helper parameter named like a builtin that its function calls', () => {
  it('keeps the parameter apart from the call, with no lifted constant, in WGSL and GLSL', () => {
    const { result } = bothTake(SOURCE);
    const glsl = result.glsl!.fragment!;
    expect(result.wgsl).toMatch(/fn h\(sqrt_: f32, atan_: f32\)/);
    expect(result.wgsl).toContain('sqrt(sqrt_)');
    expect(result.wgsl).toContain('atan2(atan_, 1.0)');
    expect(glsl).toMatch(/float h\(float sqrt_, float atan_\)/);
    expect(glsl).toContain('sqrt(sqrt_)');
    expect(glsl).toContain('atan(atan_, 1.0)');
    const out = (result.eval as (n: string, a: unknown[]) => number[])('fs', [[4, 1]]);
    expect(out[0]).toBeCloseTo(3 * (2 + Math.atan2(1, 1)), 6);
  });
});
