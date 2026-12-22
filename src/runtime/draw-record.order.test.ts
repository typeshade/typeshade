// Verifies: Rule 11.11.

import { describe, expect, it } from 'bun:test';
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
import type { RenderPipeline } from './program.js';
import type { RenderPass } from './runtime.js';
import { fakeDevice } from './testing/fake-device.js';

const QUAD = `"use typeshade";
class Tint { c: vec4; }
declare const tint: uniform<Tint>;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> { return vec4(q, 0., 1.); }
@fragment export function fs(): vec4 { return tint.c; }
`;

const manifestOf = (withCpu = false): Pack => {
  const r = compile(QUAD);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const pack = packModule(r.module, { console: false });
  if (withCpu) Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(QUAD) });
  return pack;
};

const vertices = new Float32Array([-1, -1, 3, -1, -1, 3]);
const RED = { tint: { c: [1, 0, 0, 1] } };
const TARGETS = { targets: [{ format: 'rgba8unorm' }] };
const BEFORE = [0, 1, 0, 0];
const AFTER = [3, 1, 0, 0];

describe('a host set() of the record between draw() and submit() on each tier (change 0185, OD-15)', () => {
  it('is not seen by the draw on WebGPU: the device holds the record as draw() uploaded it', async () => {
    const fake = fakeDevice();
    const device = await createDevice({ device: fake.device });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array(BEFORE));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    indirect.set(AFTER);
    await frame.submit();
    const gpu = residentState(indirect)!.gpu!.buffer as unknown as { bytes: ArrayBuffer };
    expect(fake.drawCalls).toEqual([['drawIndirect', 0]]);
    expect(Array.from(new Uint32Array(gpu.bytes, 0, 4))).toEqual(BEFORE);
  });

  it('is not seen by the draw on the CPU tier: the pixels stay as cleared', async () => {
    const rt = cpuRuntime();
    try {
      const pipeline = await rt.load(manifestOf(true)).render(TARGETS);
      const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
      const indirect = array(new Uint32Array(BEFORE));
      const frame = rt.frame();
      frame.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) =>
        p.draw(pipeline, RED, { vertices, indirect }),
      );
      indirect.set(AFTER);
      await frame.submit();
      const cleared = Array.from({ length: 4 }, () => [0, 0, 0, 255]).flat();
      expect([...(await target.read())]).toEqual(cleared);
    } finally {
      rt.destroy();
    }
  });

  it('is not seen by the draw on WebGL2: the draw reads the host copy as of draw()', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array(BEFORE));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    indirect.set(AFTER);
    await frame.submit();
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,0,0,1)']);
  });
});

describe('a host set() of the record between two draws on each tier (change 0185, V19, OD-15)', () => {
  const DRAWS = [3, 1, 0, 0];
  const NOTHING = [0, 1, 0, 0];
  const twice = (p: RenderPass, pipeline: RenderPipeline, indirect: object, set: () => void) => {
    p.draw(pipeline, RED, { vertices, indirect: indirect as never });
    set();
    p.draw(pipeline, RED, { vertices, indirect: indirect as never });
  };

  it('shows the later copy to both draws on WebGPU', async () => {
    const fake = fakeDevice();
    const device = await createDevice({ device: fake.device });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array(DRAWS));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) =>
      twice(p, pipeline, indirect, () => indirect.set(NOTHING)),
    );
    await frame.submit();
    const gpu = residentState(indirect)!.gpu!.buffer as unknown as { bytes: ArrayBuffer };
    expect(fake.drawCalls).toEqual([
      ['drawIndirect', 0],
      ['drawIndirect', 0],
    ]);
    expect(Array.from(new Uint32Array(gpu.bytes, 0, 4))).toEqual(NOTHING);
  });

  it('shows the later copy to both draws on WebGL2', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array(DRAWS));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) =>
      twice(p, pipeline, indirect, () => indirect.set(NOTHING)),
    );
    await frame.submit();
    expect(fake.of('drawArraysInstanced')).toEqual([
      'drawArraysInstanced(TRIANGLES,0,0,1)',
      'drawArraysInstanced(TRIANGLES,0,0,1)',
    ]);
  });

  it('shows the later copy to both draws on the CPU tier: the pixels stay as cleared', async () => {
    const rt = cpuRuntime();
    try {
      const pipeline = await rt.load(manifestOf(true)).render(TARGETS);
      const target = rt.texture({ size: [2, 2], format: 'rgba8unorm' });
      const indirect = array(new Uint32Array(DRAWS));
      const frame = rt.frame();
      frame.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) =>
        twice(p, pipeline, indirect, () => indirect.set(NOTHING)),
      );
      await frame.submit();
      const cleared = Array.from({ length: 4 }, () => [0, 0, 0, 255]).flat();
      expect([...(await target.read())]).toEqual(cleared);
    } finally {
      rt.destroy();
    }
  });

  it('keeps the copy of a submitted frame when a later frame draws the record on WebGL2', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array(DRAWS));
    const first = device.frame();
    first.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    indirect.set(NOTHING);
    const done = first.submit();
    const second = device.frame();
    second.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    await done;
    await second.submit();
    expect(fake.of('drawArraysInstanced')).toEqual([
      'drawArraysInstanced(TRIANGLES,0,3,1)',
      'drawArraysInstanced(TRIANGLES,0,0,1)',
    ]);
  });
});

