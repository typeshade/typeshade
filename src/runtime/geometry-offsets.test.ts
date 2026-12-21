import { describe, expect, expectTypeOf, it, vi } from 'bun:test';
import { ZEROED_ELEMENTS, residentState } from '../core/resident.js';
import { array } from '../runtime.js';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import { fakeGl } from '../rhi/webgl2-fake-gl.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { cpuRuntime } from './cpu.js';
import { createDevice } from './device.js';
import { checkGeometry, type Geometry } from './geometry.js';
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

const FLAT = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
interface VsOut { p: builtin<"position">; id: location<0, u32>; }
@vertex export function vs(q: location<0, vec2>, vi: builtin<"vertex_index">): VsOut {
  return { p: vec4(q, 0., 1.), id: vi };
}
@fragment export function fs(v: VsOut): vec4 { return tint.c + vec4(f32(v.id)); }
`;

const BY_INDEX = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
@vertex export function vs(vi: builtin<"vertex_index">): builtin<"position"> { return vec4(f32(vi), 0., 0., 1.); }
@fragment export function fs(): vec4 { return tint.c; }
`;

const manifestOf = (source: string, withCpu = false): Pack => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const pack = packModule(r.module, { console: false });
  if (withCpu) Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
  return pack;
};

const entry = { name: 'vs' } as never;
const FULL = [-1, -1, 3, -1, -1, 3];
const OFF = [9, 9, 9, 9, 9, 9];
const RED = { tint: { c: [1, 0, 0, 1] } };

