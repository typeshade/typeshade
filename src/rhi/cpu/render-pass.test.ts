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

function records(device: ReturnType<typeof compilingDevice>, words: readonly number[]) {
  const buffer = device.createBuffer({ size: words.length * 4, usage: ['indirect', 'copy-dst'] });
  device.writeBuffer(buffer, 0, new Uint32Array(words));
  return buffer;
}

describe('the indirect draw of the CPU render pass', () => {
  it('draws the pixels of the direct draw with the same counts', async () => {
    const direct = await frame((pass) => pass.draw(3, 1, 3));
    const indirect = await frame((pass, _v, device) =>
      pass.drawIndirect(records(device, [3, 1, 3, 0]), 0),
    );
    expect(indirect).toEqual(direct);
    expect(indirect.slice(0, 4)).toEqual([3, 0, 0, 255]);
    const indexed = await frame((pass, _v, device) => {
      pass.setIndexBuffer(indexBuffer(device, [5, 5, 5, 0, 1, 2]), 'uint16');
      pass.drawIndexed(3, 1, 3, 3);
    });
    const fromRecord = await frame((pass, _v, device) => {
      pass.setIndexBuffer(indexBuffer(device, [5, 5, 5, 0, 1, 2]), 'uint16');
      pass.drawIndexedIndirect(records(device, [9, 9, 9, 9, 9, 3, 1, 3, 3, 0]), 20);
    });
    expect(fromRecord).toEqual(indexed);
    expect(fromRecord.slice(0, 4)).toEqual([3, 0, 0, 255]);
  });

  it('reads the record when the pass runs, not when the draw is recorded', async () => {
    const got = await frame((pass, _v, device) => {
      const record = records(device, [0, 0, 0, 0]);
      pass.drawIndirect(record, 0);
      device.writeBuffer(record, 0, new Uint32Array([3, 1, 3, 0]));
    });
    expect(got.slice(0, 4)).toEqual([3, 0, 0, 255]);
  });

  it('draws nothing for a count or an instance count of 0', async () => {
    const none = Array(16).fill(0);
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [0, 1, 3, 0]), 0)),
    ).resolves.toEqual(none);
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [3, 0, 3, 0]), 0)),
    ).resolves.toEqual(none);
    await expect(
      frame((pass, _v, device) => {
        pass.setIndexBuffer(indexBuffer(device, [3, 4, 5]), 'uint16');
        pass.drawIndexedIndirect(records(device, [0, 1, 0, 0, 0]), 0);
      }),
    ).resolves.toEqual(none);
  });

  it('refuses a first instance other than 0, and takes 0 as its valid neighbour', async () => {
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [3, 1, 3, 7]), 0)),
    ).rejects.toThrow(
      'not supported yet on the CPU tier (Rule 11.11): the record gives a first instance of 7.',
    );
    await expect(
      frame((pass, _v, device) => {
        pass.setIndexBuffer(indexBuffer(device, [3, 4, 5]), 'uint16');
        pass.drawIndexedIndirect(records(device, [3, 1, 0, 0, 7]), 0);
      }),
    ).rejects.toThrow(
      'not supported yet on the CPU tier (Rule 11.11): the record gives a first instance of 7.',
    );
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [3, 1, 3, 0]), 0)),
    ).resolves.toHaveLength(16);
  });

  it('reads a base vertex of 0xffffffff as -1', async () => {
    const got = await frame((pass, _v, device) => {
      pass.setIndexBuffer(indexBuffer(device, [4, 5, 6]), 'uint16');
      pass.drawIndexedIndirect(records(device, [3, 1, 0, 0xffffffff, 0]), 0);
    });
    expect(got.slice(0, 4)).toEqual([3, 0, 0, 255]);
    await expect(
      frame((pass, _v, device) => {
        pass.setIndexBuffer(indexBuffer(device, [0, 1, 2]), 'uint16');
        pass.drawIndexedIndirect(records(device, [3, 1, 0, 0xffffffff, 0]), 0);
      }),
    ).rejects.toThrow('geometry.baseVertex -1 gives the index 0 a value below 0.');
  });

  it('refuses counts past the index buffer, and a record past its buffer', async () => {
    await expect(
      frame((pass, _v, device) => {
        pass.setIndexBuffer(indexBuffer(device, [3, 4, 5, 3, 4, 5]), 'uint16');
        pass.drawIndexedIndirect(records(device, [3, 1, 4, 0, 0]), 0);
      }),
    ).rejects.toThrow("The indexed draw reads 3 indices from 4, past the index buffer's 6.");
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [6, 1, 3, 0]), 0)),
    ).rejects.toThrow("The draw reads vertex 6 of slot 0 at byte 48, past the buffer's 48 bytes.");
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [3, 1, 3, 0]), 4)),
    ).rejects.toThrow('drawIndirect: 4 words from byte 4 do not fit a buffer of 16.');
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [3, 1, 3, 0, 0]), 2)),
    ).rejects.toThrow('drawIndirect: 4 words from byte 2 do not fit a buffer of 20.');
    await expect(
      frame((pass, _v, device) => pass.drawIndirect(records(device, [3, 1, 3, 0, 0]), -4)),
    ).rejects.toThrow('drawIndirect: 4 words from byte -4 do not fit a buffer of 20.');
    await expect(
      frame((pass, _v, device) => {
        pass.setIndexBuffer(indexBuffer(device, [3, 4, 5]), 'uint16');
        pass.drawIndexedIndirect(records(device, [3, 1, 0, 0]), 0);
      }),
    ).rejects.toThrow('drawIndexedIndirect: 5 words from byte 0 do not fit a buffer of 16.');
  });
});
