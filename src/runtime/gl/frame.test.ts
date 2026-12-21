import { describe, expect, it, vi } from 'bun:test';
import { kernelQueue, residentState } from '../../core/resident.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { array } from '../../runtime.js';
import { GlRuntimeImpl } from '../gl.js';
import { GlFrameImpl } from './frame.js';

const setup = () => {
  const rt = new GlRuntimeImpl(fakeGl().gl, false);
  return { rt, state: residentState(array(new Uint32Array(4)))! };
};

describe('a frame of the WebGL2 runtime and the Buffers that its calls write (OD-15)', () => {
  it('holds a Buffer unsettled while its call has not run, and settles it when the frame runs', async () => {
    const { rt, state } = setup();
    const frame = new GlFrameImpl(rt.drawing);
    frame.record(() => undefined, [state]);
    expect(rt.drawing.settled(state)).toBe(false);
    await frame.submit();
    expect(rt.drawing.settled(state)).toBe(true);
  });

  it('settles a Buffer again when the frame fails before the call that writes it', async () => {
    const { rt, state } = setup();
    const frame = new GlFrameImpl(rt.drawing);
    frame.record(() => Promise.reject(new TypeError('failed')), []);
    frame.record(() => undefined, [state]);
    expect(rt.drawing.settled(state)).toBe(false);
    await expect(frame.submit()).rejects.toThrow('failed');
    expect(rt.drawing.settled(state)).toBe(true);
  });

  it('keeps the marks of a submitted frame until its calls have run', async () => {
    const { rt, state } = setup();
    const unregister = vi.spyOn(FinalizationRegistry.prototype, 'unregister');
    try {
      const frame = new GlFrameImpl(rt.drawing);
      let finish: () => void = () => undefined;
      frame.record(() => new Promise<void>((resolve) => (finish = resolve)), [state]);
      const done = frame.submit();
      expect(unregister).toHaveBeenCalledWith(frame);
      expect(rt.drawing.settled(state)).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 0));
      finish();
      await done;
      expect(rt.drawing.settled(state)).toBe(true);
    } finally {
      unregister.mockRestore();
    }
  });

  it('releases the marks when submit() throws before the frame is queued', () => {
    const { rt, state } = setup();
    const run = vi.spyOn(kernelQueue, 'run').mockImplementation(() => {
      throw new TypeError('refused');
    });
    try {
      const frame = new GlFrameImpl(rt.drawing);
      frame.record(() => undefined, [state]);
      expect(() => frame.submit()).toThrow('refused');
      expect(rt.drawing.settled(state)).toBe(true);
    } finally {
      run.mockRestore();
    }
  });
});
