import { describe, expect, it, vi } from 'bun:test';
import { kernelQueue, residentState } from '../../core/resident.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { array } from '../../runtime.js';
import { GlRuntimeImpl } from '../gl.js';
import { GlFrameImpl } from './frame.js';

const setup = () => {
  const rt = new GlRuntimeImpl(fakeGl().gl);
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

describe('a frame of the WebGL2 runtime whose context is lost (#2718)', () => {
  const LOST =
    'The WebGL2 context of this frame was lost, and what the frame recorded and drew is lost with it. After "webglcontextrestored", record the frame again on a new Device.';

  it('refuses a frame that was recorded before a loss, also after the restore', async () => {
    const fake = fakeGl();
    const rt = new GlRuntimeImpl(fake.gl);
    const run = vi.fn();
    const frame = rt.frame() as GlFrameImpl;
    frame.record(run, []);
    fake.lose();
    fake.restore();
    await expect(frame.submit()).rejects.toThrow(LOST);
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses at the end of the call that lost the context, and runs no later one', async () => {
    const fake = fakeGl();
    const frame = new GlRuntimeImpl(fake.gl).frame() as GlFrameImpl;
    const later = vi.fn();
    frame.record(() => fake.lose(), []);
    frame.record(later, []);
    await expect(frame.submit()).rejects.toThrow(LOST);
    expect(later).not.toHaveBeenCalled();
  });

  it('names the loss, and not the error that the loss caused in the call', async () => {
    const fake = fakeGl();
    const frame = new GlRuntimeImpl(fake.gl).frame() as GlFrameImpl;
    frame.record(() => {
      fake.lose();
      throw new Error('a call on a lost context');
    }, []);
    await expect(frame.submit()).rejects.toThrow(LOST);
  });
});
