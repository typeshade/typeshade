// The host half of the draw-offsets journey (change 0188). Each run draws quads of one vertex entry
// that reads `vertex_index` and `instance_index` and no vertex buffer, and gives the draw a slice
// with the four members of `Geometry`. Quad q is the 2 pixels at columns 2q and 2q + 1, band j is
// the 4 rows 4j to 4j + 3, and the colour of the pixel is `(q + 1) / 8` and `(j + 1) / 4`. The run
// holds WebGPU and WebGL2 to the reference below, which computes the slice in plain JavaScript:
//
// - F0 draws from vertex 0 and instance 0, the control;
// - FV starts at `firstVertex` 12, which is quad 2, for 3 quads;
// - FI starts at `firstInstance` 1 for 2 instances, which are bands 1 and 2;
// - IX draws from an index buffer of the identity, from `firstIndex` 12 (indices 12 to 23);
// - BV adds `baseVertex` 6 to those indices, which moves the draw to quads 3 and 4;
// - the last run adds an offset to every member, the three offsets of an indexed draw together.

const W = 16;
const H = 12;
const QUADS = 8;
const BANDS = 3;

const IDENTITY = Array.from({ length: QUADS * 6 }, (_, i) => i);

/** The colour of quad `q` in band `j`. */
const tint = (q, j) => [(q + 1) / 8, (j + 1) / 4, 0.5, 1];

/** The reference: the quads `q0` to `q0 + nq - 1` of the bands `j0` to `j0 + nj - 1`. */
const slice = (q0, nq, j0, nj) => (x, y) => {
  const q = Math.floor(x / 2);
  const j = Math.floor(y / 4);
  return q >= q0 && q < q0 + nq && j >= j0 && j < j0 + nj ? tint(q, j) : [0, 0, 0, 0];
};

const draws = (geometry) => ({
  kind: 'render',
  shader: 'offsets.shade.ts',
  vertex: 'vs',
  fragment: 'fs',
  size: [W, H],
  bindings: {},
  cpuOracle: false,
  draws: [{ count: geometry.count, geometry }],
  tolerance: 1.5 / 255,
});

export default {
  title:
    'draw offsets: firstVertex, firstIndex, baseVertex and firstInstance, on WebGPU and WebGL2',
  runs: [
    { ...draws({ count: 6 * QUADS, instances: BANDS }), expected: slice(0, QUADS, 0, BANDS) },
    {
      ...draws({ count: 18, instances: 1, firstVertex: 12 }),
      expected: slice(2, 3, 0, 1),
    },
    {
      ...draws({ count: 6, instances: 2, firstInstance: 1 }),
      expected: slice(0, 1, 1, 2),
    },
    {
      ...draws({ count: 12, instances: 1, indices: IDENTITY, firstIndex: 12 }),
      expected: slice(2, 2, 0, 1),
    },
    {
      ...draws({ count: 12, instances: 1, indices: IDENTITY, firstIndex: 12, baseVertex: 6 }),
      expected: slice(3, 2, 0, 1),
    },
    {
      ...draws({
        count: 12,
        instances: 2,
        indices: IDENTITY,
        firstIndex: 6,
        baseVertex: 12,
        firstInstance: 1,
      }),
      expected: slice(3, 2, 1, 2),
    },
  ],
};