describe('the checks of the four offsets', () => {
  const tries = (g: object, stride?: number) => () =>
    checkGeometry(entry, { count: 3, ...g } as Geometry, stride);

  it.each([
    [
      'firstVertex',
      -1,
      'geometry.firstVertex takes a whole number of 0 or more (a u32). Got number -1.',
    ],
    [
      'firstIndex',
      1.5,
      'geometry.firstIndex takes a whole number of 0 or more (a u32). Got number 1.5.',
    ],
    [
      'firstInstance',
      4294967296,
      'geometry.firstInstance takes a whole number of 0 or more (a u32). Got number 4294967296.',
    ],
    [
      'baseVertex',
      2147483648,
      'geometry.baseVertex takes a whole number from -2147483648 to 2147483647. Got number 2147483648.',
    ],
  ])('refuses a bad %s', (key, value, text) => {
    const indices = new Uint16Array(9);
    const g = key === 'firstVertex' || key === 'firstInstance' ? {} : { indices };
    expect(tries({ ...g, [key]: value })).toThrow(new TypeError(text));
  });

  it('takes the ends of both ranges', () => {
    expect(tries({ firstVertex: 4294967295, firstInstance: 4294967295 })).not.toThrow();
    const indices = new Uint16Array(3);
    expect(tries({ indices, baseVertex: -2147483648, firstIndex: 0 })).not.toThrow();
    expect(tries({ indices, baseVertex: 2147483647 })).not.toThrow();
  });

  it('refuses firstVertex with indices, and firstIndex or baseVertex without', () => {
    expect(tries({ indices: new Uint16Array(3), firstVertex: 0 })).toThrow(
      new TypeError(
        'geometry.firstVertex starts a draw without indices. An indexed draw starts with firstIndex and baseVertex.',
      ),
    );
    for (const key of ['firstIndex', 'baseVertex'])
      expect(tries({ [key]: 0 })).toThrow(
        new TypeError(
          `geometry.${key} belongs to an indexed draw. This geometry gives no indices; use firstVertex.`,
        ),
      );
  });

  it('refuses a slice that passes the end of a buffer whose length it knows', () => {
    expect(tries({ vertices: new Float32Array(7), firstVertex: 1 }, 8)).toThrow(
      new TypeError(
        'geometry.firstVertex 1 and count 3 pass the vertices, which has 3.5 vertices.',
      ),
    );
    expect(tries({ vertices: new Float32Array(12), firstVertex: 1 }, 8)).not.toThrow();
    expect(tries({ indices: new Uint16Array(5), firstIndex: 3 })).toThrow(
      new TypeError('geometry.firstIndex 3 and count 3 pass the indices, which has 5 indices.'),
    );
    expect(tries({ indices: new Uint16Array(6), firstIndex: 3 })).not.toThrow();
    const host = { buffer: {}, format: 'uint16' as const };
    expect(tries({ indices: host, firstIndex: 99 })).not.toThrow();
    expect(tries({ vertices: {}, firstVertex: 99 }, 8)).not.toThrow();
  });

  it('names count, not firstVertex, when the host wrote no first member', () => {
    expect(tries({ vertices: new Float32Array(4) }, 8)).toThrow(
      new TypeError('geometry.count 3 passes the vertices, which has 2 vertices.'),
    );
    expect(tries({ indices: new Uint16Array(2) })).toThrow(
      new TypeError('geometry.count 3 passes the indices, which has 2 indices.'),
    );
  });

  it('counts the indices of the format of a { buffer, format } typed array', () => {
    expect(
      tries({ indices: { buffer: new Uint32Array(3), format: 'uint16' as const } }),
    ).not.toThrow();
    expect(
      tries({ indices: { buffer: new Uint8Array(12), format: 'uint16' as const }, firstIndex: 8 }),
    ).toThrow(
      new TypeError('geometry.firstIndex 8 and count 3 pass the indices, which has 6 indices.'),
    );
    expect(
      tries({ indices: { buffer: new Uint8Array(12), format: 'uint32' as const }, firstIndex: 0 }),
    ).not.toThrow();
  });

  it('counts the vectors of a Buffer of vectors by its bytes', () => {
    const vectors = array(new Float32Array(8));
    residentState(vectors)!.components = 2;
    expect(tries({ vertices: vectors, count: 4 }, 8)).not.toThrow();
    expect(tries({ vertices: vectors, firstVertex: 2 }, 8)).toThrow(
      new TypeError('geometry.firstVertex 2 and count 3 pass the vertices, which has 4 vertices.'),
    );
  });

  it('reads the length of a zeroed Buffer without making its host copy', () => {
    const made = vi.spyOn(ZEROED_ELEMENTS, 'f32');
    try {
      const zeros = array(6, 'f32');
      expect(tries({ vertices: zeros }, 8)).not.toThrow();
      expect(tries({ vertices: zeros, firstVertex: 1 }, 8)).toThrow(
        new TypeError(
          'geometry.firstVertex 1 and count 3 pass the vertices, which has 3 vertices.',
        ),
      );
      expect(tries({ indices: array(2, 'u32') })).toThrow(
        new TypeError('geometry.count 3 passes the indices, which has 2 indices.'),
      );
      expect(made).not.toHaveBeenCalled();
      expect(residentState(zeros)!.host).toBeUndefined();
    } finally {
      made.mockRestore();
    }
  });

  it('keeps the sentence of a geometry with no count', () => {
    expect(() => checkGeometry(entry, {} as Geometry)).toThrow(
      '"vs": the geometry needs a whole-number count; got',
    );
  });

  it('types each member as a number, and refuses anything else', () => {
    expectTypeOf<Geometry['firstVertex']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Geometry['firstIndex']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Geometry['baseVertex']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Geometry['firstInstance']>().toEqualTypeOf<number | undefined>();
    // @ts-expect-error a string is no draw offset
    const bad: Geometry = { count: 3, firstVertex: '3' };
    expect(bad).toBeDefined();
  });
});

