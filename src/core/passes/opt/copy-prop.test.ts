import { describe, it, expect } from 'bun:test';
import { copyProp } from './index.js';
import { module, fn, f32T } from '../../ir/index.js';
import { emitModule } from '../../backends/wgsl.js';
import { bothTake } from '../../../testing/both-halves.js';
import { CpuTexture } from '../../cpu-texture.js';
import { compileModule } from '../../oracle.js';

// P2 — copy propagation: substitute a bare copy binding (let y = x, no
// computation) into its uses when neither side is reassigned. Pure reference
// renaming → bit-identical. Correctness pinned by oracle value-equality.
describe('optimize — copy propagation', () => {
  it('propagates a copy binding (let y = x) into its uses', () => {
    const m = module({
      funcs: [
        fn('k', { x: f32T }, f32T, ({ x }, b) => {
          const y = b.let('y', x);
          b.ret(y.add(1));
        }),
      ],
    });
    const wgsl = emitModule(copyProp(m));
    expect(wgsl).toMatch(/x\s*\+\s*1\.0/); // y replaced by x
  });

  it('preserves oracle value-equality', () => {
    const m = module({
      funcs: [
        fn('k', { x: f32T }, f32T, ({ x }, b) => {
          const y = b.let('y', x);
          b.ret(y.add(1));
        }),
      ],
    });
    expect(compileModule(copyProp(m)).fns.k(4)).toBe(compileModule(m).fns.k(4)); // 5
  });

  it('keeps a second name of a texture whose first name takes another texture later', () => {
    const RW = 'texture_storage_2d<"r32float", "read_write">';
    const { module: m } = bothTake(
      `"use typeshade";
export function main(out: array<f32>, a: ${RW}, b: ${RW}): void {
  let q = a; if (out[0] > 9.) { q = b; }
  const r = q; q = b;
  out[0] = textureLoad(r, vec2u(0, 0)).x * 10. + textureLoad(q, vec2u(0, 0)).x;
}`,
      { allowedWarnings: ['TS8070'] },
    ).result;
    const main = copyProp(m).funcs.find((f) => f.name === 'main')!;
    const textures = [3, 7].map((v) => {
      const t = new CpuTexture(1, 1, 'r32float');
      t.store([0, 0], [v, 0, 0, 1]);
      return t;
    });
    const out = [0];
    compileModule({ ...m, funcs: [main] }).fns['main']!(...([out, ...textures] as never[]));
    expect(out).toEqual([37]);
  });
});
