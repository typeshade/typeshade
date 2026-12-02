import { describe, expect, it } from 'vitest';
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
