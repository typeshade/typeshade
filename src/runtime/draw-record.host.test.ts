// Verifies: Rule 11.11.

import { describe, expect, it, vi } from 'vitest';
import { residentState } from '../core/resident.js';
import { array } from '../runtime.js';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { cpuRuntime } from './cpu.js';
import { createDevice } from './device.js';
import type { Geometry } from './geometry.js';
import { fakeDevice } from './testing/fake-device.js';

const QUAD = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> { return vec4(q, 0., 1.); }
@fragment export function fs(): vec4 { return tint.c; }
`;

const FLAT = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
interface VsOut { p: builtin<"position">; id: location<0, u32>; }
@vertex export function vs(q: location<0, vec2>, vi: builtin<"vertex_index">): VsOut {
  return { p: vec4(q, 0., 1.), id: vi };
}
@fragment export function fs(v: VsOut): vec4 { return tint.c + vec4(f32(v.id)); }
`;

const WRITE = `"use typeshade";
declare const rec: storage<array<u32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  rec[0] = 3; rec[1] = 1; rec[2] = 0; rec[3] = 0;
}
`;

const manifestOf = (source: string, withCpu = false): Pack => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const pack = packModule(r.module, { console: false });
  if (withCpu) Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
  return pack;
};

const FULL = [-1, -1, 3, -1, -1, 3];
const OFF = [9, 9, 9, 9, 9, 9];
const RED = { tint: { c: [1, 0, 0, 1] } };
const TARGETS = { targets: [{ format: 'rgba8unorm' }] };
const record = (...words: number[]) => array(new Uint32Array(words));

describe('the CPU tier draws the record as it draws the direct counts', () => {
  const paint = async (geometry: Geometry) => {
    const rt = cpuRuntime();
    const pipeline = await rt.load(manifestOf(QUAD, true)).render(TARGETS);
    const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const f = rt.frame();
    f.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) => p.draw(pipeline, RED, geometry));
    try {
      await f.submit();
      return [...(await target.read())];
    } finally {
      rt.destroy();
    }
  };
  const filled = Array.from({ length: 4 }, () => [255, 0, 0, 255]).flat();
  const empty = Array.from({ length: 4 }, () => [0, 0, 0, 255]).flat();
  const twice = new Float32Array([...OFF, ...FULL]);
  const full = new Float32Array(FULL);

  it('equals the direct draw without indices, from a first vertex', async () => {
    const direct = await paint({ vertices: twice, count: 3, firstVertex: 3 });
    expect(direct).toEqual(filled);
    expect(await paint({ vertices: twice, indirect: record(3, 1, 3, 0) })).toEqual(direct);
    expect(await paint({ vertices: twice, indirect: record(3, 1, 0, 0) })).toEqual(empty);
  });

  it('equals the direct draw with indices, from a first index other than 0', async () => {
    const indices = new Uint16Array([3, 3, 3, 0, 1, 2]);
    const vertices = new Float32Array([...FULL, 9, 9]);
    const direct = await paint({ vertices, indices, count: 3, firstIndex: 3 });
    expect(direct).toEqual(filled);
    expect(await paint({ vertices, indices, indirect: record(3, 1, 3, 0, 0) })).toEqual(direct);
    expect(await paint({ vertices, indices, indirect: record(3, 1, 0, 0, 0) })).toEqual(empty);
  });

  it('reads a record from the element that offset names', async () => {
    expect(await paint({ vertices: full, indirect: record(7, 7, 3, 1, 0, 0), offset: 2 })).toEqual(
      filled,
    );
  });

  it('adds a base vertex that the host wrote as the bits of an i32', async () => {
    const indices = new Uint16Array([1, 2, 3]);
    const vertices = new Float32Array([...FULL, 9, 9]);
    expect(await paint({ vertices, indices, indirect: record(3, 1, 0, 0xffffffff, 0) })).toEqual(
      filled,
    );
    expect(await paint({ vertices, indices, indirect: record(3, 1, 0, 0, 0) })).toEqual(empty);
  });

  it('takes an open Buffer<number>', async () => {
    expect(await paint({ vertices: full, indirect: array([3, 1, 0, 0]) })).toEqual(filled);
  });

  it('draws nothing for a count of 0 or an instance count of 0', async () => {
    expect(await paint({ vertices: full, indirect: record(0, 1, 0, 0) })).toEqual(empty);
    expect(await paint({ vertices: full, indirect: record(3, 0, 0, 0) })).toEqual(empty);
  });

  it('refuses a first instance other than 0 when the frame runs', async () => {
    await expect(paint({ vertices: full, indirect: record(3, 1, 0, 2) })).rejects.toThrow(
      new TypeError(
        'not supported yet on the CPU tier (Rule 11.11): the record gives a first instance of 2.',
      ),
    );
  });

  it('refuses counts past the vertex buffer when the frame runs', async () => {
    await expect(paint({ vertices: full, indirect: record(7, 1, 0, 0) })).rejects.toThrow(
      "The draw reads vertex 4 of slot 0 at byte 32, past the buffer's 32 bytes.",
    );
    const indices = new Uint16Array(6);
    await expect(
      paint({ vertices: full, indices, indirect: record(3, 1, 100000, 0, 0) }),
    ).rejects.toThrow(/^The indexed draw reads 3 indices from 100000, past the index buffer/);
    expect(await paint({ vertices: full, indices, indirect: record(3, 1, 0, 0, 0) })).toHaveLength(
      16,
    );
  });
});

