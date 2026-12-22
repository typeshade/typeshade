import { describe, expect, it } from 'bun:test';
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

  it.each(['constructor', 'toString', 'valueOf'])(
    'refuses the inherited property name "%s" as a topology',
    async (name) => {
      expect(await refused({ topology: name })).toBe(
        `the pipeline of the test: "${name}" is not a topology; WebGPU's are triangle-list, triangle-strip, line-list, line-strip, point-list.`,
      );
    },
  );

  it('refuses the inherited property name "toString" as a blend factor', async () => {
    expect(await refused(blended({ color: { srcFactor: 'toString' } }))).toBe(
      'the pipeline of the test: "toString" is not a blend factor.',
    );
  });

  it('refuses the inherited property name "valueOf" as a blend operation', async () => {
    expect(await refused(blended({ alpha: { operation: 'valueOf' } }))).toBe(
      'the pipeline of the test: "valueOf" is not a blend operation.',
    );
  });

  it.each(['src1', 'one-minus-src1', 'src1-alpha', 'one-minus-src1-alpha'])(
    'says that the dual-source factor "%s" is not supported yet, and not that it is no factor',
    async (name) => {
      expect(await refused(blended({ color: { dstFactor: name } }))).toBe(
        `the pipeline of the test: the blend factor "${name}" (dual-source blending) is not supported yet on the WebGL2 tier (Rule 11.11).`,
      );
    },
  );
});
