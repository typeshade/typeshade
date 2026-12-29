import { describe, expect, it } from 'bun:test';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { drawPass } from './draw-pass.js';
import type { RunState } from './run-state.js';

const stateOf = (gl: WebGL2RenderingContext, sampled: object[]): RunState =>
  ({
    gl,
    p: { slices: 0, entry: 'main' },
    n: 1,
    LH: 1,
    pass: { __name: 'pass' },
    workgroups: [1, 1, 1],
    memory: new Map(),
    invTex: { __name: 'inv' },
    guard: undefined,
    sampled,
    uniformBuffers: [],
    chunks: [],
  }) as unknown as RunState;

describe('a texture that a pass program samples (change 0226)', () => {
  it('is bound over an empty target, so a wrong one leaves no earlier texture there', () => {
    const { gl, calls } = fakeGl();
    drawPass(stateOf(gl, [{ target: 32879, texture: { __name: 'host' } }]), 0);
    const bound = calls.findIndex((c) => c.startsWith('bindTexture(32879,host'));
    expect(calls[bound - 1]).toBe('bindTexture(32879,null)');
  });
});

describe('the level range of a texture that a pass program samples (change 0177, M3)', () => {
  const sampled = (range?: object) => ({
    target: 3553,
    texture: { __name: 'photo' },
    sampler: { __name: 'sampler' },
    ...(range === undefined ? {} : { range }),
  });
  const rangeCalls = (calls: string[]) => calls.filter((c) => c.startsWith('texParameteri('));

  it('is set before the pass, from the first level of the view to its last', () => {
    const { gl, calls } = fakeGl();
    drawPass(stateOf(gl, [sampled({ base: 1, count: 2 })]), 0);
    expect(rangeCalls(calls)).toEqual([
      'texParameteri(3553,TEXTURE_BASE_LEVEL,1)',
      'texParameteri(3553,TEXTURE_MAX_LEVEL,2)',
    ]);
    const bound = calls.findIndex((c) => c.startsWith('bindTexture(3553,photo'));
    const set = calls.findIndex((c) => c.includes('TEXTURE_BASE_LEVEL'));
    expect(set).toBeGreaterThan(bound);
  });

  it('is not touched for a texture with no range, such as a host texture', () => {
    const { gl, calls } = fakeGl();
    drawPass(stateOf(gl, [sampled()]), 0);
    expect(rangeCalls(calls)).toEqual([]);
  });
});
