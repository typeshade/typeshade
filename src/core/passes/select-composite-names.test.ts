import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const program = (declaration: string, local: string, use: string): string => `"use typeshade";
class Ray { o: vec3; d: vec3; constructor(o: vec3) { this.o = o; this.d = o; } }
${declaration}
@fragment export function fs(p: builtin<"position">): vec4 {
  const r1 = new Ray(vec3(1., 0., 0.));
  const r2 = new Ray(vec3(0., 1., 0.));
  ${local}
  const r = p.x > 0.5 ? r1 : r2;
  return vec4(${use}, 1.);
}
`;

describe('selectComposite slot names', () => {
  it('keeps _sel0 where nothing collides', () => {
    const source = program('', 'const q = vec3(0.25, 0.5, 0.75);', 'r.o + q');
    const wgsl = bothTake(source).result.wgsl!;
    expect(wgsl).toContain('var _sel0: Ray;');
    expect(wgsl).toContain('var r: Ray = _sel0;');
  });

  it('skips a local of the function named like the slot', () => {
    const source = program('', 'const _sel0 = vec3(0.25, 0.5, 0.75);', 'r.o + _sel0');
    const wgsl = bothTake(source).result.wgsl!;
    expect(wgsl).toContain('let _sel0 = vec3<f32>(0.25, 0.5, 0.75);');
    expect(wgsl).toContain('var _sel1: Ray;');
    expect(wgsl).toContain('var r: Ray = _sel1;');
    expect(wgsl).toContain('(r.o + _sel0)');
  });

  it('skips a module variable named like the slot', () => {
    const source = program('let _sel0: f32 = 2.;', '', 'r.o * _sel0');
    const wgsl = bothTake(source).result.wgsl!;
    expect(wgsl).toContain('var<private> _sel0: f32 = 2.0;');
    expect(wgsl).not.toContain('var _sel0: Ray');
    expect(wgsl).toContain('var _sel1: Ray;');
    expect(wgsl).toContain('(r.o * _sel0)');
  });
});
