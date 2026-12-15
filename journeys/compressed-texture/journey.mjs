// The compressed-texture journey (change 0186, step C4; Rule 11.11). A host reads `device.textureCompression`,
// makes a compressed texture of each family the device holds, writes known blocks into it (the
// whole level, then one block in a region), draws it into an `rgba8unorm` target with a fragment
// entry that loads each texel, reads the target back, and compares every texel with a reference
// decode of the blocks, within a tolerance of 8 in 255 on each channel. The reference is plain
// JavaScript, in `host.mjs`, since the host holds the blocks.
//
// Which families a device holds is a fact of the adapter or the context, not of the journey. A tier
// whose device holds no family is reported as skipped, with its reason, and is never a pass. A
// passing run lists the families it ran.

export default {
  title:
    'compressed texture: known blocks written, drawn into an rgba8unorm target and read back, on WebGPU and WebGL2',
  runs: [
    {
      kind: 'tiers',
      host: 'host.mjs',
      program: 'show.shade.ts',
      tiers: ['webgpu', 'webgl2'],
      // The software gate GPU (SwiftShader) holds all three families on both tiers; it must not skip.
      requireFamilies: ['bc', 'etc2', 'astc'],
      expected: (tier) => ({ tier, outcome: 'every held family reads back as written' }),
    },
  ],
};
