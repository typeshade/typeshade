import { generatedLevels, lcg } from '../mip-generate.js';
import type { ConformanceCase } from '../types.js';

const MAX = [1023, 1023, 1023, 3] as const;

function pack(texels: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < texels.length; i += 4) {
    const word =
      (texels[i]! | (texels[i + 1]! << 10) | (texels[i + 2]! << 20) | (texels[i + 3]! << 30)) >>> 0;
    out.push(word & 0xff, (word >>> 8) & 0xff, (word >>> 16) & 0xff, word >>> 24);
  }
  return out;
}

export const mipGenerateRgb10a2: ConformanceCase = {
  name: 'generated mip levels of a 5x3 rgb10a2unorm texture are the bytes of the integer rule with 10 and 2 bit channels',
  covers: [
    'createTexture',
    'writeTexture',
    'createView',
    'createRenderPipelineSync',
    'beginRenderPass',
    'readTexture',
  ],
  refusedOnCpu: 'is not supported yet on the CPU tier',
  async run(device) {
    return generatedLevels(device, {
      format: 'rgb10a2unorm',
      size: [5, 3],
      levels: 3,
      channels: 4,
      rule: 'unorm',
      texels: (n) => lcg(n, 1024).map((v, i) => v % (MAX[i % 4]! + 1)),
      pack,
    });
  },
};
