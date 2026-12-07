import { describe, expect, it } from 'vitest';
import { webgl2Device } from '../webgl2.js';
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

  it('is made again when the size changes, and not when it stays', async () => {
    const { calls } = await drawWith([16, 16, 12, 12]);
    expect(stores(calls)).toEqual([
      'texStorage2D(TEXTURE_2D,1,R32F,4,1)',
      'texStorage2D(TEXTURE_2D,1,R32F,3,1)',
    ]);
    expect(calls.filter((c) => c.startsWith('deleteTexture('))).toHaveLength(1);
  });
});
