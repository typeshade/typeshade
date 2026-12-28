// Verifies: Rule 11.9, Rule 11.11.
import { afterEach, describe, expect, it, vi } from 'bun:test';
import { packModule } from '../../compiler/ts/pack.js';
import { bothTake } from '../../testing/both-halves.js';
import type { ConsoleEvent } from '../../core/console.js';
import { createDevice } from '../device.js';
import type { ComputePipeline } from '../program.js';
import { fakeDevice } from '../testing/fake-device.js';
import { consoleModule } from './console-reader.js';

const SOURCE = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  console.log("i", gid.x);
  out[gid.x] = 1.;
}
`;

const manifest = () => packModule(bothTake(SOURCE).result.module!, { console: true });

const DRAWN = `"use typeshade";
@vertex export function vs(): builtin<"position"> { return vec4(0., 0., 0., 1.); }
@fragment export function fs(): location<0, vec4> { console.log("i", 3); return vec4(1.); }
`;

const wordsOf = (n: number) => {
  const words = new Uint32Array(64);
  words[0] = 5;
  words.set([0, n, 0, 0, n], 2);
  return words;
};

async function opened(sink?: (event: ConsoleEvent) => void) {
  const fake = fakeDevice();
  const device = await createDevice({
    device: fake.device,
    ...(sink !== undefined ? { console: sink } : {}),
  });
  const program = device.load(manifest());
  const out = fake.device.createBuffer({ size: 16, usage: 0x80 });
  const recorded = (pipeline: ComputePipeline, line: number) => {
    fake.setConsole(wordsOf(line));
    const frame = device.frame();
    frame.dispatch(pipeline, { out }, 1);
    return frame;
  };
  const dispatched = async (line: number) => recorded(await program.compute(), line);
  const encoded = async () => {
    const pipeline = await program.compute();
    fake.setConsole(wordsOf(3));
    const encoder = fake.device.createCommandEncoder();
    const pass = { ...encoder.beginComputePass() };
    pipeline.dispatch(pass, { out }, 1, { encoder });
    pass.end();
    return device.submit(encoder);
  };
  return { device, program, recorded, dispatched, encoded };
}

const failure = new TypeError('Failed to fetch dynamically imported module');
const failOnce = () =>
  vi.spyOn(consoleModule, 'load').mockImplementationOnce(() => Promise.reject(failure));

const ROWS = { console: [{ entry: 'main', lines: 1, dropped: 0 }] };
const EVENT = expect.objectContaining({ method: 'log', args: ['i', 3], invocation: [3, 0, 0] });

afterEach(() => vi.restoreAllMocks());

describe('the code that decodes the console loads with a pipeline that records (change 0220)', () => {
  it('loads with the pipeline, hands the lines to the sink, and resolves to the counts', async () => {
    const load = vi.spyOn(consoleModule, 'load');
    const events: ConsoleEvent[] = [];
    const { dispatched } = await opened((e) => events.push(e));
    expect(load).not.toHaveBeenCalled();
    const frame = await dispatched(3);
    expect(load).toHaveBeenCalledTimes(1);
    expect(await frame.submit()).toEqual(ROWS);
    expect(load).toHaveBeenCalledTimes(1);
    expect(events).toEqual([EVENT]);
  });

  it('does not load for a program that does not record', async () => {
    const load = vi.spyOn(consoleModule, 'load');
    const { device } = await opened();
    await device.load(manifest(), { console: false }).compute();
    expect(load).not.toHaveBeenCalled();
  });

  it('prints the lines of a runtime with no sink', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { dispatched } = await opened();
    expect(await (await dispatched(3)).submit()).toEqual(ROWS);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('keeps the order of the lines of submits in flight', async () => {
    const lines: unknown[] = [];
    const { program, recorded } = await opened((e) => lines.push(e.args[1]));
    const pipeline = await program.compute();
    await Promise.all([1, 2, 3, 4, 5].map((n) => recorded(pipeline, n).submit()));
    expect(lines).toEqual([1, 2, 3, 4, 5]);
  });

  it('rejects compute() when the chunk fails, and loads it at the next one', async () => {
    const events: ConsoleEvent[] = [];
    const { program, encoded } = await opened((e) => events.push(e));
    failOnce();
    await expect(program.compute()).rejects.toBe(failure);
    expect(await encoded()).toEqual(ROWS);
    expect(events).toEqual([EVENT]);
  });

  it('rejects render() when the chunk fails, and loads it at the next one', async () => {
    const { device } = await opened();
    const program = device.load(
      packModule(bothTake(DRAWN).result.module!, { console: true }),
    ) as unknown as { render(state: object): Promise<unknown> };
    const load = failOnce();
    await expect(program.render({ targets: ['rgba8unorm'] })).rejects.toBe(failure);
    await program.render({ targets: ['rgba8unorm'] });
    expect(load).toHaveBeenCalledTimes(2);
  });
});
