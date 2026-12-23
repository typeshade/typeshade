import { afterEach, describe, expect, it, vi } from 'bun:test';
import { consoleFor } from './console-buffer.js';
import type { GpuDevice } from './gpu-types.js';

const device = (words: Uint32Array) =>
  ({
    createBuffer: () => ({
      mapAsync: async () => undefined,
      getMappedRange: () => words.buffer,
      unmap: () => undefined,
      destroy: () => undefined,
    }),
  }) as unknown as GpuDevice;
const log = { group: 0, binding: 0, sites: [] };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the console buffer of a call', () => {
  it('is new for each call, so its cursor and its dropped count start at 0', () => {
    const d = device(Uint32Array.of(0, 0));
    const first = consoleFor(d, 'main', log)!.entry.resource.buffer;
    expect(consoleFor(d, 'main', log)!.entry.resource.buffer).not.toBe(first);
  });

  it('warns of the calls that did not fit', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await consoleFor(device(Uint32Array.of(0, 2)), 'main', log)!.print();
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
      expect.stringContaining('main(): 2 console calls did not fit the console buffer.'),
    ]);
  });
});
