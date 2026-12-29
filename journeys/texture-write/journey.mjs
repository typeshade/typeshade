// The texture-write journey (change 0050, step W3). A host writes bytes into a texture with
// `Texture.write()`, reads them back with `read({ layer })`, and a compute entry loads a written
// texel with `textureLoad`, on WebGPU and on WebGL2. The reference is plain JavaScript, and a write
// is a copy, so nothing is held to a tolerance: every byte and every packed texel is exact.
//
// - WebGPU makes a 4 x 4 texture of three layers. The host writes layer 2 whole and a 2 x 2 region
//   of layer 1, and reads the three layers back: layer 0 is still zero.
// - WebGL2 makes no layered texture yet, so the run holds its two refusals, word for word.
// - Both tiers write a 4 x 4 `rgba8uint` texture whole, then a 2 x 2 region at (1, 2), read it back
//   and load each texel in the entry `load`, which stores its four bytes as four `u32` numbers.

const bytes = (length, from) => Array.from({ length }, (_, i) => from + i);

const PATCH = bytes(16, 200);

/** `base`, a `w` texel wide image of 4 byte texels, with `data` written at (`x0`, `y0`) over `rw` x `rh` texels. */
const patched = (base, w, [x0, y0], [rw, rh], data) => {
  const out = [...base];
  for (let r = 0; r < rh; r++)
    for (let c = 0; c < rw; c++)
      for (let k = 0; k < 4; k++) out[((y0 + r) * w + x0 + c) * 4 + k] = data[(r * rw + c) * 4 + k];
  return out;
};

const region = patched(bytes(64, 1), 4, [1, 2], [2, 2], PATCH);

const loaded = [...region];

const LAYERS = {
  webgpu: {
    layer0: new Array(64).fill(0),
    layer1: patched(new Array(64).fill(0), 4, [1, 1], [2, 2], PATCH),
    layer2: bytes(64, 1),
    past: 'write(): layer 3 is not a whole number from 0 to 2. This texture has 3 layers.',
  },
  webgl2: {
    layered:
      'texture(): an array or a 1D texture is not supported yet on the WebGL2 tier (Rule 11.11); it makes a 2D texture of one layer or a 3D texture.',
    past: 'write(): layer 1 is not a whole number from 0 to 0. This texture has 1 layer.',
  },
};

export default {
  title:
    'texture write: a layer and a region written, read back by layer, and loaded in a kernel, on WebGPU and WebGL2',
  runs: [
    {
      kind: 'tiers',
      host: 'host.mjs',
      program: 'load.shade.ts',
      tiers: ['webgpu', 'webgl2'],
      expected: (tier) => ({ tier, layers: LAYERS[tier], region, loaded }),
    },
  ],
};
