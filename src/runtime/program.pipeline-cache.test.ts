import { describe, expect, it } from 'vitest';
import { packModule } from '../compiler/ts/pack.js';
import { bothTake } from '../testing/both-halves.js';
import { createDevice } from './device.js';
import { poolDevice } from './program/testing/pool-device.js';

const COMPUTE = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  xs[gid.x] = 1.0;
}
`;

const RENDER = `"use typeshade";
interface VsIn { pos: location<0, vec2>; }
interface VsOut { p: builtin<"position">; }
interface Color { c: location<0, vec4>; }
@vertex export function vs(v: VsIn): VsOut { return { p: vec4(v.pos, 0., 1.) }; }
@fragment export function fs(v: VsOut): Color { return { c: vec4(1., 0., 0., 1.) }; }
`;

const withLost = <D extends object>(device: D): D =>
  Object.assign(device, { lost: new Promise<never>(() => undefined) });

const manifestOf = (source: string, fileName: string) =>
  packModule(bothTake(source, { fileName }).result.module!);

type Creator = 'createComputePipelineAsync' | 'createRenderPipelineAsync';

async function failingOnce(creator: Creator, source: string, fileName: string) {
  const fake = poolDevice();
  const device = fake.device as unknown as Record<Creator, () => Promise<object>>;
  const calls = { count: 0 };
  device[creator] = async () => {
    calls.count += 1;
    if (calls.count === 1) throw new Error('first creation fails');
    return {};
  };
  const rt = await createDevice({ device: withLost(fake.device) });
  return { program: rt.load(manifestOf(source, fileName)), calls };
}

describe('a pipeline creation that the device rejects', () => {
  it('is tried again by the next compute() call', async () => {
    const { program, calls } = await failingOnce(
      'createComputePipelineAsync',
      COMPUTE,
      'c.shade.ts',
    );
    await expect(program.compute('main')).rejects.toThrow(/could not be created/);
    await expect(program.compute('main')).resolves.toBeDefined();
    expect(calls.count).toBe(2);
    await program.compute('main');
    expect(calls.count).toBe(2);
  });

  it('is tried again by the next render() call', async () => {
    const { program, calls } = await failingOnce('createRenderPipelineAsync', RENDER, 'r.shade.ts');
    await expect(program.render()).rejects.toThrow();
    await expect(program.render()).resolves.toBeDefined();
    expect(calls.count).toBe(2);
    await program.render();
    expect(calls.count).toBe(2);
  });

  it('is tried again by the next callPipeline() call', async () => {
    const { program, calls } = await failingOnce(
      'createComputePipelineAsync',
      COMPUTE,
      'c.shade.ts',
    );
    const impl = program as unknown as {
      callPipeline(entry: string): Promise<object>;
    };
    await expect(impl.callPipeline('main')).rejects.toThrow('first creation fails');
    await expect(impl.callPipeline('main')).resolves.toBeDefined();
    expect(calls.count).toBe(2);
  });

  it('is rejected for every caller that waited on it, with no unhandled rejection', async () => {
    const { program, calls } = await failingOnce(
      'createComputePipelineAsync',
      COMPUTE,
      'c.shade.ts',
    );
    const both = await Promise.allSettled([program.compute('main'), program.compute('main')]);
    expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(calls.count).toBe(1);
  });
});

describe('a pipeline creation that succeeds', () => {
  it('is shared by callers at the same time', async () => {
    const { program, calls } = await failingOnce(
      'createComputePipelineAsync',
      COMPUTE,
      'c.shade.ts',
    );
    calls.count = 1;
    const [a, b] = await Promise.all([program.compute('main'), program.compute('main')]);
    expect(a).toBe(b);
    expect(calls.count).toBe(2);
  });

  it('is not cached when a limit refuses it before the device is asked', async () => {
    const fake = poolDevice({ maxStorageBuffersPerShaderStage: 0 });
    let asked = 0;
    (fake.device as unknown as Record<Creator, () => Promise<object>>).createComputePipelineAsync =
      async () => {
        asked += 1;
        return {};
      };
    const rt = await createDevice({ device: withLost(fake.device) });
    const program = rt.load(manifestOf(COMPUTE, 'c.shade.ts'));
    await expect(program.compute('main')).rejects.toThrow(/maxStorageBuffersPerShaderStage/);
    await expect(program.compute('main')).rejects.toThrow(/maxStorageBuffersPerShaderStage/);
    expect(asked).toBe(0);
    const other = await createDevice({ device: withLost(poolDevice().device) });
    await expect(
      other.load(manifestOf(COMPUTE, 'c.shade.ts')).compute('main'),
    ).resolves.toBeDefined();
  });
});
