import { describe, expect, it } from 'bun:test';
import { webgl2Device } from '../webgl2.js';
import { boundDataTexture } from './data-texture.js';
import type { GlBuffer } from './handles.js';
import { colourPass, fakeGl, pipelineOf } from '../webgl2-fake-gl.js';

async function drawWith(sizes: readonly (number | undefined)[]) {
  const fake = fakeGl();
  const device = webgl2Device(fake.gl);
  const pipeline = await pipelineOf(device, {
    layouts: [[{ binding: 0, visibility: 2, name: 'data', buffer: { type: 'read-only-storage' } }]],
  });
  const buffer = device.createBuffer({ size: 32, usage: ['storage', 'copy-dst'], elem: 'f32' });
  device.writeBuffer(buffer, 0, new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]));
  const layout = device.createBindGroupLayout([]);
  colourPass(device, {}, (p) => {
    p.setPipeline(pipeline);
    for (const size of sizes) {
      const resource = size === undefined ? { buffer } : { buffer, size };
      p.setBindGroup(0, device.createBindGroup(layout, [{ binding: 0, resource }]));
      p.draw(3);
    }
  });
  return fake;
}

const stores = (calls: readonly string[]) =>
  calls.filter((c) => c.startsWith('texStorage2D(TEXTURE_2D,1,R32F'));
const uploads = (calls: readonly string[]) => calls.filter((c) => c.startsWith('texSubImage2D('));

describe('the data texture of a storage binding with a size', () => {
  it('holds the first size bytes of the buffer', async () => {
    const { calls } = await drawWith([16]);
    expect(stores(calls)).toEqual(['texStorage2D(TEXTURE_2D,1,R32F,4,1)']);
    expect(uploads(calls)).toEqual(['texSubImage2D(TEXTURE_2D,0,0,0,4,1,RED,FLOAT,[1,2,3,4])']);
  });

  it('holds the whole buffer when the size is absent or longer than the buffer', async () => {
    for (const size of [undefined, 32, 64]) {
      const { calls } = await drawWith([size]);
      expect(stores(calls)).toEqual(['texStorage2D(TEXTURE_2D,1,R32F,8,1)']);
    }
  });

  it('is made again when the size changes, and not when it stays, and deletes no texture', async () => {
    const { calls } = await drawWith([16, 16, 12, 12]);
    expect(stores(calls)).toEqual([
      'texStorage2D(TEXTURE_2D,1,R32F,4,1)',
      'texStorage2D(TEXTURE_2D,1,R32F,3,1)',
    ]);
    expect(calls.filter((c) => c.startsWith('deleteTexture('))).toHaveLength(0);
  });
});

describe('the data textures of one buffer bound with two sizes', () => {
  const nameOf = (t: WebGLTexture): string => (t as unknown as { __name: string }).__name;

  function bind(sizes: readonly number[]) {
    const fake = fakeGl();
    const device = webgl2Device(fake.gl);
    const buffer = device.createBuffer({
      size: 32,
      usage: ['storage', 'copy-dst'],
      elem: 'f32',
    }) as GlBuffer;
    device.writeBuffer(buffer, 0, new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]));
    const textures = sizes.map((size) => boundDataTexture(fake.gl, buffer, size));
    const deleted = fake.calls
      .filter((c) => c.startsWith('deleteTexture('))
      .map((c) => c.slice(14, -1));
    return { fake, device, buffer, textures, deleted };
  }

  it('keeps the texture of the first size while the second size is bound', () => {
    const { textures, deleted } = bind([16, 12]);
    expect(deleted).not.toContain(nameOf(textures[0]!));
    expect(deleted).toEqual([]);
  });

  it('gives the first texture again for the first size, and makes no third', () => {
    const { textures, fake } = bind([16, 12, 16, 12]);
    expect(textures[2]).toBe(textures[0]);
    expect(textures[3]).toBe(textures[1]);
    expect(fake.calls.filter((c) => c.startsWith('texStorage2D('))).toHaveLength(2);
  });

  it('drops every texture of the buffer when its bytes change, and deletes them with the buffer', () => {
    const { fake, device, buffer, textures } = bind([16, 12]);
    device.writeBuffer(buffer, 0, new Float32Array([9]));
    const again = boundDataTexture(fake.gl, buffer, 16);
    expect(again).not.toBe(textures[0]);
    expect(fake.calls.filter((c) => c.startsWith('deleteTexture(')).sort()).toEqual(
      textures.map((t) => `deleteTexture(${nameOf(t)})`).sort(),
    );
    device.destroyBuffer(buffer);
    expect(fake.calls.filter((c) => c.startsWith('deleteTexture(')).length).toBe(3);
  });
});
