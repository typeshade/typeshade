import { afterEach, describe, expect, it } from 'bun:test';
import { configure } from '../../core/resident.js';
import { fakeGpu, loadEntries } from '../../core/testing/entry-program-harness.js';
import { hostFace } from '../../compiler/ts/host-face.js';

afterEach(() => {
  configure({ runtime: null });
  configure({});
});

const PLAIN = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([4]) export function plain(g: builtin<"global_invocation_id">) {
  out[g.x] = 1.;
}
`;

const open = (commands: readonly string[]): number =>
  commands.filter((c) => c === 'push').length - commands.filter((c) => c === 'pop').length;

describe('the validation scope of a WebGPU entry call', () => {
  it('is not opened when the device cannot make the encoder', async () => {
    const gpu = fakeGpu();
    const make = gpu.device.createCommandEncoder.bind(gpu.device);
    let failures = 1;
    (gpu.device as unknown as { createCommandEncoder: () => unknown }).createCommandEncoder =
      () => {
        if (failures-- > 0) throw new Error('no encoder');
        return make();
      };
    configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
    const m = (await loadEntries(hostFace, false, PLAIN)) as unknown as {
      plain(b: unknown, n: number): Promise<void>;
    };
    await expect(m.plain({ out: Float32Array.of(0, 0, 0, 0) }, 1)).rejects.toThrow('no encoder');
    expect(open(gpu.commands)).toBe(0);
    await m.plain({ out: Float32Array.of(0, 0, 0, 0) }, 1);
    expect(open(gpu.commands)).toBe(0);
  });
});