const floatsUploaded = (uploads: ArrayLike<number>[]): number[][] =>
  uploads
    .filter((u): u is Uint8Array => u instanceof Uint8Array && u.byteLength === 24)
    .map((u) => Array.from(new Float32Array(u.buffer, u.byteOffset, 6)));

describe('a host set() of the vertices between draw() and submit() on WebGPU and WebGL2 (OD-15)', () => {
  const draw = (p: RenderPass, pipeline: RenderPipeline, buffer: object) =>
    p.draw(pipeline, RED, { count: 3, vertices: buffer as never });
  const moved = new Float32Array(6);

  it('is not seen by the draw on WebGPU: the device holds the vertices as draw() uploaded them', async () => {
    const fake = fakeDevice();
    const device = await createDevice({ device: fake.device });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const buffer = device.array(new Float32Array(vertices));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => draw(p, pipeline, buffer));
    buffer.set(moved);
    await frame.submit();
    const gpu = residentState(buffer)!.gpu!.buffer as unknown as { bytes: ArrayBuffer };
    expect(Array.from(new Float32Array(gpu.bytes, 0, 6))).toEqual(Array.from(vertices));
  });

  it('is not seen by the draw on WebGL2: the vertex buffer holds the host copy as of draw()', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const buffer = device.array(new Float32Array(vertices));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => draw(p, pipeline, buffer));
    buffer.set(moved);
    await frame.submit();
    const floats = floatsUploaded(fake.uploads);
    expect(floats).toContainEqual(Array.from(vertices));
    expect(floats).not.toContainEqual(Array.from(moved));
  });

  it('is seen by the draw on WebGL2 when the host writes before draw()', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const buffer = device.array(new Float32Array(vertices));
    buffer.set(moved);
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => draw(p, pipeline, buffer));
    await frame.submit();
    const floats = floatsUploaded(fake.uploads);
    expect(floats).toContainEqual(Array.from(moved));
  });
});

describe('a record with a first instance other than 0 on WebGPU, with and without indirect-first-instance (change 0185)', () => {
  const drawn = async (features: string[]) => {
    const fake = fakeDevice(features);
    const device = await createDevice({ device: fake.device });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array([3, 1, 0, 1]));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    await frame.submit();
    const gpu = residentState(indirect)!.gpu!.buffer as unknown as { bytes: ArrayBuffer };
    return { calls: fake.drawCalls, record: Array.from(new Uint32Array(gpu.bytes, 0, 4)) };
  };

  it('gives the device the same call and the same record in both cases: the divergence is the device', async () => {
    const without = await drawn([]);
    const withFeature = await drawn(['indirect-first-instance']);
    expect(without.calls).toEqual([['drawIndirect', 0]]);
    expect(without.record).toEqual([3, 1, 0, 1]);
    expect(withFeature).toEqual(without);
  });
});

const STORAGE = `"use typeshade";
interface VsOut { p: builtin<"position">; }
interface Color { c: location<0, vec4>; }
declare const ids: storage<array<u32>>;
@vertex export function vs(vi: builtin<"vertex_index">): VsOut { return { p: vec4(f32(ids[vi]), 0., 0., 1.) }; }
@fragment export function fs(v: VsOut): Color { return { c: vec4(1., 0., 0., 1.) }; }
`;

