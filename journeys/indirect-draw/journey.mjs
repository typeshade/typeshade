// The indirect-draw journey (change 0185, step I3). A compute entry writes a draw record and a
// later pass of the same frame draws from it, with no read between the two, on WebGPU and on WebGL2.
// The reference is plain JavaScript. Every byte of a pixel is exact, so nothing is held to a
// tolerance.
//
// The target is 16 by 12 pixels. Quad q is the 2 pixels at columns 2q and 2q + 1, and band j is the
// 4 rows 4j to 4j + 3. A drawn pixel is `[16 (q + 1), 32 (j + 1), 0, 255]`, and any other is 0.
//
// - The record `[18, 2, 6, 0]` draws 18 vertices from vertex 6 for 2 instances: quads 1 to 3 of
//   bands 0 and 1.
// - The record `[12, 2, 6, 6, 0]` with an identity index buffer draws 12 indices from index 6, plus
//   base vertex 6, for 2 instances: quads 2 and 3 of bands 0 and 1.
// - The direct draw with the same numbers gives the same pixels as each record does.

const W = 16;
const H = 12;

/** The pixels of the quads `q0` to `q0 + nq - 1` of the bands `j0` to `j0 + nj - 1`. */
const slice = (q0, nq, j0, nj) =>
  Array.from({ length: W * H }, (_, i) => {
    const q = Math.floor((i % W) / 2);
    const j = Math.floor(Math.floor(i / W) / 4);
    return q >= q0 && q < q0 + nq && j >= j0 && j < j0 + nj
      ? [16 * (q + 1), 32 * (j + 1), 0, 255]
      : [0, 0, 0, 0];
  }).flat();

const plain = slice(1, 3, 0, 2);
const indexed = slice(2, 2, 0, 2);

export default {
  title:
    'indirect draw: a compute entry writes the record and a later pass draws it in the same frame, on WebGPU and WebGL2',
  runs: [
    {
      kind: 'tiers',
      host: 'host.mjs',
      program: 'draw.shade.ts',
      tiers: ['webgpu', 'webgl2'],
      expected: (tier) => ({
        tier,
        indirect: plain,
        indirectIndexed: indexed,
        record: [18, 2, 6, 0],
        recordIndexed: [12, 2, 6, 6, 0],
        direct: plain,
        directIndexed: indexed,
      }),
    },
  ],
};
