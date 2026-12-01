import { describe, expect, it, vi } from 'vitest';
import { RuntimeImpl } from '../runtime.js';
import { cpuDevice } from '../../rhi/cpu.js';
import { Call, FakeCanvas, load, useCanvasFakes } from '../../compiler/ts/host-draw-fixtures.js';

useCanvasFakes();

describe('a draw that fails while it records', () => {
  it('hands back the buffers it took, so the next draw makes none', async () => {
    const show = (await load()).show as Call;
    const draw = () => show(new FakeCanvas(2, 1), { data: new Float32Array([0.5, 1]), k: 1 });
    await draw();
    const proto = Object.getPrototypeOf(cpuDevice()) as ReturnType<typeof cpuDevice>;
    const made = vi.spyOn(proto, 'createBuffer');
    const refused = vi.spyOn(RuntimeImpl.prototype, 'bindGroup').mockImplementationOnce(() => {
      throw new Error('the bind group was refused');
    });
    try {
      await expect(Promise.resolve().then(draw)).rejects.toThrow('the bind group was refused');
      expect(made).not.toHaveBeenCalled();
      await draw();
      expect(made).not.toHaveBeenCalled();
    } finally {
      made.mockRestore();
      refused.mockRestore();
    }
  });
});
