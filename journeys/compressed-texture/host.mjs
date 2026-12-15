// The compressed-texture journey's host (change 0186, step C4): `device.textureCompression`,
// `device.texture()` and `Texture.write()` of a compressed format, on the runtime's public exports
// alone. It calls nothing on a WebGPU object, and the harness fails the journey on any other import
// or any WebGPU call in this file.
//
// For each family the device holds, `run` makes an 8 x 8 texture of one format, writes four blocks
// of 4 x 4 texels (red, green, blue, white) with one write of the level, replaces the lower right
// block with red by a write of one block, draws the texture into an `rgba8unorm` target and reads
// it back. A device that holds no family returns `skipped` and its reason, which the harness
// reports and does not count as a pass.

import { createDevice } from 'typeshade/runtime';

const SIZE = 8;
const TOLERANCE = 8;

const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];
const WHITE = [255, 255, 255];

const bc1 = (c) => Uint8Array.of(c & 255, c >> 8, c & 255, c >> 8, 0, 0, 0, 0);
const BC1 = new Map([
  [RED, bc1(0xf800)],
  [GREEN, bc1(0x07e0)],
  [BLUE, bc1(0x001f)],
  [WHITE, bc1(0xffff)],
]);

const etc2 = ([r, g, b]) =>
  Uint8Array.of((r & 0xf0) | (r >> 4), (g & 0xf0) | (g >> 4), (b & 0xf0) | (b >> 4), 0, 0, 0, 0, 0);
const ETC2 = new Map([RED, GREEN, BLUE, WHITE].map((c) => [c, etc2(c)]));

const astcVoid = ([r, g, b]) => {
  const out = new Uint8Array(16);
  out.set([0xfc, 0xfd, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  const view = new DataView(out.buffer);
  view.setUint16(8, r * 257, true);
  view.setUint16(10, g * 257, true);
  view.setUint16(12, b * 257, true);
  view.setUint16(14, 65535, true);
  return out;
};
const ASTC = new Map([RED, GREEN, BLUE, WHITE].map((c) => [c, astcVoid(c)]));

/** `modifier` is what an ETC2 block with index 0 and table 0 adds to a channel: +2, clamped. */
const FAMILIES = {
  bc: { format: 'bc1-rgba-unorm', blocks: BC1, decode: (c) => c },
  etc2: {
    format: 'etc2-rgb8unorm',
    blocks: ETC2,
    decode: (c) => c.map((v) => Math.min(255, v + 2)),
  },
  astc: { format: 'astc-4x4-unorm', blocks: ASTC, decode: (c) => c },
};

const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** The texel colours the blocks decode to, row by row, as 8 x 8 texels of [r, g, b, 255]. */
const reference = (colours, decode) => {
  const out = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) out.push([...decode(colours[(y >> 2) * 2 + (x >> 2)]), 255]);
  return out;
};

const differences = (texels, want) => {
  const wrong = [];
  for (let i = 0; i < want.length; i++)
    for (let k = 0; k < 4; k++)
      if (Math.abs(texels[i * 4 + k] - want[i][k]) > TOLERANCE)
        wrong.push(
          `texel (${i % SIZE}, ${(i / SIZE) | 0}) is ${[...texels.subarray(i * 4, i * 4 + 4)]}`,
        );
  return [...new Set(wrong)];
};

export async function run({ tier, program }) {
  const dev = await createDevice({ prefer: [tier] });
  const held = dev.textureCompression;
  if (dev.tier !== tier) return { tier: dev.tier, outcome: `the device is on ${dev.tier}` };
  if (held.length === 0)
    return {
      tier,
      skipped: `the ${tier} device holds no compressed family (textureCompression is [])`,
    };

  const show = await dev.load(program).render({ targets: ['rgba8unorm'] });
  const problems = [];
  for (const family of held) {
    const { format, blocks, decode } = FAMILIES[family];
    const colours = [RED, GREEN, BLUE, WHITE];
    const tex = dev.texture({ size: [SIZE, SIZE], format });
    tex.write(concat(colours.map((c) => blocks.get(c))));
    tex.write(blocks.get(RED), { origin: [4, 4], size: [4, 4] });
    colours[3] = RED;

    const out = dev.texture({ size: [SIZE, SIZE], format: 'rgba8unorm' });
    const frame = dev.frame();
    frame.pass({ color: [out] }, (p) => p.draw(show, { tex }, { count: 3 }));
    await frame.submit();
    const wrong = differences(await out.read(), reference(colours, decode));
    if (wrong.length > 0) problems.push(`${family} (${format}): ${wrong.join('; ')}`);
  }
  if (problems.length > 0) return { tier, outcome: problems.join(' | ') };
  return {
    tier,
    outcome: 'every held family reads back as written',
    held: [...held],
    info: `ran ${held.join(', ')}`,
  };
}
