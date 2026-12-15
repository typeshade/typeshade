// The mip-chain journey (change 0177, milestone M6). A host makes a 4 x 4 `rgba8unorm` texture of
// three mip levels, fills level 0, generates the other two with `generateMipmaps()`, reads each
// level back, and samples a texture with a trilinear sampler, on WebGPU and on WebGL2. The
// reference is plain JavaScript.
//
// - The generated levels follow the filter rule of Decision 4 (the mean of a 2 x 2 block, rounded
//   half up, `floor((2 * sum + 4) / 8)`), which `rgba8unorm` keeps bit-exact on both tiers, so each
//   byte of each level is exact.
// - A sampler of `filter: 'linear'` and `mipmapFilter: 'linear'` reads level 1 at the level of
//   detail 1 and the mean of two flat levels at a half. Hardware filtering is not held to the
//   byte, so the run reports whether each sample is within one byte of 255 of the reference.
//   Level 2 has one texel, so the sample at the level of detail 2 is that texel, exactly.

const BASE = Array.from({ length: 64 }, (_, i) => (i * 37 + 11) % 256);

/** The mean of the 2 x 2 blocks of a `w` texel wide image of 4 byte texels, rounded half up. */
const halve = (src, w) => {
  const half = w / 2;
  const out = [];
  for (let y = 0; y < half; y++)
    for (let x = 0; x < half; x++)
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (const [dx, dy] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ])
          sum += src[((2 * y + dy) * w + 2 * x + dx) * 4 + c];
        out.push(Math.floor((2 * sum + 4) / 8));
      }
  return out;
};

const LEVEL1 = halve(BASE, 4);
const LEVEL2 = halve(LEVEL1, 2);

export default {
  title:
    'mip chain: a texture of three levels filled, generated, read by level and sampled trilinear, on WebGPU and WebGL2',
  runs: [
    {
      kind: 'tiers',
      host: 'host.mjs',
      program: 'sample.shade.ts',
      tiers: ['webgpu', 'webgl2'],
      expected: (tier) => ({
        tier,
        mipLevelCount: 3,
        chain: [BASE, LEVEL1, LEVEL2],
        viewLevels: 1,
        generated: LEVEL2[0],
        trilinear: true,
      }),
    },
  ],
};
