import { describe, expect, it } from 'bun:test';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { checkTextureSize, dataTextureSize } from './gl-texture-size.js';

const contextOf = (most: number) => fakeGl({ parameters: { MAX_TEXTURE_SIZE: most } });

describe('the size of a data texture on WebGL2 (#2718)', () => {
  it('is 2048 wide while the height fits, and asks the context only past 2048 rows', () => {
    const { gl, calls } = contextOf(4096);
    expect(dataTextureSize(gl, 0, 'x')).toEqual({ w: 1, h: 1 });
    expect(dataTextureSize(gl, 7, 'x')).toEqual({ w: 7, h: 1 });
    expect(dataTextureSize(gl, 2049, 'x')).toEqual({ w: 2048, h: 2 });
    expect(dataTextureSize(gl, 2048 * 2048, 'x')).toEqual({ w: 2048, h: 2048 });
    expect(calls).toEqual([]);
    expect(dataTextureSize(gl, 2048 * 4096, 'x')).toEqual({ w: 2048, h: 4096 });
  });

  it('takes the widest texture where 2048 columns do not fit, up to the square of the limit', () => {
    const { gl } = contextOf(4096);
    expect(dataTextureSize(gl, 2048 * 4096 + 1, 'x')).toEqual({ w: 4096, h: 2049 });
    expect(dataTextureSize(gl, 4096 * 4096, 'x')).toEqual({ w: 4096, h: 4096 });
    expect(() => dataTextureSize(gl, 4096 * 4096 + 1, 'The array "xs"')).toThrow(
      'The array "xs" holds 16777217 elements of 4 bytes, and a data texture of this WebGL2 context holds at most 16777216 (MAX_TEXTURE_SIZE is 4096). More is not supported yet on the WebGL2 tier (Rule 11.8).',
    );
  });
});

describe('the size of a texture on WebGL2 (#2718)', () => {
  it('takes a side of the limit and refuses the next one, by the size and the limit', () => {
    const { gl } = contextOf(4096);
    checkTextureSize(gl, 4096, 4096, 'x');
    for (const [w, h] of [
      [4097, 1],
      [1, 4097],
    ] as const)
      expect(() => checkTextureSize(gl, w, h, 'A r8unorm texture')).toThrow(
        `A r8unorm texture is ${String(w)}x${String(h)}, and a texture of this WebGL2 context is at most 4096x4096 (MAX_TEXTURE_SIZE).`,
      );
  });
});
