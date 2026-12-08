import { describe, expect, it } from 'vitest';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import { bothTake } from '../testing/both-halves.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import type { RhiBuffer } from '../rhi/rhi.js';
import type { Pack } from '../core/manifest-types.js';
import { cpuRuntime } from './cpu.js';
import { createRuntime, type RuntimeImpl } from './runtime.js';
import { poolDevice } from './program/testing/pool-device.js';

const SCALE = `"use typeshade";
class Params {
  scale: f32;
}
declare const params: uniform<Params>;
declare const xs: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
@compute([4, 1, 1]) export function scale(g: builtin<"global_invocation_id">): void {
  out[g.x] = xs[g.x] * params.scale;
}
`;

function manifestWithCpu(source: string): Pack {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const pack = packModule(r.module);
  Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
  return pack;
}

const XS = Float32Array.from([1, 1, 1, 1]);
const shared = <T>(a: readonly T[], b: readonly T[]): T[] => a.filter((x) => b.includes(x));

describe('two host encoders on one runtime', () => {
  it('keep their own uniform when another encoder is submitted between', async () => {
    const rt = cpuRuntime() as unknown as RuntimeImpl;
    const pipeline = await rt.load(manifestWithCpu(SCALE)).compute('scale');
    const outOf = () => rt.rhi.createBuffer({ size: 16, usage: ['storage', 'copy-src'] });
    const record = (scale: number, out: RhiBuffer) => {
      const encoder = rt.rhi.createCommandEncoder();
      pipeline.dispatch(encoder, { params: { scale }, xs: XS, out }, 1);
      return encoder;
    };
    const read = async (out: RhiBuffer) => {
      const back = rt.rhi.createBuffer({ size: 16, usage: ['map-read', 'copy-dst'] });
      const encoder = rt.rhi.createCommandEncoder();
      encoder.copyBufferToBuffer(out, 0, back, 0, 16);
      await rt.rhi.submit([encoder]);
      return [...new Float32Array(await rt.rhi.readBuffer(back))];
    };
    const [outA, outB, outC] = [outOf(), outOf(), outOf()];
    const b = record(10, outB);
    const a = record(1, outA);
    await rt.submit(a);
    const c = record(100, outC);
    await rt.submit(b, c);
    expect(await read(outB)).toEqual([10, 10, 10, 10]);
    expect(await read(outC)).toEqual([100, 100, 100, 100]);
    rt.destroy();
  });
});

describe('two host passes on one runtime', () => {
  it('keep their own uniform when another encoder is submitted between', async () => {
    const rt = cpuRuntime() as unknown as RuntimeImpl;
    const pipeline = await rt.load(manifestWithCpu(SCALE)).compute('scale');
    const outOf = () => rt.rhi.createBuffer({ size: 16, usage: ['storage', 'copy-src'] });
    const record = (scale: number, out: RhiBuffer) => {
      const encoder = rt.rhi.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pipeline.dispatch(pass, { params: { scale }, xs: XS, out }, 1, { encoder });
      pass.end();
      return encoder;
    };
    const read = async (out: RhiBuffer) => {
      const back = rt.rhi.createBuffer({ size: 16, usage: ['map-read', 'copy-dst'] });
      const encoder = rt.rhi.createCommandEncoder();
      encoder.copyBufferToBuffer(out, 0, back, 0, 16);
      await rt.rhi.submit([encoder]);
      return [...new Float32Array(await rt.rhi.readBuffer(back))];
    };
    const [outA, outB, outC] = [outOf(), outOf(), outOf()];
    const b = record(10, outB);
    const a = record(1, outA);
    await rt.submit(a);
    const c = record(100, outC);
    await rt.submit(b, c);
    expect(await read(outB)).toEqual([10, 10, 10, 10]);
    expect(await read(outC)).toEqual([100, 100, 100, 100]);
    rt.destroy();
  });
});

const COMPUTE = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  xs[gid.x] = 1.0;
}
`;

async function onFake() {
  const fake = poolDevice();
  const rt = await createRuntime({ device: fake.device });
  const manifest = packModule(bothTake(COMPUTE, { fileName: 'host.shade.ts' }).result.module!);
  const pipeline = await rt.load(manifest).compute('main');
  const bindings = () => ({ xs: new Float32Array(4) });
  return { fake, rt, pipeline, bindings };
}

describe('the pooled buffers of a host encoder', () => {
  it('are not written again by another encoder before the first is submitted', async () => {
    const { fake, rt, pipeline, bindings } = await onFake();
    const b = fake.device.createCommandEncoder();
    const ofB = fake.writtenBy(() => pipeline.dispatch(b, bindings(), 1));
    const a = fake.device.createCommandEncoder();
    pipeline.dispatch(a, bindings(), 1);
    await rt.submit(a);
    const c = fake.device.createCommandEncoder();
    const ofC = fake.writtenBy(() => pipeline.dispatch(c, bindings(), 1));
    expect(ofB).toHaveLength(1);
    expect(shared(ofC, ofB)).toEqual([]);
    await rt.submit(b, c);
    const made = fake.made.length;
    const d = fake.device.createCommandEncoder();
    pipeline.dispatch(d, bindings(), 1);
    await rt.submit(d);
    expect(fake.made).toHaveLength(made);
  });

  it('are not handed out again by a frame submitted while the encoder is open', async () => {
    const { fake, rt, pipeline, bindings } = await onFake();
    const b = fake.device.createCommandEncoder();
    const ofB = fake.writtenBy(() => pipeline.dispatch(b, bindings(), 1));
    const other = rt.frame();
    other.dispatch(pipeline, bindings(), 1);
    await other.submit();
    const c = fake.device.createCommandEncoder();
    const ofC = fake.writtenBy(() => pipeline.dispatch(c, bindings(), 1));
    expect(shared(ofC, ofB)).toEqual([]);
    await rt.submit(b, c);
  });
});
