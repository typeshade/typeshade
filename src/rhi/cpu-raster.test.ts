import { describe, expect, it } from 'bun:test';
import {
  rasterizeTriangle,
  type Fragment,
  type RasterState,
  type RasterVertex,
  type Varying,
} from './cpu-raster.js';

const STATE: RasterState = {
  width: 4,
  height: 4,
  viewport: { x: 0, y: 0, width: 4, height: 4, minDepth: 0, maxDepth: 1 },
  scissor: { x: 0, y: 0, width: 4, height: 4 },
  cullMode: 'none',
  frontFace: 'ccw',
};

const vertex = (x: number, y: number, z = 0.5, w = 1, values: number[] = []): RasterVertex => ({
  position: [x, y, z, w],
  values,
});

const draw = (
  vertices: readonly [RasterVertex, RasterVertex, RasterVertex][],
  varyings: readonly Varying[] = [],
  state: RasterState = STATE,
): Fragment[] => {
  const out: Fragment[] = [];
  for (const [a, b, c] of vertices) rasterizeTriangle(a, b, c, varyings, state, (f) => out.push(f));
  return out;
};

const QUAD: [RasterVertex, RasterVertex, RasterVertex][] = [
  [vertex(-1, -1), vertex(1, -1), vertex(1, 1)],
  [vertex(-1, -1), vertex(1, 1), vertex(-1, 1)],
];

