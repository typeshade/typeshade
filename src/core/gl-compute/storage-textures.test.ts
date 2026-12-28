import { describe, expect, it } from 'bun:test';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import type { GlComputeProgram } from '../passes/gl-compute.js';
import { imageIn, imageOut } from './storage-textures.js';

const PROGRAM = {
  entry: 'main',
  layout: { width: 4, layerRows: 4 },
} as unknown as GlComputeProgram;
const MEMORY = { tex: { __name: 'memory' }, h: 4, layers: 1 } as never;

const image = (extra: object) =>
  ({
    name: 'img',
    format: 'rgba8unorm',
    texel: 'float',
    dim: '2d',
    texture: { __name: 'target' },
    width: 2,
    height: 2,
    layers: 1,
    root: 0,
    ...extra,
  }) as never;

const ATTACH = 'framebufferTexture2D(FRAMEBUFFER,COLOR_ATTACHMENT0,TEXTURE_2D,target,';

describe('the storage texture of a pass program, by level (change 0177, M3)', () => {
  it('writes the level the texture names, at the size of that level', () => {
    const { gl, calls } = fakeGl();
    imageOut(gl as never, {} as never, PROGRAM, image({ level: 2, levels: 4 }), MEMORY);
    expect(calls).toContain(`${ATTACH}2)`);
    expect(calls).toContain('viewport(0,0,2,2)');
    expect(calls.filter((c) => c.startsWith('texParameteri('))).toEqual([]);
  });

  it('writes level 0 of a texture of one level, as before', () => {
    const { gl, calls } = fakeGl();
    imageOut(gl as never, {} as never, PROGRAM, image({}), MEMORY);
    expect(calls).toContain(`${ATTACH}0)`);
  });

  it('reads the level by setting the base level to it, then sets the whole range again', () => {
    const { gl, calls } = fakeGl();
    imageIn(gl as never, {} as never, PROGRAM, image({ level: 2, levels: 4 }), MEMORY);
    expect(calls.filter((c) => c.startsWith('texParameteri('))).toEqual([
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,2)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,2)',
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,0)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,3)',
    ]);
    const draw = calls.findIndex((c) => c.startsWith('drawArrays('));
    expect(calls.findIndex((c) => c.includes('TEXTURE_BASE_LEVEL,2'))).toBeLessThan(draw);
    expect(calls.findIndex((c) => c.includes('TEXTURE_BASE_LEVEL,0'))).toBeGreaterThan(draw);
  });

  it('leaves the state of a texture of one level alone', () => {
    const { gl, calls } = fakeGl();
    imageIn(gl as never, {} as never, PROGRAM, image({}), MEMORY);
    expect(calls.filter((c) => c.startsWith('texParameteri('))).toEqual([]);
  });

  it('sets the whole range again before it unbinds the texture, also when the draw fails', () => {
    const fake = fakeGl({ returns: { getError: () => 1282 } });
    expect(() =>
      imageIn(fake.gl as never, {} as never, PROGRAM, image({ level: 2, levels: 4 }), MEMORY),
    ).toThrow();
    const sets = fake.calls.filter((c) => c.startsWith('texParameteri('));
    expect(sets.slice(-2)).toEqual([
      'texParameteri(TEXTURE_2D,TEXTURE_BASE_LEVEL,0)',
      'texParameteri(TEXTURE_2D,TEXTURE_MAX_LEVEL,3)',
    ]);
    const restore = fake.calls.indexOf(sets.at(-1)!);
    expect(
      fake.calls.findIndex((c, i) => i > restore && c === 'bindTexture(TEXTURE_2D,null)'),
    ).toBeGreaterThan(restore);
  });
});

describe('the volume of a pass program (change 0226)', () => {
  const volume = image({ dim: '3d', width: 2, height: 3, layers: 4 });

  it('writes each slice through framebufferTextureLayer at the width and height', () => {
    const { gl, calls } = fakeGl();
    imageOut(gl as never, {} as never, PROGRAM, volume, MEMORY);
    expect(calls.filter((c) => c.startsWith('framebufferTextureLayer('))).toEqual(
      [0, 1, 2, 3].map(
        (z) => `framebufferTextureLayer(FRAMEBUFFER,COLOR_ATTACHMENT0,target,0,${String(z)})`,
      ),
    );
    expect(calls).toContain('viewport(0,0,2,3)');
  });

  it('reads it as a 3D texture', () => {
    const { gl, calls } = fakeGl();
    imageIn(gl as never, {} as never, PROGRAM, volume, MEMORY);
    expect(calls).toContain('bindTexture(TEXTURE_3D,target)');
    expect(calls.filter((c) => c.startsWith('shaderSource(')).join('')).toContain(
      'uniform sampler3D u_src;',
    );
  });
});
