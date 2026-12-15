import { bytesOf, generatedLevels, lcg } from '../mip-generate.js';
import type { ConformanceCase } from '../types.js';

const FORMATS = [
  ['r8unorm', 1],
  ['rg8unorm', 2],
  ['rgba8unorm', 4],
  ['bgra8unorm', 4],
] as const;

export const mipGenerateUnorm8: ConformanceCase = {
  name: 'generated mip levels of a 7x5 texture of each 8-bit unorm format are the bytes of the integer rule',
  covers: [
    'createTexture',
    'writeTexture',
    'createView',
    'createRenderPipelineSync',
    'beginRenderPass',
    'readTexture',
  ],
  async run(device) {
    const got: number[] = [];
    const want: number[] = [];
    for (const [format, channels] of FORMATS) {
      const r = await generatedLevels(device, {
        format,
        size: [7, 5],
        levels: 3,
        channels,
        rule: 'unorm',
        texels: (n) => lcg(n, 256),
        pack: bytesOf,
      });
      got.push(...r.got);
      want.push(...r.want);
    }
    return { got, want };
  },
};
