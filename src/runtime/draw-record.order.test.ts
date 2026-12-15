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

describe('a host set() between draw() and submit() on each tier (change 0185, OD-13)', () => {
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

  it('is seen by the draw on WebGL2: the host copy is read when the pass runs', async () => {
    const fake = fakeGl();
    const device = await createDevice({ device: fake.gl });
    const pipeline = await device.load(manifestOf()).render(TARGETS);
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    const indirect = device.array(new Uint32Array(BEFORE));
    const frame = device.frame();
    frame.pass({ color: [target] }, (p) => p.draw(pipeline, RED, { vertices, indirect }));
    indirect.set(AFTER);
    await frame.submit();
    expect(fake.of('drawArraysInstanced')).toEqual(['drawArraysInstanced(TRIANGLES,0,3,1)']);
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
