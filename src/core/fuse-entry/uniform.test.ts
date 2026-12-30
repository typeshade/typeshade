// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { KernelFace } from '../host-kernel.js';
import { uniformFor } from './uniform.js';

const face = {
  params: [
    { name: '_n', k: 'value', field: '_n_' },
    { name: 'gain', k: 'value' },
  ],
  gpu: { loops: [{}] },
} as unknown as KernelFace;

describe("the uniform of a fused group fills a scalar by its field's name (#3525)", () => {
  it('keeps the count of each member beside a parameter named _n', () => {
    const member = { k: face, hosts: [100, 2], range: { start: 0, n: 3 } };
    expect(uniformFor([member, member])).toEqual({
      c0__start: 0,
      c0__n: 3,
      c0__n_: 100,
      c0_gain: 2,
      c1__start: 0,
      c1__n: 3,
      c1__n_: 100,
      c1_gain: 2,
    });
  });
});
