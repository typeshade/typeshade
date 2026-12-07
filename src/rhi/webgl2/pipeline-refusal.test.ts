import { describe, expect, it } from 'vitest';
import { webgl2Device } from '../webgl2.js';
import { fakeGl, pipelineOf } from '../webgl2-fake-gl.js';

describe('a pipeline that the WebGL2 tier cannot draw', () => {
  it.each([2, 4, 8])(
    'refuses multisample.count %i, before any program is linked',
    async (count) => {
      const fake = fakeGl();
      const error = await pipelineOf(webgl2Device(fake.gl), {
        multisample: { count, mask: 0xffffffff },
      }).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toEqual(
        new TypeError(
          'the pipeline of the test: a multisampled target is not supported yet on the WebGL2 tier (Rule 10.5, Rule 11.11).',
        ),
      );
      expect(fake.of('linkProgram')).toEqual([]);
    },
  );

  it('takes multisample.count 1', async () => {
    const fake = fakeGl();
    await expect(pipelineOf(webgl2Device(fake.gl))).resolves.toBeDefined();
  });
});
