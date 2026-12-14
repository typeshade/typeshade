import type { ConformanceCase } from '../types.js';

export const textureLayerWrite: ConformanceCase = {
  name: 'layer 2 of a 2x2 texture of three layers written, and every layer read back',
  covers: ['createTexture', 'writeTexture', 'readTexture', 'destroyTexture'],
  refusedOnWebgl2: 'not supported yet on the WebGL2 tier',
  async run(device) {
    const tex = device.createTexture({
      size: [2, 2, 3],
      format: 'rgba8unorm',
      usage: ['sampled', 'copy-src', 'copy-dst'],
    });
    const layer = [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36];
    device.writeTexture(tex, new Uint8Array(layer), {
      bytesPerRow: 8,
      width: 2,
      height: 2,
      layer: 2,
    });
    const got: number[] = [tex.layers];
    for (let l = 0; l < 3; l++) got.push(...(await device.readTexture(tex, 4, { layer: l })));
    device.destroyTexture(tex);
    return { got, want: [3, ...new Array<number>(32).fill(0), ...layer] };
  },
};
