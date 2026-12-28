import { describe, it, expect } from 'bun:test';
import { createComputeRunner } from '../../compute.js';
import { glStub, runnerOn, attempt, kernelOf } from './runner-webgl2-contract-fixtures.js';

describe('createComputeRunner webgl2 tier: lifetime', () => {
  it('emits and links once at construction, not per run', async () => {
    const s = glStub();
    const r = await runnerOn(s);
    expect(s.named('shaderSource').length).toBe(2);
    await r.run(new Float32Array([1]));
    await r.run(new Float32Array([1, 2]));
    expect(s.named('shaderSource').length).toBe(2);
    expect(s.named('linkProgram').length).toBe(1);
  });

  it('resolves webgl2 by default when only a context is present, and reports the skipped webgpu', async () => {
    const s = glStub();
    const r = await createComputeRunner(kernelOf(), { gl: s.gl });
    expect(r.backend).toBe('webgl2');
    expect(r.rejected.map((x) => x.backend)).toEqual(['webgpu']);
  });

  it('returns a promise from run on the cpu and webgl2 tiers', async () => {
    const s = glStub();
    const gl = await runnerOn(s);
    const cpu = await createComputeRunner(kernelOf(), { prefer: ['cpu'] });
    expect(gl.run(new Float32Array([1]))).toBeInstanceOf(Promise);
    expect(cpu.run(new Float32Array([1]))).toBeInstanceOf(Promise);
  });

  it('releases the program and the data texture once, however often dispose is called', async () => {
    const s = glStub();
    const r = await runnerOn(s);
    r.dispose();
    r.dispose();
    expect(s.named('deleteProgram').length).toBe(1);
    expect(s.named('deleteTexture').length).toBe(1);
  });

  it('refuses to run after dispose', async () => {
    const s = glStub();
    const r = await runnerOn(s);
    r.dispose();
    const error = await attempt(async () => r.run(new Float32Array([1])));
    expect(String(error)).toMatch(/runner has been disposed/);
  });

  it('refuses a run on a lost context, and makes its objects again after a restore (#2718)', async () => {
    const s = glStub();
    const r = await runnerOn(s);
    await r.run(new Float32Array([1]));
    s.lose();
    const draws = s.named('drawArrays').length;
    const error = await r.run(new Float32Array([1])).then(String, String);
    expect(error).toBe(
      'TypeError: createComputeRunner: the WebGL2 context is lost. Call preventDefault() in a "webglcontextlost" listener of its canvas, and call again after "webglcontextrestored".',
    );
    expect(s.named('drawArrays')).toHaveLength(draws);
    expect(String(await runnerOn(s).then(String, String))).toBe(error);
    s.restore();
    await r.run(new Float32Array([1]));
    await r.run(new Float32Array([1]));
    expect(s.named('linkProgram')).toHaveLength(2);
    const [first, second] = s.named('linkProgram').map((c) => c.args[0]);
    expect(second).not.toBe(first);
    expect(s.named('useProgram').filter((c) => c.args[0] === second)).toHaveLength(2);
  });

  it('runs the most elements that the context holds, and refuses one more by the size and the limit (#2718)', async () => {
    const most = 2048 * 2048;
    const s = glStub({ maxTextureSize: 2048 });
    const r = await runnerOn(s);
    expect(await r.run(new Float32Array(most))).toHaveLength(most);
    const before = s.calls.length;
    const input = await attempt(async () => r.run(new Float32Array(most + 1), 4));
    expect(String(input)).toBe(
      'TypeError: createComputeRunner: the input holds 4194305 elements of 4 bytes, and a data texture of this WebGL2 context holds at most 4194304 (MAX_TEXTURE_SIZE is 2048). More is not supported yet on the WebGL2 tier (Rule 11.8).',
    );
    const result = await attempt(async () => r.run(new Float32Array(4), most + 1));
    expect(String(result)).toContain(
      'createComputeRunner: the result holds 4194305 elements of 4 bytes',
    );
    expect(new Set(s.calls.slice(before).map((c) => c.name))).toEqual(
      new Set(['isContextLost', 'getParameter']),
    );
  });
});