describe('a host set() of a storage Buffer between draw() and submit() on WebGL2 (OD-15)', () => {
  const textureWrites = (fake: ReturnType<typeof fakeGl>): string =>
    fake.of('texImage2D', 'texSubImage2D').join('\n');

  it('is not seen by the draw: the data texture holds the host copy as of draw()', async () => {
    const r = compile(STORAGE);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device
      .load(packModule(r.module, { console: false }))
      .render({ vertex: 'vs', fragment: 'fs' });
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const ids = device.array(new Uint32Array([1, 2, 3]));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, { ids }, { count: 3 }));
    ids.set(new Uint32Array([7, 8, 9]));
    await frame.submit();
    expect(textureWrites(fake)).toContain('[1,2,3]');
    expect(textureWrites(fake)).not.toContain('[7,8,9]');
  });
});

describe('the device buffers that WebGL2 draws take when draw() records (OD-15)', () => {
  const MORE = new Float32Array(12);
  const setup = async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    return { fake, device, pipeline, target };
  };
  const boundAfterDelete = (calls: readonly string[]): string[] => {
    const deleted = new Set<string>();
    const bad: string[] = [];
    for (const c of calls) {
      const del = /^deleteBuffer\((.+)\)$/.exec(c);
      if (del !== null) deleted.add(del[1]!);
      const bind = /^bindBuffer\([A-Z_]+,(buffer\d+)\)$/.exec(c);
      if (bind !== null && deleted.has(bind[1]!)) bad.push(c);
    }
    return bad;
  };

  it('keeps the buffer of an earlier draw when a later set() changes the length', async () => {
    const { fake, device, pipeline, target } = await setup();
    const buffer = device.array(new Float32Array(vertices));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => {
      p.draw(pipeline, RED, { count: 3, vertices: buffer });
      buffer.set(MORE);
      p.draw(pipeline, RED, { count: 3, vertices: buffer });
    });
    await frame.submit();
    expect(boundAfterDelete(fake.calls)).toEqual([]);
    expect(fake.of('drawArraysInstanced')).toHaveLength(2);
  });

  it('shares the device buffer of a Buffer between two frames, as WebGPU does', async () => {
    const { fake, device, pipeline, target } = await setup();
    const buffer = device.array(new Float32Array(vertices));
    const first = device.frame();
    first.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { count: 3, vertices: buffer }));
    const next = new Float32Array([5, 5, 5, 5, 5, 5]);
    buffer.set(next);
    const second = device.frame();
    second.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { count: 3, vertices: buffer }));
    await first.submit();
    await second.submit();
    const floats = floatsUploaded(fake.uploads);
    expect(floats).toContainEqual(Array.from(next));
    expect(floats).not.toContainEqual(Array.from(vertices));
  });

  it('destroys the replaced buffer when the draw that recorded it was skipped by a sample mask', async () => {
    const { fake, device, target } = await setup();
    const masked = await device
      .load(manifestOf())
      .render({ ...TARGETS, multisample: { mask: 0 } } as never);
    const buffer = device.array(new Float32Array(vertices));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => {
      p.draw(masked, RED, { count: 3, vertices: buffer });
      buffer.set(MORE);
      p.draw(masked, RED, { count: 3, vertices: buffer });
    });
    await frame.submit();
    expect(fake.of('deleteBuffer')).toHaveLength(1);
  });

  it('destroys the replaced buffer when a draw is refused after the buffer was taken', async () => {
    const deletions = async (refused: boolean) => {
      const { fake, device, pipeline, target } = await setup();
      const buffer = device.array(new Float32Array(vertices));
      const indices = { buffer: 'not a buffer', format: 'uint32' } as never;
      const frame = device.frame();
      frame.pass({ color: [target] }, (p) => {
        if (refused)
          expect(() => p.draw(pipeline, RED, { count: 3, vertices: buffer, indices })).toThrow();
        else p.draw(pipeline, RED, { count: 3, vertices: buffer });
        buffer.set(MORE);
        p.draw(pipeline, RED, { count: 3, vertices: buffer });
      });
      await frame.submit();
      return fake.of('deleteBuffer').length;
    };
    expect(await deletions(true)).toBe((await deletions(false)) - 1);
  });

  it('takes the indices as draw() recorded them', async () => {
    const { fake, device, pipeline, target } = await setup();
    const indices = device.array(new Uint32Array([0, 1, 2]));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { count: 3, vertices, indices }));
    indices.set(new Uint32Array([2, 2, 2]));
    await frame.submit();
    const words = fake.uploads
      .filter((u): u is Uint8Array => u instanceof Uint8Array && u.byteLength === 12)
      .map((u) => Array.from(new Uint32Array(u.buffer, u.byteOffset, 3)));
    expect(words).toContainEqual([0, 1, 2]);
    expect(words).not.toContainEqual([2, 2, 2]);
  });
});

