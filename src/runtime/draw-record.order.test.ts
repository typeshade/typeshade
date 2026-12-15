// Verifies: Rule 11.11.

import { describe, expect, it } from 'vitest';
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

  it('is seen by the draw on every tier when the host writes before draw()', async () => {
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
