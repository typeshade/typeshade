import { afterEach, describe, expect, it, vi } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { packModule } from '../../compiler/ts/pack.js';
import type { Pack } from '../../core/manifest-types.js';
import { bothTake } from '../../testing/both-halves.js';
import { createDevice, type Device } from '../device.js';
import { fakeDevice } from '../testing/fake-device.js';
import { computeModule } from './compute-load.js';

const SOURCE = `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
@compute([64])
export function first(g: builtin<"global_invocation_id">): void {
  out[g.x] = g.x;
}
@compute([64])
export function second(g: builtin<"global_invocation_id">): void {
  out[g.x] = g.x * 2;
}
`;

const manifest = (): Pack => packModule(compile(SOURCE).module);

let live: Device | undefined;

afterEach(async () => {
  vi.restoreAllMocks();
  await live?.dispose();
  live = undefined;
});

async function made() {
  const fake = fakeDevice([], {});
  Object.assign(fake.device, { lost: new Promise(() => undefined) });
  const gpu = fake.device as unknown as {
    createComputePipelineAsync(descriptor: object): Promise<object>;
  };
  const pipelines = vi.spyOn(gpu, 'createComputePipelineAsync');
  live = await createDevice({ device: fake.device });
  return { device: live, pipelines };
}

describe('compute(), whose module loads at the first call', () => {
  it('takes the program on both halves', () => {
    bothTake(SOURCE);
  });

  it('gives two concurrent first calls of one entry one pipeline', async () => {
    const { device, pipelines } = await made();
    const program = device.load(manifest());
    const [a, b] = await Promise.all([program.compute('first'), program.compute('first')]);
    expect(a).toBe(b);
    expect(pipelines).toHaveBeenCalledTimes(1);
  });

  it('makes the pipelines of two entries called at the same time', async () => {
    const { device, pipelines } = await made();
    const program = device.load(manifest());
    const [a, b] = await Promise.all([program.compute('first'), program.compute('second')]);
    expect([a.entry, b.entry]).toEqual(['first', 'second']);
    expect(pipelines).toHaveBeenCalledTimes(2);
  });

  it('refuses the dispatch when the Device was disposed before the module arrived', async () => {
    const { device } = await made();
    const pending = device.load(manifest()).compute('first');
    const disposed = device.dispose();
    const pipeline = await pending;
    await disposed;
    expect(() => pipeline.dispatch({}, {}, 1)).toThrow(
      /^Device #\d+: a pipeline was made by a Device that was disposed\. Make a new one with createDevice\(\)\.$/,
    );
  });

  it('loads the module again at the next call after a load that failed', async () => {
    const { device } = await made();
    const program = device.load(manifest());
    const failure = new TypeError('Failed to fetch dynamically imported module');
    vi.spyOn(computeModule, 'load').mockImplementationOnce(() => Promise.reject(failure));
    await expect(program.compute('first')).rejects.toBe(failure);
    expect((await program.compute('first')).entry).toBe('first');
  });

  it('rejects with the refusal of the pipeline when the module fails to load too', async () => {
    const { device, pipelines } = await made();
    const program = device.load(manifest());
    pipelines.mockImplementationOnce(() => Promise.reject(new Error('refused')));
    vi.spyOn(computeModule, 'load').mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          setTimeout(() => reject(new TypeError('no module')), 0);
        }),
    );
    await expect(program.compute('first')).rejects.toThrow(
      /^The compute pipeline of "first".* could not be created: refused$/,
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
});

type Called = { callPipeline(entry: string): Promise<{ entry: string }> };

const calledOn = (device: Device): Called => device.load(manifest()) as unknown as Called;

describe('callPipeline(), the compute pipeline of an entry call', () => {
  it('gives two concurrent first uses of one entry one GPU pipeline', async () => {
    const { device, pipelines } = await made();
    const program = calledOn(device);
    const [a, b] = await Promise.all([
      program.callPipeline('first'),
      program.callPipeline('first'),
    ]);
    expect(a).toBe(b);
    expect(pipelines).toHaveBeenCalledTimes(1);
  });

  it('succeeds at the call after one whose module load failed', async () => {
    const { device } = await made();
    const program = calledOn(device);
    const failure = new TypeError('Failed to fetch dynamically imported module');
    vi.spyOn(computeModule, 'load').mockImplementationOnce(() => Promise.reject(failure));
    await expect(program.callPipeline('first')).rejects.toBe(failure);
    expect((await program.callPipeline('first')).entry).toBe('first');
  });
});
