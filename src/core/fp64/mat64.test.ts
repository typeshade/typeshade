import { describe, it, expect } from 'bun:test';
import {
  fn,
  module,
  mat2f64T,
  mat3f64T,
  vec2f64T,
  mat2f64,
  vec2f64,
  transformMat64,
  mulMat64,
  transpose64,
  typeKey,
  structT,
} from '../ir/index.js';
import { wgslLayout } from '../reflect.js';
import { emulatedRun } from '../testing/f64-forms/parity.js';
import { pairMatStruct } from './df64-lib/matrix.js';
import { DF64_VEC_STRUCTS } from './df64-lib/vector-types.js';

// ── Authoring surface ──

describe('mat64 authoring surface', () => {
  it('constructors carry the matNxN<f64> key', () => {
    const m = mat2f64(vec2f64(1e8 + 0.5, 2), vec2f64(3, 4));
    expect(typeKey(m.type)).toBe('mat2x2<f64>');
  });

  it('mat·vec → vec64, matmul → mat64, transpose → mat64', () => {
    const m = mat2f64(vec2f64(1, 2), vec2f64(3, 4));
    const v = vec2f64(5, 6);
    expect(typeKey(transformMat64(m, v).type)).toBe('vec2<f64>');
    expect(typeKey(mulMat64(m, m).type)).toBe('mat2x2<f64>');
    expect(typeKey(transpose64(m).type)).toBe('mat2x2<f64>');
  });
});

describe('the layout of a matN<f64>', () => {
  it('matches the layout of the DF64MatN struct it lowers to', () => {
    const structs = new Map([
      ['DF64Vec2', DF64_VEC_STRUCTS.get(2)!],
      ['DF64Mat2', pairMatStruct({ cols: 2, rows: 2 })],
      ['DF64Vec3', DF64_VEC_STRUCTS.get(3)!],
      ['DF64Mat3', pairMatStruct({ cols: 3, rows: 3 })],
    ]);
    for (const [matT, name] of [
      [mat2f64T, 'DF64Mat2'],
      [mat3f64T, 'DF64Mat3'],
    ] as const) {
      const authored = wgslLayout({ name: 'U', fields: [{ name: 'm', type: matT }] }, 'std430');
      const lowered = wgslLayout(
        { name: 'U', fields: [{ name: 'm', type: structT(name) }] },
        'std430',
        structs,
      );
      expect(authored.size).toBe(lowered.size);
      expect(authored.align).toBe(lowered.align);
    }
  });
});

const source = module({
  funcs: [
    fn('m2_vec', { m: mat2f64T, v: vec2f64T }, (p) => transformMat64(p.m, p.v)),
    fn('m2_t', { m: mat2f64T }, (p) => transpose64(p.m)),
  ],
});

describe.each(['float', 'integer'] as const)('mat64 known answers, %s flavour', (flavor) => {
  const run = emulatedRun(source, flavor);

  it('mat·vec accumulates in extended precision where f32 cancels', () => {
    const columns = [1e8, 2, 1, 3];
    const [first, second] = run('m2_vec', columns, [1, -(1e8 - 0.5)]);
    expect(first).toBe(0.5);
    expect(second).toBeCloseTo(3.5 - 3e8, 3);
    expect(Math.fround(Math.fround(1e8) + Math.fround(-(1e8 - 0.5)))).toBe(0);
  });

  it('transpose moves each element with its low word', () => {
    expect(run('m2_t', [1e8 + 0.5, 3, 2, 4])).toEqual([1e8 + 0.5, 2, 3, 4]);
  });
});
