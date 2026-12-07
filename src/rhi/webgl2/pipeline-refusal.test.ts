import { describe, expect, it } from 'vitest';
import { webgl2Device } from '../webgl2.js';
import { colourPass, fakeGl, pipelineOf } from '../webgl2-fake-gl.js';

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

  const APART =
    'the pipeline of the test: targets that blend or mask apart are not supported yet on the WebGL2 tier (Rule 11.11); give its targets one blend and one writeMask.';
  const target = (extra: object = {}) => ({ format: 'rgba8unorm', ...extra });

  it.each([
    ['a write mask', [target(), target({ writeMask: 3 })]],
    ['a write mask of the first target', [target({ writeMask: 15 }), target({ writeMask: 7 })]],
    [
      'a blend of the second target',
      [target(), target({ blend: { color: { srcFactor: 'src' } } })],
    ],
    ['a blend of the first target', [target({ blend: {} }), target()]],
    [
      'a blend factor',
      [
        target({ blend: { color: { srcFactor: 'src' } } }),
        target({ blend: { color: { srcFactor: 'dst' } } }),
      ],
    ],
  ])('refuses two targets that differ in %s', async (_name, targets) => {
    const fake = fakeGl();
    const error = await pipelineOf(webgl2Device(fake.gl), { targets }).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toEqual(new TypeError(APART));
    expect(fake.of('linkProgram')).toEqual([]);
  });

  it('takes targets that agree, and an absent mask that equals 15', async () => {
    const blend = { color: { srcFactor: 'one', dstFactor: 'one' } };
    const device = webgl2Device(fakeGl().gl);
    await expect(
      pipelineOf(device, {
        targets: [target({ blend, writeMask: 5 }), target({ blend, writeMask: 5 })],
      }),
    ).resolves.toBeDefined();
    await expect(
      pipelineOf(device, { targets: [target(), target({ writeMask: 15 })] }),
    ).resolves.toBeDefined();
  });
});