const UNIFORM = `"use typeshade";
declare const tint: uniform<vec4>;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> { return vec4(q, 0., 1.); }
@fragment export function fs(): vec4 { return tint; }
`;

describe('a host set() of a uniform Buffer between draw() and submit() on WebGL2 (OD-15)', () => {
  it('is not seen by the draw: the uniform buffer holds the host copy as of draw()', async () => {
    const r = compile(UNIFORM);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(packModule(r.module, { console: false })).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const tint = device.array(new Float32Array([1, 0, 0, 1]));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, { tint }, { count: 3, vertices }));
    tint.set(new Float32Array([9, 9, 9, 9]));
    await frame.submit();
    const words = fake.uploads
      .filter((u): u is Uint8Array => u instanceof Uint8Array)
      .map((u) => Array.from(new Float32Array(u.buffer, u.byteOffset, 4)));
    expect(words).toContainEqual([1, 0, 0, 1]);
    expect(words).not.toContainEqual([9, 9, 9, 9]);
  });
});

describe('the length that an indirect record is checked against on WebGL2 (OD-15)', () => {
  it('follows a vertex Buffer that a call of the frame writes before the pass runs', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const buffer = device.array(new Float32Array(vertices));
    const indirect = device.array(new Uint32Array([6, 1, 0, 0]));
    const frame = device.frame() as unknown as {
      record(run: () => void, written: object[]): void;
      pass: (t: object, r: (p: RenderPass) => void) => void;
      submit(): Promise<unknown>;
    };
    frame.record(() => {
      residentState(buffer)!.host = new Float32Array(12);
    }, [residentState(buffer)!]);
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices: buffer, indirect }));
    await frame.submit();
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,0,6,1)']);
  });

  it('is the length when draw() recorded, for a vertex Buffer that only the host writes', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const buffer = device.array(new Float32Array(vertices));
    const indirect = device.array(new Uint32Array([6, 1, 0, 0]));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices: buffer, indirect }));
    buffer.set(new Float32Array(12));
    await expect(frame.submit()).rejects.toThrow('the record asks for 6 vertices');
  });

  const lengths = async (words: number[], first: number, second: number, onIndices: boolean) => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const buffer = onIndices
      ? device.array(new Uint32Array(first))
      : device.array(new Float32Array(first));
    const indirect = device.array(new Uint32Array(words));
    const frame = device.frame();
    const geometry = onIndices
      ? { vertices: new Float32Array(12), indices: buffer, indirect }
      : { vertices: buffer, indirect };
    frame.pass({ color: [target] }, (p) => {
      p.draw(pipeline, RED, geometry as never);
      buffer.set((onIndices ? new Uint32Array(second) : new Float32Array(second)) as never);
      p.draw(pipeline, RED, { ...geometry, indirect: undefined, count: 1 } as never);
    });
    return { fake, done: frame.submit() };
  };

  it('is the length of the vertex buffer that the pass binds when a later draw shrinks it', async () => {
    const { done } = await lengths([6, 1, 0, 0], 12, 2, false);
    await expect(done).rejects.toThrow(
      'the record asks for 6 vertices, and the vertex buffer has 1.',
    );
  });

  it('is the length of the vertex buffer that the pass binds when a later draw grows it', async () => {
    const { fake, done } = await lengths([6, 1, 0, 0], 6, 12, false);
    await done;
    expect(fake.of('drawArraysInstanced')).toContain('drawArraysInstanced(TRIANGLES,0,6,1)');
  });

  it('is the length of the index buffer that the pass binds when a later draw shrinks it', async () => {
    const { done } = await lengths([6, 1, 0, 0, 0], 6, 2, true);
    await expect(done).rejects.toThrow(
      'the record asks for 6 indices, and the index buffer has 2.',
    );
  });

  it('is the length of the index buffer that the pass binds when a later draw grows it', async () => {
    const { fake, done } = await lengths([6, 1, 0, 0, 0], 3, 12, true);
    await done;
    expect(fake.of('drawElementsInstanced')[0]).toContain('TRIANGLES,6,');
  });
});
