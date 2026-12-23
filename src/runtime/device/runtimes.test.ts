import { afterEach, describe, expect, it, vi } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { packModule } from '../../compiler/ts/pack.js';
import type { Pack } from '../../core/manifest-types.js';
import { CPU_PROGRAM } from '../../rhi/cpu-program.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { bothTake } from '../../testing/both-halves.js';
import { cpuProgramOf } from '../../testing/cpu-program.js';
import { createDevice, type Device } from '../device.js';
import { RuntimeImpl } from '../runtime.js';

const SOURCE = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([64]) export function main(gid: builtin<"global_invocation_id">) {
  out[gid.x] = 1.0;
}
`;

function manifest(): Pack {
  const pack = packModule(compile(SOURCE).module);
  Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(SOURCE) });
  return pack;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createDevice() on the CPU tier', () => {
  it('takes the program on both halves', () => {
    bothTake(SOURCE);
  });

  it('hands its options to the CPU runtime', async () => {
    const loads = vi.spyOn(RuntimeImpl.prototype, 'load');
    const device = await createDevice({ prefer: ['cpu'], consoleBytes: 256 });
    try {
      device.load(manifest());
      const runtime = loads.mock.contexts[0] as unknown as RuntimeImpl;
      const takes = vi.spyOn(runtime.pool, 'take');
      runtime.consoleBuffer({} as never, 'main');
      expect(takes.mock.calls[0]![0]).toBe(256);
    } finally {
      await device.dispose();
    }
  });
});

const TIERS: readonly (readonly [Device['tier'], () => Promise<Device>])[] = [
  ['cpu', () => createDevice({ prefer: ['cpu'] })],
  ['webgl2', () => createDevice({ device: fakeGl().gl })],
];

describe.each(TIERS)('two createDevice() calls at the same time on %s', (tier, open) => {
  it('give a working device each', async () => {
    const devices = await Promise.all([open(), open()]);
    try {
      expect(devices[0]).not.toBe(devices[1]);
      for (const device of devices) {
        expect(device.tier).toBe(tier);
        expect(device.texture({ size: [2, 2], format: 'rgba8unorm' }).format).toBe('rgba8unorm');
        await device.frame().submit();
      }
    } finally {
      await Promise.all(devices.map((device) => device.dispose()));
    }
  });
});