describe('the CPU tier draws from each offset', () => {
  const paint = async (source: string, geometry: Geometry) => {
    const rt = cpuRuntime();
    const pipeline = await rt.load(manifestOf(source, true)).render({
      targets: [{ format: 'rgba8unorm' }],
    });
    const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
    const f = rt.frame();
    f.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) => p.draw(pipeline, RED, geometry));
    await f.submit();
    const px = [...(await target.read())];
    rt.destroy();
    return px;
  };
  const filled = Array.from({ length: 4 }, () => [255, 0, 0, 255]).flat();
  const empty = Array.from({ length: 4 }, () => [0, 0, 0, 255]).flat();
  const twice = new Float32Array([...OFF, ...FULL]);

  it('starts a draw without indices at firstVertex', async () => {
    expect(await paint(QUAD, { vertices: twice, count: 3 })).toEqual(empty);
    expect(await paint(QUAD, { vertices: twice, count: 3, firstVertex: 3 })).toEqual(filled);
  });

  it('starts an indexed draw at firstIndex', async () => {
    const indices = new Uint16Array([3, 3, 3, 0, 1, 2]);
    const vertices = new Float32Array([...FULL, 9, 9]);
    expect(await paint(QUAD, { vertices, indices, count: 3 })).toEqual(empty);
    expect(await paint(QUAD, { vertices, indices, count: 3, firstIndex: 3 })).toEqual(filled);
  });

  it('adds baseVertex to each index it reads', async () => {
    const indices = new Uint16Array([0, 1, 2]);
    expect(await paint(QUAD, { vertices: twice, indices, count: 3 })).toEqual(empty);
    expect(await paint(QUAD, { vertices: twice, indices, count: 3, baseVertex: 3 })).toEqual(
      filled,
    );
  });

  it('refuses a base vertex that takes an index below 0, with the text of the WebGL2 tier', async () => {
    const indices = new Uint16Array([0, 1, 2]);
    await expect(
      paint(QUAD, { vertices: twice, indices, count: 3, baseVertex: -1 }),
    ).rejects.toThrow(new TypeError('geometry.baseVertex -1 gives the index 0 a value below 0.'));
    expect(await paint(QUAD, { vertices: twice, indices, count: 3, baseVertex: 3 })).toEqual(
      filled,
    );
  });

  it('gives instance_index the value firstInstance + j', async () => {
    const vertices = new Float32Array(FULL);
    expect(await paint(BY_INSTANCE, { vertices, count: 3 })).toEqual(empty);
    expect(await paint(BY_INSTANCE, { vertices, count: 3, firstInstance: 1 })).toEqual(filled);
  });

  it('refuses a bad offset before it records', async () => {
    await expect(paint(QUAD, { vertices: twice, count: 3, firstVertex: -1 })).rejects.toThrow(
      'geometry.firstVertex takes a whole number of 0 or more (a u32). Got number -1.',
    );
  });
});

describe('the WebGPU tier passes each offset to the pass', () => {
  const run = async (geometry: Geometry) => {
    const fake = fakeDevice();
    const device = await createDevice({ device: fake.device });
    const pipeline = await device.load(manifestOf(QUAD)).render({
      targets: [{ format: 'rgba8unorm' }],
    });
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    device.frame().pass({ color: [target] }, (p) => p.draw(pipeline, RED, geometry));
    return fake.drawCalls;
  };
  const vertices = new Float32Array([...FULL, ...FULL]);

  it('gives draw its first vertex and first instance', async () => {
    expect(await run({ vertices, count: 3 })).toEqual([['draw', 3, 1]]);
    expect(
      await run({ vertices, count: 3, instances: 2, firstVertex: 3, firstInstance: 4 }),
    ).toEqual([['draw', 3, 2, 3, 4]]);
  });

  it('gives drawIndexed its first index, base vertex and first instance', async () => {
    const indices = new Uint16Array([0, 1, 2, 0, 1, 2]);
    expect(await run({ vertices, indices, count: 3 })).toEqual([['drawIndexed', 3, 1]]);
    expect(
      await run({ vertices, indices, count: 3, firstIndex: 3, baseVertex: -2, firstInstance: 5 }),
    ).toEqual([['drawIndexed', 3, 1, 3, -2, 5]]);
  });

  it('refuses the same sentences as the other tiers', async () => {
    await expect(run({ vertices, count: 3, firstIndex: 1 })).rejects.toThrow(
      'geometry.firstIndex belongs to an indexed draw. This geometry gives no indices; use firstVertex.',
    );
  });
});

