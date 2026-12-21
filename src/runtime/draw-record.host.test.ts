// Verifies: Rule 11.11.

import { describe, expect, it, vi } from 'bun:test';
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

const BY_INSTANCE = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
@vertex export function vs(q: location<0, vec2>, i: builtin<"instance_index">): builtin<"position"> {
  return vec4(q + vec2(5. - 5. * f32(i), 0.), 0., 1.);
}
@fragment export function fs(): vec4 { return tint.c; }
`;

const BY_INDEX = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
@vertex export function vs(vi: builtin<"vertex_index">): builtin<"position"> { return vec4(f32(vi), 0., 0., 1.); }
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
  const paint = async (geometry: Geometry, source = QUAD) => {
    const rt = cpuRuntime();
    const pipeline = await rt.load(manifestOf(source, true)).render(TARGETS);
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

  it('equals the direct draw with a first instance, and with the instance index it gives', async () => {
    const vertices = new Float32Array(FULL);
    const direct = await paint({ vertices, count: 3, firstInstance: 1 }, BY_INSTANCE);
    expect(direct).toEqual(filled);
    expect(await paint({ vertices, indirect: record(3, 1, 0, 1) }, BY_INSTANCE)).toEqual(direct);
    expect(await paint({ vertices, indirect: record(3, 1, 0, 0) }, BY_INSTANCE)).toEqual(empty);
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
    f.pass({ color: [target] }, (p) => p.draw(pipeline, RED, withRecord(device, geometry)));
    await f.submit();
    return fake;
  };
  const withRecord = (
    device: { array(data: Uint32Array): unknown },
    geometry: object,
  ): Geometry => {
    const indirect = (geometry as { indirect?: number[] }).indirect;
    if (indirect === undefined) return geometry as Geometry;
    return { ...geometry, indirect: device.array(new Uint32Array(indirect)) } as Geometry;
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

  it('draws a count of 0 or an instance count of 0 as the direct draw does', async () => {
    for (const [indirect, direct] of [
      [[0, 1, 0, 0], { count: 0 }],
      [[3, 0, 0, 0], { count: 3, instances: 0 }],
    ] as const) {
      const fake = await run(QUAD, { vertices, indirect });
      const plain = await run(QUAD, { vertices, ...direct });
      expect(fake.of('drawArraysInstanced', 'drawElementsInstanced')).toEqual(
        plain.of('drawArraysInstanced', 'drawElementsInstanced'),
      );
    }
  });

  it('refuses a first vertex above the GLint for a count of 0, as the direct draw does', async () => {
    const text =
      'not supported yet on the WebGL2 tier (Rule 11.11): firstVertex 2147483648 passes 2147483647.';
    await expect(run(BY_INDEX, { count: 0, firstVertex: 2147483648 })).rejects.toThrow(text);
    await expect(run(BY_INDEX, { indirect: [0, 1, 2147483648, 0] })).rejects.toThrow(
      new TypeError(text),
    );
  });

  it('sets the first-instance uniform the direct draw sets', async () => {
    const direct = await run(BY_INSTANCE, { vertices, count: 3, firstInstance: 2 });
    const fake = await run(BY_INSTANCE, { vertices, indirect: [3, 1, 0, 2] });
    expect(fake.of('uniform1ui').at(-1)).toBe('uniform1ui(location:typeshade_first_instance,2)');
    expect(fake.of('uniform1ui')).toEqual(direct.of('uniform1ui'));
    expect(fake.of('drawArraysInstanced')).toEqual(direct.of('drawArraysInstanced'));
    const indexed = await run(BY_INSTANCE, {
      vertices,
      indices: new Uint16Array(6),
      indirect: [3, 1, 0, 0, 5],
    });
    expect(indexed.of('uniform1ui').at(-1)).toBe('uniform1ui(location:typeshade_first_instance,5)');
  });

  it('draws a rebased copy of the indices for a base vertex, as the direct draw does', async () => {
    const indices = new Uint16Array([0, 1, 2]);
    const rebased = (fake: ReturnType<typeof fakeGl>) =>
      fake.uploads.filter((u) => !(u instanceof Uint8Array)).map((u) => Array.from(u));
    const direct = await run(QUAD, { vertices, indices, count: 3, baseVertex: 3 });
    const fake = await run(QUAD, { vertices, indices, indirect: [3, 1, 0, 3, 0] });
    expect(rebased(fake)).toContainEqual([3, 4, 5]);
    expect(rebased(fake)).toEqual(rebased(direct));
    expect(fake.of('drawElementsInstanced')).toEqual(direct.of('drawElementsInstanced'));
  });

  it('calls the extension with the base vertex, and sets the first instance by the uniform, as the direct draw does', async () => {
    const withExtension = () => {
      const calls: unknown[][] = [];
      const extension = {
        drawElementsInstancedBaseVertexBaseInstanceWEBGL: (...a: unknown[]) => calls.push(a),
      };
      const fake = fakeGl({
        extensions: { WEBGL_draw_instanced_base_vertex_base_instance: extension },
      });
      return { calls, fake };
    };
    const indices = new Uint16Array(6);
    const direct = withExtension();
    await run(
      QUAD,
      { vertices, indices, count: 3, firstIndex: 2, baseVertex: -3, firstInstance: 4 },
      direct.fake,
    );
    const recorded = withExtension();
    await run(QUAD, { vertices, indices, indirect: [3, 1, 2, 0xfffffffd, 4] }, recorded.fake);
    expect(recorded.calls).toEqual(direct.calls);
    expect(recorded.calls).toEqual([
      [
        recorded.fake.constant('TRIANGLES'),
        3,
        recorded.fake.constant('UNSIGNED_SHORT'),
        4,
        1,
        -3,
        0,
      ],
    ]);
    expect(recorded.fake.of('drawElementsInstanced')).toEqual([]);
  });

  it('refuses a base vertex that takes an index below 0, as the direct draw does', async () => {
    const indices = new Uint16Array([0, 1, 2]);
    await expect(run(QUAD, { vertices, indices, count: 3, baseVertex: -1 })).rejects.toThrow(
      'geometry.baseVertex -1 gives the index 0 a value below 0.',
    );
    await expect(
      run(QUAD, { vertices, indices, indirect: [3, 1, 0, 0xffffffff, 0] }),
    ).rejects.toThrow(new TypeError('geometry.baseVertex -1 gives the index 0 a value below 0.'));
    await expect(
      run(QUAD, { vertices, indices, indirect: [3, 1, 0, 3, 0] }),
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
