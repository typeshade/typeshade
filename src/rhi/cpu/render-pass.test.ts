import { describe, expect, it } from 'vitest';
import { compilingDevice } from '../../testing/rhi-case.js';
import {
  indexBuffer,
  pipelineOf,
  renderFrame,
  vertexBuffer,
  XY_BUFFERS,
} from '../rhi-conformance/helpers.js';

const READS_INDICES = `"use typeshade";
interface Out {
  p: builtin<"position">;
  v: location<0, f32, { interpolate: "flat" }>;
  k: location<1, f32, { interpolate: "flat" }>;
}
@vertex export function vs(
  q: location<0, vec2>,
  i: builtin<"vertex_index">,
  k: builtin<"instance_index">,
): Out {
  return { p: vec4(q, 0., 1.), v: f32(i), k: f32(k) };
}
@fragment export function fs(
  v: location<0, f32, { interpolate: "flat" }>,
  k: location<1, f32, { interpolate: "flat" }>,
): vec4 {
  return vec4(v / 255., k / 255., 0., 1.);
}
`;

const PROGRAMS = { wgsl: '', vertex: '', fragment: '', shade: READS_INDICES };

const FULL = [-1, -1, 3, -1, -1, 3];
const VERTICES = [0, 0, 0, 0, 0, 0, ...FULL];

async function frame(
  record: (
    pass: Parameters<Parameters<typeof renderFrame>[2]>[0],
    vertices: ReturnType<typeof vertexBuffer>,
    device: ReturnType<typeof compilingDevice>,
  ) => void,
): Promise<number[]> {
  const device = compilingDevice();
  const { pipeline } = await pipelineOf(device, PROGRAMS, [], { buffers: XY_BUFFERS });
  const vertices = vertexBuffer(device, VERTICES);
  return renderFrame(device, { size: [2, 2], clear: [0, 0, 0, 0] }, (pass) => {
    pass.setPipeline(pipeline);
    pass.setVertexBuffer(0, vertices);
    record(pass, vertices, device);
  });
}

describe('the draw of the CPU render pass with offsets', () => {
  it('gives a draw without indices the vertex index and the attribute read of the first vertex plus k', async () => {
    const got = await frame((pass) => pass.draw(3, 1, 3));
    expect(got.slice(0, 4)).toEqual([3, 0, 0, 255]);
    const none = await frame((pass) => pass.draw(3));
    expect(none).toEqual(Array(16).fill(0));
  });

  it('gives an indexed draw the index read at the first index, plus the base vertex', async () => {
    const got = await frame((pass, _v, device) => {
      pass.setIndexBuffer(indexBuffer(device, [5, 5, 5, 0, 1, 2]), 'uint16');
      pass.drawIndexed(3, 1, 3, 3);
    });
    expect(got.slice(0, 4)).toEqual([3, 0, 0, 255]);
    const own = await frame((pass, _v, device) => {
      pass.setIndexBuffer(indexBuffer(device, [3, 4, 5]), 'uint16');
      pass.drawIndexed(3);
    });
    expect(own.slice(0, 4)).toEqual([3, 0, 0, 255]);
  });

  it('adds the first instance to instance_index', async () => {
    const got = await frame((pass) => pass.draw(3, 1, 3, 7));
    expect(got.slice(0, 4)).toEqual([3, 7, 0, 255]);
  });

  it('checks the index buffer against the first index plus the index count', async () => {
    const device = compilingDevice();
    const { pipeline } = await pipelineOf(device, PROGRAMS, [], { buffers: XY_BUFFERS });
    const vertices = vertexBuffer(device, VERTICES);
    const indices = indexBuffer(device, [3, 4, 5, 3, 4, 5]);
    const drawn = (first: number): Promise<number[]> =>
      renderFrame(device, { size: [2, 2], clear: [0, 0, 0, 0] }, (pass) => {
        pass.setPipeline(pipeline);
        pass.setVertexBuffer(0, vertices);
        pass.setIndexBuffer(indices, 'uint16');
        pass.drawIndexed(3, 1, first);
      });
    await expect(drawn(3)).resolves.toHaveLength(16);
    await expect(drawn(4)).rejects.toThrow(
      "The indexed draw reads 3 indices from 4, past the index buffer's 6.",
    );
  });
});