describe('the WebGL2 tier passes the offsets it has a call for', () => {
  const run = async (source: string, geometry: Geometry, options = {}, fake = fakeGl(options)) => {
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf(source)).render({
      targets: [{ format: 'rgba8unorm' }],
    });
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const f = device.frame();
    f.pass({ color: [target] }, (p) => p.draw(pipeline, RED, geometry));
    await f.submit();
    return fake;
  };
  const vertices = new Float32Array([...FULL, ...FULL]);

  it('draws arrays from firstVertex', async () => {
    const fake = await run(QUAD, { vertices, count: 3, firstVertex: 3 });
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,3,3,1)']);
  });

  it('draws elements from firstIndex, as a byte offset of the index width', async () => {
    const wide = await run(QUAD, {
      vertices,
      indices: new Uint32Array(6),
      count: 3,
      firstIndex: 3,
    });
    expect(wide.of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_INT,12,1)',
    ]);
    const narrow = await run(QUAD, {
      vertices,
      indices: new Uint16Array(6),
      count: 3,
      firstIndex: 2,
    });
    expect(narrow.of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_SHORT,4,1)',
    ]);
  });

  it('sets the first-instance uniform of a program that reads instance_index', async () => {
    const fake = await run(BY_INSTANCE, { vertices, count: 3, firstInstance: 2 });
    expect(fake.of('uniform1ui').at(-1)).toBe('uniform1ui(location:typeshade_first_instance,2)');
  });

  it('keeps the flat-input draw on the first vertex without WEBGL_provoking_vertex', async () => {
    const fake = await run(FLAT, { vertices, count: 3, firstVertex: 3 });
    expect(fake.of('drawElementsInstanced')).toHaveLength(1);
    expect(fake.of('drawArraysInstanced')).toHaveLength(0);
  });

  it('draws a rebased copy of the indices when the context has no extension', async () => {
    const indices = new Uint16Array([0, 1, 2]);
    const fake = await run(QUAD, { vertices, indices, count: 3, baseVertex: 3 });
    const rebased = fake.uploads
      .filter((u) => !(u instanceof Uint8Array))
      .map((u) => Array.from(u));
    expect(rebased).toContainEqual([3, 4, 5]);
    expect(fake.of('drawElementsInstanced')).toEqual([
      'drawElementsInstanced(TRIANGLES,3,UNSIGNED_SHORT,0,1)',
    ]);
  });

  it('calls the extension with the base vertex when the context has it', async () => {
    const calls: unknown[][] = [];
    const extension = {
      drawElementsInstancedBaseVertexBaseInstanceWEBGL: (...a: unknown[]) => calls.push(a),
    };
    const fake = fakeGl({
      extensions: { WEBGL_draw_instanced_base_vertex_base_instance: extension },
    });
    await run(
      QUAD,
      { vertices, indices: new Uint16Array(6), count: 3, firstIndex: 2, baseVertex: -3 },
      {},
      fake,
    );
    expect(calls).toEqual([
      [fake.constant('TRIANGLES'), 3, fake.constant('UNSIGNED_SHORT'), 4, 1, -3, 0],
    ]);
    expect(fake.of('drawElementsInstanced')).toEqual([]);
  });

  it('refuses a base vertex that takes an index below 0 when the frame runs', async () => {
    await expect(
      run(QUAD, { vertices, indices: new Uint16Array([0, 1, 2]), count: 3, baseVertex: -1 }),
    ).rejects.toThrow(new TypeError('geometry.baseVertex -1 gives the index 0 a value below 0.'));
  });

  it('reads the offsets that draw() copied, not the live object', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf(QUAD)).render({
      targets: [{ format: 'rgba8unorm' }],
    });
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const geometry: { count: number; vertices: Float32Array; firstVertex: number } = {
      count: 3,
      vertices,
      firstVertex: 0,
    };
    const f = device.frame();
    f.pass({ color: [target] }, (p) => {
      p.draw(pipeline, RED, geometry);
      geometry.firstVertex = 3;
      p.draw(pipeline, RED, geometry);
      geometry.firstVertex = 99999;
      geometry.count = 7;
    });
    await f.submit();
    expect(fake.of('drawArraysInstanced')).toEqual([
      'drawArraysInstanced(TRIANGLES,0,3,1)',
      'drawArraysInstanced(TRIANGLES,3,3,1)',
    ]);
  });

  it('refuses a first vertex above the GLint at draw()', async () => {
    const text =
      'not supported yet on the WebGL2 tier (Rule 11.11): firstVertex 2147483648 passes 2147483647.';
    await expect(run(BY_INDEX, { count: 3, firstVertex: 2147483648 })).rejects.toThrow(text);
    const holder = globalThis as unknown as { WebGLBuffer?: unknown };
    const before = holder.WebGLBuffer;
    holder.WebGLBuffer = class {};
    try {
      const host = new (holder.WebGLBuffer as new () => object)();
      await expect(
        run(QUAD, { vertices: host, count: 3, firstVertex: 2147483648 }),
      ).rejects.toThrow(text);
      const edge = await run(QUAD, { vertices: host, count: 3, firstVertex: 2147483647 });
      expect(edge.of('drawArraysInstanced')).toHaveLength(1);
    } finally {
      holder.WebGLBuffer = before;
    }
  });

  it('refuses a bad offset before it records', async () => {
    await expect(run(QUAD, { vertices, count: 3, firstInstance: 1.5 })).rejects.toThrow(
      'geometry.firstInstance takes a whole number of 0 or more (a u32). Got number 1.5.',
    );
  });
});
