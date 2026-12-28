// Verifies: Rule 11.9, Rule 11.11.
import { describe, expect, it, vi } from 'bun:test';
import { packModule } from '../../compiler/ts/pack.js';
import { bothTake } from '../../testing/both-halves.js';
import type { ConsoleEvent } from '../../core/console.js';
import { createDevice } from '../device.js';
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

async function recorded(sink?: (event: ConsoleEvent) => void) {
  const fake = fakeDevice();
  const device = await createDevice({
    device: fake.device,
    ...(sink !== undefined ? { console: sink } : {}),
  });
  const pipeline = await device.load(manifest()).compute();
  const words = new Uint32Array(64);
  words[0] = 5;
  words.set([0, 3, 0, 0, 3], 2);
  const out = fake.device.createBuffer({ size: 16, usage: 0x80 });
  const dispatched = () => {
    fake.setConsole(words);
    const frame = device.frame();
    frame.dispatch(pipeline, { out }, 1);
    return frame;
  };
  const encoded = () => {
    fake.setConsole(words);
    const encoder = fake.device.createCommandEncoder();
    const pass = { ...encoder.beginComputePass() };
    pipeline.dispatch(pass, { out }, 1, { encoder });
    pass.end();
    return device.submit(encoder);
  };
  return { device, dispatched, encoded };
}

const ROWS = { console: [{ entry: 'main', lines: 1, dropped: 0 }] };
const EVENT = expect.objectContaining({ method: 'log', args: ['i', 3], invocation: [3, 0, 0] });

describe('the code that decodes the console loads at a submit that recorded (change 0220)', () => {
  it('hands the lines to the sink, and resolves to what the buffers held', async () => {
    const load = vi.spyOn(consoleModule, 'load');
    const events: ConsoleEvent[] = [];
    const { dispatched } = await recorded((e) => events.push(e));
    expect(load).not.toHaveBeenCalled();
    expect(await dispatched().submit()).toEqual(ROWS);
    expect(events).toEqual([EVENT]);
    load.mockRestore();
  });

  it('prints the lines of a runtime with no sink', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { dispatched } = await recorded();
    expect(await dispatched().submit()).toEqual(ROWS);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it('rejects the submit when the chunk fails, and loads it at the next one', async () => {
    const events: ConsoleEvent[] = [];
    const { dispatched } = await recorded((e) => events.push(e));
    const failure = new TypeError('Failed to fetch dynamically imported module');
    vi.spyOn(consoleModule, 'load').mockImplementationOnce(() => Promise.reject(failure));
    await expect(dispatched().submit()).rejects.toBe(failure);
    expect(events).toEqual([]);
    expect(await dispatched().submit()).toEqual(ROWS);
    expect(events).toEqual([EVENT]);
  });

  it('does the same for the encoders of a host', async () => {
    const events: ConsoleEvent[] = [];
    const { encoded } = await recorded((e) => events.push(e));
    const failure = new TypeError('Failed to fetch dynamically imported module');
    vi.spyOn(consoleModule, 'load').mockImplementationOnce(() => Promise.reject(failure));
    await expect(encoded()).rejects.toBe(failure);
    expect(await encoded()).toEqual(ROWS);
    expect(events).toEqual([EVENT]);
  });
});
