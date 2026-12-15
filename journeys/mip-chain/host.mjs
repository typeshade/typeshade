// The mip-chain journey's host (change 0177, milestone M6): a texture of several mip levels that a
// host fills, generates, samples trilinear and reads by level, on the runtime's public exports
// alone. It calls nothing on a WebGPU object, and the harness fails the journey on any other
// import or any WebGPU call in this file.
//
// `run` makes a device of one tier and returns what it saw, as plain data, for the journey to hold
// to its reference:
//
// - `chain`: a 4 x 4 `rgba8unorm` texture of three levels, written at level 0, filled by
//   `generateMipmaps()` and read back level by level. The format is one of the bit-exact formats of
//   the filter rule, so both tiers give the same bytes;
// - `mipLevelCount` and `viewLevels`: the level count of the texture, and of
//   `texture.view({ baseMipLevel: 1, mipLevelCount: 1 })`;
// - `generated`: the red byte of the pixel that samples the generated chain at level 2, where the
//   level has one texel, so the sample is the texel;
// - `trilinear`: whether a trilinear sampler gives, at the levels of detail 0, 0.5, 1, 1.5 and 2,
//   the flat colours of the levels that the host wrote with `write({ mipLevel })`, and the mean of
//   the two around a half level, within one byte of 255.

import { createDevice } from 'typeshade/runtime';

const FLAT = [40, 120, 200];

const flat = (length, value) => new Uint8Array(length).fill(value);

export async function run({ tier, program }) {
  const dev = await createDevice({ prefer: [tier] });
  const seen = { tier: dev.tier };

  const chain = dev.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 });
  chain.write(Uint8Array.from({ length: 64 }, (_, i) => (i * 37 + 11) % 256));
  chain.generateMipmaps();
  seen.mipLevelCount = chain.mipLevelCount;
  seen.chain = [
    [...(await chain.read({ mipLevel: 0 }))],
    [...(await chain.read({ mipLevel: 1 }))],
    [...(await chain.read({ mipLevel: 2 }))],
  ];
  seen.viewLevels = chain.view({ baseMipLevel: 1, mipLevelCount: 1 }).mipLevelCount;

  const layers = dev.texture({ size: [4, 4], format: 'rgba8unorm', mipLevelCount: 3 });
  for (let level = 0; level < 3; level++) {
    const side = 4 >> level;
    layers.write(flat(side * side * 4, FLAT[level]), { mipLevel: level });
  }
  const smp = dev.sampler({ filter: 'linear', mipmapFilter: 'linear' });
  const pipeline = await dev.load(program).render({ targets: ['rgba8unorm'] });
  const sampled = async (tex) => {
    const out = dev.texture({ size: [5, 1], format: 'rgba8unorm' });
    const f = dev.frame();
    f.pass({ color: [out] }, (p) => p.draw(pipeline, { tex, smp }, { count: 3 }));
    await f.submit();
    const bytes = await out.read();
    return [0, 1, 2, 3, 4].map((x) => bytes[x * 4]);
  };

  const generated = await sampled(chain);
  seen.generated = generated[4];
  const mixed = await sampled(layers);
  const want = [40, 80, 120, 160, 200];
  seen.trilinear = mixed.every((v, i) => Math.abs(v - want[i]) <= 1);
  return seen;
}
