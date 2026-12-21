import { afterEach, describe, expect, it } from 'bun:test';
import { configure, residentState } from '../../core/resident.js';
import { array } from '../../runtime.js';
import { pendingClears } from '../../core/host-entry.js';
import { fakeGpu, loadEntries } from '../../core/testing/entry-program-harness.js';
import { hostFace } from '../../compiler/ts/host-face.js';

afterEach(() => {
  configure({ runtime: null });
  configure({});
});

const floats = (...xs: number[]) => Float32Array.of(...xs);

describe('a pending clear of a call that fails before the submit', () => {
  it('stays pending, and the next call that succeeds records it once, before the pass', async () => {
    const gpu = fakeGpu();
    configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
    const m = await loadEntries(hostFace);
    const counts = array(Uint32Array.of(1, 1, 1));
    const out = array(floats(1, 2, 3));
    const call = (sink: object) =>
      m.twin({ params: { k: 2 }, xs: floats(1, 2, 3), out: sink }, { indirect: counts });
    await call(out);
    await out.read();
    const second = array(floats(1, 2, 3));
    const buffer = residentState(counts)!.gpu!.buffer;
    const pending = { clearPending: true, gpu: { size: 12 } };
    pendingClears.set(buffer, pending as never);
    gpu.failNextBindGroup('no bind group');
    await call(second);
    await expect(second.read()).rejects.toThrow('no bind group');
    expect(pendingClears.get(buffer)).toBe(pending);
    expect(pending.clearPending).toBe(true);
    gpu.commands.length = 0;
    const third = array(floats(1, 2, 3));
    await call(third);
    await third.read();
    expect(gpu.commands.filter((c) => c === 'clear')).toHaveLength(1);
    expect(gpu.commands.indexOf('clear')).toBeLessThan(
      gpu.commands.findIndex((c) => c.startsWith('dispatch')),
    );
    expect(pendingClears.has(buffer)).toBe(false);
    expect(pending.clearPending).toBe(false);
  });
});
