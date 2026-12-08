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

const LOGS = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  console.log("i", gid.x);
  xs[gid.x] = 1.0;
}
`;

const DRAW = `"use typeshade";
declare const tint: uniform<vec4<f32>>;
@vertex export function vs(vid: builtin<"vertex_index">): { position: builtin<"position"> } {
  return { position: vec4<f32>(f32(vid), 0.0, 0.0, 1.0) };
}
@fragment export function fs(): { color: location<0, vec4<f32>> } {
  return { color: tint };
}
`;

const SECOND_ENCODER = 'was given a different encoder for this GPUComputePassEncoder than before';

describe('a host pass names the encoder that began it', () => {
  it('keeps the uniform of a pass until its own encoder is submitted', async () => {
    const { fake, rt, pipeline, bindings } = await onFake();
    const b = fake.device.createCommandEncoder();
    const passB = b.beginComputePass();
    const ofB = fake.writtenBy(() => pipeline.dispatch(passB, bindings(), 1, { encoder: b }));
    passB.end();
    const a = fake.device.createCommandEncoder();
    const passA = a.beginComputePass();
    pipeline.dispatch(passA, bindings(), 1, { encoder: a });
    passA.end();
    await rt.submit(a);
    const c = fake.device.createCommandEncoder();
    const passC = c.beginComputePass();
    const ofC = fake.writtenBy(() => pipeline.dispatch(passC, bindings(), 1, { encoder: c }));
    passC.end();
    expect(ofB).toHaveLength(1);
    expect(shared(ofC, ofB)).toEqual([]);
    await rt.submit(b, c);
    const made = fake.made.length;
    const d = fake.device.createCommandEncoder();
    const passD = d.beginComputePass();
    pipeline.dispatch(passD, bindings(), 1, { encoder: d });
    passD.end();
    await rt.submit(d);
    expect(fake.made).toHaveLength(made);
  });

  it('reports the console rows of a pass at the submit of its own encoder', async () => {
    const fake = poolDevice();
    const rt = await createRuntime({ device: fake.device, console: () => undefined });
    const manifest = packModule(bothTake(LOGS, { fileName: 'logs.shade.ts' }).result.module!);
    const pipeline = await rt.load(manifest, { console: true }).compute('main');
    const record = (encoder: ReturnType<typeof fake.device.createCommandEncoder>) => {
      const pass = encoder.beginComputePass();
      pipeline.dispatch(pass, { xs: new Float32Array(4) }, 1, { encoder });
      pass.end();
    };
    const b = fake.device.createCommandEncoder();
    record(b);
    const a = fake.device.createCommandEncoder();
    record(a);
    expect((await rt.submit(a)).console).toEqual([{ entry: 'main', lines: 0, dropped: 0 }]);
    expect((await rt.submit(b)).console).toEqual([{ entry: 'main', lines: 0, dropped: 0 }]);
  });

  it('accepts the frame of a pass, and records a pass of a frame with no encoder', async () => {
    const { fake, rt, pipeline, bindings } = await onFake();
    const frame = rt.frame();
    const pass = (frame.encoder as GPUCommandEncoder).beginComputePass();
    expect(() => pipeline.dispatch(pass, bindings(), 1, { encoder: frame as never })).not.toThrow();
    pass.end();
    const again = (frame.encoder as GPUCommandEncoder).beginComputePass();
    expect(() => pipeline.dispatch(again, bindings(), 1, { encoder: frame.encoder })).not.toThrow();
    again.end();
    await frame.submit();
    expect(fake.openScopes()).toBe(0);
  });

  it('refuses a pass with no encoder, and leaves no buffer or console row', async () => {
    const { fake, rt, pipeline, bindings } = await onFake();
    const encoder = fake.device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    const made = fake.made.length;
    expect(() => pipeline.dispatch(pass, bindings(), 1)).toThrow(
      'dispatch() into a GPUComputePassEncoder needs the encoder that began the pass: write dispatch(pass, bindings, workgroups, { encoder }).',
    );
    expect(() => pipeline.dispatch(pass, bindings(), 1, {} as never)).toThrow(
      'needs the encoder that began the pass',
    );
    expect(() => pipeline.dispatch(pass, bindings(), 1, { encoder: {} })).toThrow(
      'needs the encoder that began the pass',
    );
    expect(fake.made).toHaveLength(made);
    await rt.submit(encoder);
  });

  it('refuses a draw into a pass with no encoder', async () => {
    const fake = poolDevice();
    const rt = await createRuntime({ device: fake.device });
    const draw = await rt
      .load(packModule(bothTake(DRAW, { fileName: 'draw.shade.ts' }).result.module!))
      .render();
    const encoder = fake.device.createCommandEncoder();
    const pass = encoder.beginRenderPass();
    const tint = new Float32Array(4);
    expect(() => draw.draw(pass, { tint }, { count: 3 })).toThrow(
      'draw() into a GPURenderPassEncoder needs the encoder that began the pass: write draw(pass, bindings, geometry, { encoder }).',
    );
    expect(() => draw.draw(pass, { tint }, { count: 3 }, { encoder })).not.toThrow();
    expect(() =>
      draw.draw(pass, { tint }, { count: 3 }, { encoder: fake.device.createCommandEncoder() }),
    ).toThrow(
      'draw() was given a different encoder for this GPURenderPassEncoder than before: a pass belongs to one GPUCommandEncoder.',
    );
  });

  it('refuses { encoder } with a target that is not a host pass', async () => {
    const { fake, pipeline, bindings } = await onFake();
    const encoder = fake.device.createCommandEncoder();
    expect(() => pipeline.dispatch(encoder, bindings(), 1, { encoder })).toThrow(
      'dispatch() takes { encoder } only when it records into a GPUComputePassEncoder.',
    );
  });

  it('refuses a pass given a different encoder than before', async () => {
    const { fake, pipeline, bindings } = await onFake();
    const one = fake.device.createCommandEncoder();
    const other = fake.device.createCommandEncoder();
    const pass = one.beginComputePass();
    pipeline.dispatch(pass, bindings(), 1, { encoder: one });
    pipeline.dispatch(pass, bindings(), 1, { encoder: one });
    expect(() => pipeline.dispatch(pass, bindings(), 1, { encoder: other })).toThrow(
      `dispatch() ${SECOND_ENCODER}: a pass belongs to one GPUCommandEncoder.`,
    );
  });

  it('refuses an encoder that was submitted already', async () => {
    const { fake, rt, pipeline, bindings } = await onFake();
    const encoder = fake.device.createCommandEncoder();
    await rt.submit(encoder);
    const pass = encoder.beginComputePass();
    expect(() => pipeline.dispatch(pass, bindings(), 1, { encoder })).toThrow(
      'dispatch() was given a GPUCommandEncoder that was submitted already: record into a new encoder.',
    );
  });
});
