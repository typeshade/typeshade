import { describe, expect, it } from 'bun:test';
import { residentState } from '../../core/resident.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { array } from '../../runtime.js';
import { GlRuntimeImpl } from '../gl.js';

const setup = () => {
  const rt = new GlRuntimeImpl(fakeGl().gl, false);
  const ids = array(new Uint32Array(4));
  const state = residentState(ids)!;
  let packs = 0;
  const bytes = (): Uint8Array => {
    packs++;
    return new Uint8Array(16);
  };
  const make = (size: number) => rt.rhi.createBuffer({ size, usage: ['storage', 'copy-dst'] });
  const upload = () => rt.drawing.uploaded(state, 'data', bytes, make);
  return { ids, upload, packs: () => packs };
};

describe('the upload of a Buffer that a WebGL2 draw binds', () => {
  it('packs the Buffer only when its content changed since the last upload', () => {
    const { ids, upload, packs } = setup();
    const first = upload();
    expect(upload()).toBe(first);
    expect(packs()).toBe(1);
    ids.set(new Uint32Array([1, 2, 3, 4]));
    expect(upload()).toBe(first);
    expect(packs()).toBe(2);
  });
});

describe('the host copy of a Buffer that a WebGL2 draw can take when draw() records (OD-15)', () => {
  const state = () => residentState(array(new Uint32Array(4)))!;
  const drawing = () => new GlRuntimeImpl(fakeGl().gl, false).drawing;

  it('is the newest while no call that writes the Buffer waits', () => {
    expect(drawing().settled(state())).toBe(true);
  });

  it('is not the newest while a recorded call that writes the Buffer has not run', () => {
    const d = drawing();
    const s = state();
    const release = d.mark([s]);
    expect(d.settled(s)).toBe(false);
    release();
    release();
    expect(d.settled(s)).toBe(true);
  });

  it('is the newest again when two calls that write it release one after the other', () => {
    const d = drawing();
    const s = state();
    const [first, second] = [d.mark([s]), d.mark([s])];
    first();
    expect(d.settled(s)).toBe(false);
    second();
    expect(d.settled(s)).toBe(true);
  });

  it('is not the newest while the device holds newer contents or a call wrote the Buffer', () => {
    const d = drawing();
    const onDevice = state();
    onDevice.fresh = 'device';
    expect(d.settled(onDevice)).toBe(false);
    const written = state();
    written.markWritten();
    expect(d.settled(written)).toBe(false);
  });
});
