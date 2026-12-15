import { describe, expect, it } from 'vitest';
import { residentState } from '../../core/resident.js';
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
});