describe('the CPU rasterizer', () => {
  it('covers each pixel of two triangles that share an edge exactly once', () => {
    const keys = draw(QUAD).map((f) => `${f.x},${f.y}`);
    expect(keys).toHaveLength(16);
    expect(new Set(keys).size).toBe(16);
  });

  it('shades the pixels of one triangle in rows from the top and columns from the left', () => {
    const f = draw([QUAD[0]!]);
    const order = f.map((p) => p.y * 4 + p.x);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(f[0]!.y).toBeLessThan(f[f.length - 1]!.y);
  });

  it('puts row 0 at the top and gives the pixel centre as the fragment position', () => {
    const f = draw([[vertex(-1, 1), vertex(-1, -1), vertex(1, 1)]]);
    const first = f[0]!;
    expect([first.x, first.y]).toEqual([0, 0]);
    expect(first.position.slice(0, 2)).toEqual([0.5, 0.5]);
    expect(f.some((p) => p.y === 3 && p.x === 3)).toBe(false);
  });

  it('gives z from minDepth to maxDepth and w as the interpolated 1 / w', () => {
    const state = { ...STATE, viewport: { ...STATE.viewport, minDepth: 0.25, maxDepth: 0.75 } };
    const f = draw(
      [[vertex(-1, -1, 0.5, 2), vertex(1, -1, 0.5, 2), vertex(1, 1, 0.5, 2)]],
      [],
      state,
    );
    expect(f[0]!.position[2]).toBeCloseTo(0.375, 6);
    expect(f[0]!.position[3]).toBeCloseTo(0.5, 6);
  });

  it('counts a counter-clockwise triangle as front-facing with the default front face', () => {
    expect(draw([QUAD[0]!]).every((f) => f.frontFacing)).toBe(true);
    const clockwise: [RasterVertex, RasterVertex, RasterVertex] = [
      QUAD[0]![0],
      QUAD[0]![2],
      QUAD[0]![1],
    ];
    expect(draw([clockwise]).every((f) => !f.frontFacing)).toBe(true);
    expect(draw([clockwise], [], { ...STATE, frontFace: 'cw' }).every((f) => f.frontFacing)).toBe(
      true,
    );
  });

  it('culls the front or the back face and keeps both with cullMode none', () => {
    const ccw = QUAD[0]!;
    const cw: [RasterVertex, RasterVertex, RasterVertex] = [ccw[0], ccw[2], ccw[1]];
    expect(draw([ccw], [], { ...STATE, cullMode: 'back' }).length).toBeGreaterThan(0);
    expect(draw([cw], [], { ...STATE, cullMode: 'back' })).toHaveLength(0);
    expect(draw([ccw], [], { ...STATE, cullMode: 'front' })).toHaveLength(0);
    expect(draw([cw], [], { ...STATE, cullMode: 'front' }).length).toBeGreaterThan(0);
  });

  it('covers a pixel only inside the scissor rectangle', () => {
    const f = draw(QUAD, [], { ...STATE, scissor: { x: 1, y: 1, width: 2, height: 2 } });
    expect(f).toHaveLength(4);
    expect(f.every((p) => p.x >= 1 && p.x < 3 && p.y >= 1 && p.y < 3)).toBe(true);
  });

  it('draws nothing for a triangle behind the eye or beyond the depth range', () => {
    expect(draw([[vertex(-1, -1, 0, -1), vertex(1, -1, 0, -1), vertex(1, 1, 0, -1)]])).toHaveLength(
      0,
    );
    expect(draw([[vertex(-1, -1, 2), vertex(1, -1, 2), vertex(1, 1, 2)]])).toHaveLength(0);
  });

  it('takes a flat value from the first vertex', () => {
    const flat: Varying = { offset: 0, width: 1, interpolation: 'flat' };
    const f = draw(
      [[vertex(-1, -1, 0.5, 1, [7]), vertex(1, -1, 0.5, 1, [8]), vertex(1, 1, 0.5, 1, [9])]],
      [flat],
    );
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((p) => p.values[0] === 7)).toBe(true);
  });

  it('interpolates a linear value in screen space and a perspective value with 1 / w', () => {
    const linear: Varying = { offset: 0, width: 1, interpolation: 'linear' };
    const perspective: Varying = { offset: 0, width: 1, interpolation: 'perspective' };
    const triangle: [RasterVertex, RasterVertex, RasterVertex] = [
      vertex(-1, -1, 0.5, 1, [0]),
      vertex(3, -3, 0.5, 3, [1]),
      vertex(-1, 3, 0.5, 1, [0]),
    ];
    const at = (v: Varying) => draw([triangle], [v]).find((p) => p.x === 1 && p.y === 2)!;
    const l0 = at(linear).values[0]!;
    const p0 = at(perspective).values[0]!;
    expect(l0).toBeGreaterThan(0);
    expect(p0).toBeGreaterThan(0);
    expect(Math.abs(l0 - p0)).toBeGreaterThan(1e-3);
  });

  it('clips against w > 0 and keeps the values on the clipped edge', () => {
    const linear: Varying = { offset: 0, width: 1, interpolation: 'linear' };
    const f = draw(
      [[vertex(-1, -1, 0.5, 1, [0]), vertex(1, -1, 0.5, 1, [1]), vertex(0, 1, 0, -0.5, [5])]],
      [linear],
    );
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((p) => Number.isFinite(p.values[0]!) && p.values[0]! <= 1 + 1e-6)).toBe(true);
  });

  it('gives a pixel centre on a horizontal edge to the triangle below the edge', () => {
    const above: [RasterVertex, RasterVertex, RasterVertex] = [
      vertex(-1, 0.75),
      vertex(1, 0.75),
      vertex(0, 1),
    ];
    const below: [RasterVertex, RasterVertex, RasterVertex] = [
      vertex(-1, 0.75),
      vertex(0, -1),
      vertex(1, 0.75),
    ];
    const upper = draw([above]).filter((f) => f.y === 0);
    const lower = draw([below]).filter((f) => f.y === 0);
    expect(upper).toHaveLength(0);
    expect(lower.length).toBeGreaterThan(0);
  });

  it('covers a pixel only inside a viewport narrower than the target', () => {
    const viewport = { ...STATE.viewport, x: 1, width: 2 };
    const f = draw([[vertex(-3, -3), vertex(3, -3), vertex(0, 3)]], [], { ...STATE, viewport });
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((p) => p.x >= 1 && p.x < 3)).toBe(true);
  });

  it('cuts a triangle larger than the target at the target edge', () => {
    const f = draw([[vertex(-3, -3), vertex(3, -3), vertex(0, 3)]]);
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((p) => p.x >= 0 && p.x < 4 && p.y >= 0 && p.y < 4)).toBe(true);
  });

  it('interpolates a value that is linear in position exactly across a clipped vertex', () => {
    const centreX = (x: number) => (x + 0.5) / 2 - 1;
    for (const interpolation of ['linear', 'perspective'] as const) {
      const varying: Varying = { offset: 0, width: 1, interpolation };
      const f = draw(
        [[vertex(-1, -1, 0.5, 1, [-1]), vertex(1, -1, 0.5, 1, [1]), vertex(0, 1, -0.5, 1, [0])]],
        [varying],
      );
      expect(f.length).toBeGreaterThan(0);
      for (const p of f) expect(p.values[0]).toBeCloseTo(centreX(p.x), 6);
    }
  });

  it('gives a pixel centre on a sloped left edge to one of two triangles', () => {
    const keys = draw(QUAD).map((f) => `${f.x},${f.y}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(draw([QUAD[1]!]).some((f) => f.x === 1 && f.y === 2)).toBe(false);
    expect(draw([QUAD[0]!]).some((f) => f.x === 1 && f.y === 2)).toBe(true);
  });

  it('culls a clipped triangle by the facing of its whole polygon', () => {
    const ccw: [RasterVertex, RasterVertex, RasterVertex] = [
      vertex(-1, -1, 0.5),
      vertex(1, -1, 0.5),
      vertex(0, 1, -0.5),
    ];
    const cw: [RasterVertex, RasterVertex, RasterVertex] = [ccw[0], ccw[2], ccw[1]];
    const back = { ...STATE, cullMode: 'back' as const };
    expect(draw([ccw], [], back).length).toBeGreaterThan(0);
    expect(draw([cw], [], back)).toHaveLength(0);
  });
});
