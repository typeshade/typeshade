import { afterEach, describe, expect, it } from 'bun:test';
import { configure, residentState } from './resident.js';
import { array } from '../runtime.js';
import { fuse } from '../fuse.js';
import { pendingClears } from './host-entry.js';
import { fakeGpu, loadEntries } from './testing/entry-program-harness.js';
import { hostFace } from '../compiler/ts/host-face.js';

afterEach(() => {
  configure({ runtime: null });
  configure({});
});

const floats = (...xs: number[]) => Float32Array.of(...xs);

describe('a pending clear of a fused plan that fails before the submit', () => {
  it('stays pending, and the next plan that succeeds records it once, before the pass', async () => {
    const gpu = fakeGpu();
    configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
    const m = await loadEntries(hostFace);
    const counts = array(Uint32Array.of(1, 1, 1));
    const out = array(floats(1, 2, 3));
    const xs = array(floats(1, 2, 3));
    const plan = (sink: object) =>
      fuse(() => {
        void m.twin({ params: { k: 2 }, xs, out: sink }, { indirect: counts });
      });
    await plan(out);
    await out.read();
    const second = array(floats(1, 2, 3));
    const buffer = residentState(counts)!.gpu!.buffer;
    const pending = { clearPending: true, gpu: { size: 12 } };
    pendingClears.set(buffer, pending as never);
    gpu.failNextBindGroup('no bind group');
    await expect(plan(second)).rejects.toThrow('no bind group');
    expect(pendingClears.get(buffer)).toBe(pending);
    expect(pending.clearPending).toBe(true);
    gpu.commands.length = 0;
    await plan(second);
    await second.read();
    expect(gpu.commands.filter((c) => c === 'clear')).toHaveLength(1);
    expect(gpu.commands.indexOf('clear')).toBeLessThan(
      gpu.commands.findIndex((c) => c.startsWith('dispatch')),
    );
    expect(pendingClears.has(buffer)).toBe(false);
    expect(pending.clearPending).toBe(false);
  });
});