describe('the WebGPU tier gives the pass the buffer and the byte offset', () => {
  const setup = async () => {
    const fake = fakeDevice();
    const device = await createDevice({ device: fake.device });
    const pipeline = await device.load(manifestOf(QUAD)).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    return { fake, device, pipeline, target };
  };
  const vertices = new Float32Array(FULL);

  it('calls drawIndirect with the resident GPUBuffer and 4 bytes for each element', async () => {
    const { fake, device, pipeline, target } = await setup();
    const indirect = device.array(new Uint32Array([0, 0, 3, 1, 0, 0]));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) =>
      p.draw(pipeline, RED, { vertices, indirect, offset: 2 }),
    );
    await frame.submit();
    expect(fake.drawCalls).toEqual([['drawIndirect', 8]]);
    const gpu = residentState(indirect)!.gpu!.buffer;
    expect(fake.indirectBuffers).toEqual([gpu]);
    expect((gpu as unknown as { usage: number }).usage & 256).toBe(256);
  });

  it('calls drawIndexedIndirect when the geometry has indices', async () => {
    const { fake, device, pipeline, target } = await setup();
    const indirect = device.array(new Uint32Array([3, 1, 0, 0, 0]));
    const indices = new Uint16Array([0, 1, 2]);
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indices, indirect }));
    await frame.submit();
    expect(fake.drawCalls).toEqual([['drawIndexedIndirect', 0]]);
  });

  it('draws the record that frame.dispatch wrote, with no read between', async () => {
    const { fake, device, pipeline, target } = await setup();
    const writer = await device.load(manifestOf(WRITE)).compute('main');
    const indirect = device.array(new Uint32Array(4));
    const frame = device.frame();
    frame.dispatch(writer, { rec: indirect }, 1);
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    await frame.submit();
    const state = residentState(indirect)!;
    expect(state.fresh).toBe('device');
    expect(fake.indirectBuffers).toEqual([state.gpu!.buffer]);
    const order = fake.commands.filter((c) => c.startsWith('dispatch') || c.startsWith('draw'));
    expect(order).toEqual(['dispatch 1 1 1', 'drawIndirect at 0']);
  });

  it('records on the escape hatch, with and without host.encoder', async () => {
    const { fake, device, pipeline, target } = await setup();
    const indirect = device.array(new Uint32Array([3, 1, 0, 0]));
    const geometry = { vertices, indirect };
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => {
      pipeline.draw(p.raw, RED, geometry);
      pipeline.draw(p.raw, RED, geometry, { encoder: frame.encoder });
    });
    await frame.submit();
    expect(fake.drawCalls).toEqual([
      ['drawIndirect', 0],
      ['drawIndirect', 0],
    ]);
  });

  it("records into a pass of the host's own encoder", async () => {
    const { fake, device, pipeline } = await setup();
    const indirect = device.array(new Uint32Array([3, 1, 0, 0]));
    const encoder = fake.device.createCommandEncoder();
    const own = (encoder as unknown as { beginRenderPass(): object }).beginRenderPass();
    pipeline.draw(own, RED, { vertices, indirect }, { encoder });
    await device.submit(encoder);
    expect(fake.drawCalls).toEqual([['drawIndirect', 0]]);
  });
});

