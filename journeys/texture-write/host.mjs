// The texture-write journey's host (change 0050, step W3): `Texture.write()` and the `layer`
// option of `read()` on the runtime's public exports alone. It calls nothing on a WebGPU object,
// and the harness fails the journey on any other import or any WebGPU call in this file.
//
// `run` makes a device of one tier and returns what it saw, as plain data, for the journey to hold
// to its reference:
//
// - `layers`: a 4 x 4 `rgba8unorm` texture of three layers (WebGPU), whose layer 2 is written whole
//   and whose layer 1 gets a 2 x 2 region, then each layer is read back. WebGL2 makes no layered
//   texture yet, so it returns the refusal of `texture()`, and the refusal of a `layer` past 0 on a
//   texture of one layer;
// - `region`: a 4 x 4 `rgba8uint` texture, written whole and then in a 2 x 2 region, and read back;
// - `loaded`: the same texture, loaded texel by texel by a compute entry that reads it with
//   `textureLoad`, into a buffer of `u32` that holds the four bytes of each texel.

import { array, createDevice } from 'typeshade/runtime';

const bytes = (length, from) => Uint8Array.from({ length }, (_, i) => from + i);

/** A write that the runtime refuses: its message, or `null` when it was taken. */
const refusal = (body) => {
  try {
    body();
    return null;
  } catch (e) {
    return e.message;
  }
};

export async function run({ tier, program }) {
  const dev = await createDevice({ prefer: [tier] });
  const seen = { tier: dev.tier };

  if (dev.tier === 'webgpu') {
    const atlas = dev.texture({ size: [4, 4, 3], format: 'rgba8unorm' });
    atlas.write(bytes(64, 1), { layer: 2 });
    atlas.write(
      Uint8Array.of(200, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215),
      {
        layer: 1,
        origin: [1, 1],
        size: [2, 2],
      },
    );
    seen.layers = {
      layer0: [...(await atlas.read({ layer: 0 }))],
      layer1: [...(await atlas.read({ layer: 1 }))],
      layer2: [...(await atlas.read({ layer: 2 }))],
      past: refusal(() => atlas.write(new Uint8Array(64), { layer: 3 })),
    };
  } else {
    const one = dev.texture({ size: [4, 4], format: 'rgba8unorm' });
    seen.layers = {
      layered: refusal(() => dev.texture({ size: [4, 4, 3], format: 'rgba8unorm' })),
      past: refusal(() => one.write(new Uint8Array(64), { layer: 1 })),
    };
  }

  const tex = dev.texture({ size: [4, 4], format: 'rgba8uint' });
  tex.write(bytes(64, 1));
  tex.write(
    Uint8Array.of(200, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215),
    {
      origin: [1, 2],
      size: [2, 2],
    },
  );
  seen.region = [...(await tex.read())];

  const out = array(new Uint32Array(64));
  const pipeline = await dev.load(program).compute('load');
  const f = dev.frame();
  f.dispatch(pipeline, { tex, out }, [1, 1, 1]);
  await f.submit();
  seen.loaded = [...(await out.read())];
  return seen;
}
