import { describe, expect, it } from 'vitest';
import { webgl2Device } from '../webgl2.js';
import { fakeGl, pipelineOf } from '../webgl2-fake-gl.js';

const refused = async (options: Parameters<typeof pipelineOf>[1]): Promise<string> => {
  const fake = fakeGl();
  const error = await pipelineOf(webgl2Device(fake.gl), options).then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(fake.calls.filter((c) => c.startsWith('linkProgram('))).toEqual([]);
  expect(error).toBeInstanceOf(TypeError);
  return (error as TypeError).message;
};

const blended = (blend: object) => ({ targets: [{ format: 'rgba8unorm', blend }] });

describe('a pipeline with a name that WebGL2 has no constant for', () => {
  it('refuses an unknown topology, and lists the topologies', async () => {
    expect(await refused({ topology: 'triangle-fan' })).toBe(
      `the pipeline of the test: "triangle-fan" is not a topology; WebGPU's are triangle-list, triangle-strip, line-list, line-strip, point-list.`,
    );
  });

  it('refuses an unknown blend factor, in each of the four places', async () => {
    for (const place of [
      { color: { srcFactor: 'half' } },
      { alpha: { srcFactor: 'half' } },
      { color: { dstFactor: 'half' } },
      { alpha: { dstFactor: 'half' } },
    ])
      expect(await refused(blended(place))).toBe(
        'the pipeline of the test: "half" is not a blend factor.',
      );
  });

  it('refuses an unknown blend operation', async () => {
    for (const place of [{ color: { operation: 'xor' } }, { alpha: { operation: 'xor' } }])
      expect(await refused(blended(place))).toBe(
        'the pipeline of the test: "xor" is not a blend operation.',
      );
  });
});
