import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { fp64Lower } from '../../core/passes/fp64-lower.js';
import { bothTake } from '../../testing/both-halves.js';

const SOURCE = `"use typeshade";
export function scaled(x: f32, by: f32): f32 {
  return f32(f64(x) * f64(by));
}
export function folded(): f32 {
  const y = f64(1e37) * 4.;
  return f32(y / f64(1e37));
}
export function halfway(x: f32): f32 {
  return f32(mix(f64(x), -f64(x), 0.5));
}
export function far(x: f32): f32 {
  return f32(length(vec2f64(f64(x) * 3., f64(x) * 4.)));
}
export function unit(x: f32): f32 {
  return f32(normalize(vec2f64(f64(x) * 3., f64(x) * 4.)).x);
}
`;

describe('an f64 operation on a large operand (#2678)', () => {
  const { result, hover } = bothTake(SOURCE);
  const tiers = [
    ['the oracle', compileModule(result.module)],
    ['the float flavour', compileModule(fp64Lower(result.module), { precision: 'f32' })],
    [
      'the integer flavour',
      compileModule(fp64Lower(result.module, { flavor: 'integer' }), { precision: 'f32' }),
    ],
  ] as const;

  it.each(tiers)('%s gives the value that fits an f32', (_name, { fns }) => {
    for (const x of [1e34, 1e35, 1e37])
      expect(Math.fround(fns.scaled!(Math.fround(x), 4) as number)).toBe(4 * Math.fround(x));
    expect(Math.fround(fns.folded!() as number)).toBe(4);
    expect(fns.halfway!(3e38)).toBe(0);
    for (const x of [1e-30, 1, 1e37]) {
      const f = Math.fround(x);
      expect(Math.fround(fns.far!(f) as number)).toBe(Math.fround(5 * f));
      expect(Math.fround(fns.unit!(f) as number)).toBe(Math.fround(0.6));
    }
  });

  it('the editor reads the operations as f64', () => {
    expect(hover('y / f64')).toContain('f64');
  });
});