describe('the WebGL2 tier resolves the record when the frame runs', () => {
  const run = async (source: string, geometry: object, fake = fakeGl()) => {
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf(source)).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const f = device.frame();
    const indirect = (geometry as { indirect: number[] }).indirect;
    f.pass({ color: [target] }, (p) =>
      p.draw(pipeline, RED, {
        ...geometry,
        indirect: device.array(new Uint32Array(indirect)),
      } as Geometry),
    );
    await f.submit();
    return fake;
  };
  const vertices = new Float32Array([...FULL, ...FULL]);

  it('draws arrays with the count, the instances and the first vertex of the record', async () => {
    const fake = await run(QUAD, { vertices, indirect: [3, 2, 1, 0] });
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,1,3,2)']);
  });

  it('draws elements from the first index of the record, as the direct draw does', async () => {
    const indices = new Uint16Array(6);
    const fake = await run(QUAD, { vertices, indices, indirect: [3, 1, 2, 0, 0] });
    expect(fake.of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_SHORT,4,1)',
    ]);
  });

  it('reads the record from the element that offset names', async () => {
    const fake = await run(QUAD, { vertices, indirect: [9, 9, 3, 1, 0, 0], offset: 2 });
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
  });

  it('draws nothing for a count of 0 or an instance count of 0', async () => {
    for (const indirect of [
      [0, 1, 0, 0],
      [3, 0, 0, 0],
    ]) {
      const fake = await run(QUAD, { vertices, indirect });
      expect(fake.of('drawArraysInstanced', 'drawElementsInstanced')).toEqual([]);
    }
  });

  it('refuses a first instance other than 0, with its valid neighbour', async () => {
    await expect(run(QUAD, { vertices, indirect: [3, 1, 0, 2] })).rejects.toThrow(
      new TypeError(
        'not supported yet on the WebGL2 tier (Rule 11.11): the record gives a first instance of 2.',
      ),
    );
    await expect(run(QUAD, { vertices, indirect: [3, 1, 0, 0] })).resolves.toBeDefined();
  });

  it('refuses a base vertex other than 0, also the bits of -1', async () => {
    const indices = new Uint16Array(6);
    await expect(run(QUAD, { vertices, indices, indirect: [3, 1, 0, 3, 0] })).rejects.toThrow(
      new TypeError(
        'not supported yet on the WebGL2 tier (Rule 11.11): the record gives a base vertex of 3.',
      ),
    );
    await expect(
      run(QUAD, { vertices, indices, indirect: [3, 1, 0, 0xffffffff, 0] }),
    ).rejects.toThrow('the record gives a base vertex of -1.');
    await expect(
      run(QUAD, { vertices, indices, indirect: [3, 1, 0, 0, 0] }),
    ).resolves.toBeDefined();
  });

  it('refuses counts past the vertex buffer or the index buffer', async () => {
    await expect(run(QUAD, { vertices, indirect: [7, 1, 0, 0] })).rejects.toThrow(
      new TypeError('the record asks for 7 vertices, and the vertex buffer has 6.'),
    );
    await expect(run(QUAD, { vertices, indirect: [3, 1, 3, 0] })).resolves.toBeDefined();
    const indices = new Uint16Array(6);
    await expect(run(QUAD, { vertices, indices, indirect: [3, 1, 5, 0, 0] })).rejects.toThrow(
      new TypeError('the record asks for 8 indices, and the index buffer has 6.'),
    );
    await expect(
      run(QUAD, { vertices, indices, indirect: [3, 1, 3, 0, 0] }),
    ).resolves.toBeDefined();
  });

  it('draws a flat input with the resolved count, without WEBGL_provoking_vertex', async () => {
    const fake = await run(FLAT, { vertices, indirect: [3, 1, 3, 0] });
    expect(fake.of('drawElementsInstanced')).toHaveLength(1);
    expect(fake.of('drawArraysInstanced')).toHaveLength(0);
    expect(fake.uploads.filter((u) => u instanceof Uint32Array).map((u) => Array.from(u))).toEqual([
      [4, 5, 3],
    ]);
  });

  it('draws a flat input with the resolved count, with WEBGL_provoking_vertex', async () => {
    const extension = {
      FIRST_VERTEX_CONVENTION_WEBGL: 1,
      LAST_VERTEX_CONVENTION_WEBGL: 2,
      provokingVertexWEBGL: () => undefined,
    };
    const fake = fakeGl({ extensions: { WEBGL_provoking_vertex: extension } });
    await run(FLAT, { vertices, indirect: [3, 1, 3, 0] }, fake);
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,3,3,1)']);
  });

  it('takes an open Buffer<number>', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf(QUAD)).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const f = device.frame();
    f.pass({ color: [target] }, (p) =>
      p.draw(pipeline, RED, { vertices, indirect: device.array([3, 1, 0, 0]) }),
    );
    await f.submit();
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
  });

  it('refuses a first vertex above the GLint', async () => {
    await expect(run(QUAD, { vertices, indirect: [3, 1, 2147483648, 0] })).rejects.toThrow(
      new TypeError(
        'not supported yet on the WebGL2 tier (Rule 11.11): firstVertex 2147483648 passes 2147483647.',
      ),
    );
  });

  it('draws what a stale host copy gets from the device when the frame runs', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf(QUAD)).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array([0, 1, 0, 0]));
    const state = residentState(indirect)!;
    const sync = vi.spyOn(state, 'sync').mockImplementation(async () => {
      (state.host as Uint32Array).set([3, 2, 1, 0]);
      state.fresh = 'host';
      return true;
    });
    state.fresh = 'device';
    const f = device.frame();
    f.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    await f.submit();
    expect(sync).toHaveBeenCalled();
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,1,3,2)']);
  });
});
