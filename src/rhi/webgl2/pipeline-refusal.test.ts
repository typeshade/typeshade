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

  describe('a depth bias clamp', () => {
    const biased = (clamp: number) => ({
      depthStencil: {
        format: 'depth24plus' as const,
        compare: 'less' as const,
        write: true,
        bias: { constant: 2, slopeScale: 3, clamp },
      },
    });

    it('is refused without EXT_polygon_offset_clamp, before any program is linked', async () => {
      const fake = fakeGl();
      const error = await pipelineOf(webgl2Device(fake.gl), biased(0.5)).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toEqual(
        new TypeError(
          'the pipeline of the test sets depth.bias.clamp to 0.5; a non-zero clamp is not supported yet on the WebGL2 tier without EXT_polygon_offset_clamp (Rule 11.11), and this context lacks it.',
        ),
      );
      expect(fake.of('linkProgram')).toEqual([]);
    });

    it('is drawn with polygonOffsetClampEXT when the context has the extension', async () => {
      const seen: number[][] = [];
      const fake = fakeGl({
        extensions: {
          EXT_polygon_offset_clamp: { polygonOffsetClampEXT: (...a: number[]) => seen.push(a) },
        },
      });
      const device = webgl2Device(fake.gl);
      const pipeline = await pipelineOf(device, biased(0.5));
      colourPass(device, {}, (p) => {
        p.setPipeline(pipeline);
        p.draw(3);
      });
      expect(seen).toEqual([[3, 2, 0.5]]);
    });

    it('takes a clamp where the constant and the slope are 0, as it sets no offset', async () => {
      const bias = { constant: 0, slopeScale: 0, clamp: 0.5 };
      const state = { ...biased(0.5).depthStencil, bias };
      await expect(
        pipelineOf(webgl2Device(fakeGl().gl), { depthStencil: state }),
      ).resolves.toBeDefined();
    });

    it('takes a clamp of 0 without the extension', async () => {
      await expect(pipelineOf(webgl2Device(fakeGl().gl), biased(0))).resolves.toBeDefined();
    });
  });
});
