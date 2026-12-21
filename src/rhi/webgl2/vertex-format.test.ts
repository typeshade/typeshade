import { describe, expect, it } from 'bun:test';
import { webgl2Device } from '../webgl2.js';
import { colourPass, fakeGl, pipelineOf } from '../webgl2-fake-gl.js';
import { glVertexFormat } from './vertex-format.js';

const AS = [
  ['float32', 'FLOAT', false, false, 1],
  ['float32x3', 'FLOAT', false, false, 3],
  ['float16x2', 'HALF_FLOAT', false, false, 2],
  ['float16x4', 'HALF_FLOAT', false, false, 4],
  ['unorm8x4', 'UNSIGNED_BYTE', false, true, 4],
  ['snorm8x2', 'BYTE', false, true, 2],
  ['unorm16x2', 'UNSIGNED_SHORT', false, true, 2],
  ['snorm16x4', 'SHORT', false, true, 4],
  ['uint8x4', 'UNSIGNED_BYTE', true, false, 4],
  ['sint8x2', 'BYTE', true, false, 2],
  ['uint16x2', 'UNSIGNED_SHORT', true, false, 2],
  ['sint16x4', 'SHORT', true, false, 4],
  ['uint32', 'UNSIGNED_INT', true, false, 1],
  ['sint32x3', 'INT', true, false, 3],
] as const;

describe('the GL type of a vertex format', () => {
  it.each(AS)(
    'reads %s as %s (integer %s, normalized %s, size %i)',
    (format, type, integer, normalized, size) => {
      expect(glVertexFormat(format)).toEqual({ type, integer, normalized, size });
    },
  );

  it.each(['float8', 'unorm32', 'snorm32x2', 'float32x5', 'unorm10-10-10-2', 'rgba8unorm', ''])(
    'refuses %j by name',
    (format) => {
      expect(() => glVertexFormat(format)).toThrow(
        new TypeError(`Vertex format "${format}" is not supported yet on the WebGL2 tier.`),
      );
    },
  );
});

describe('the attribute calls of a draw', () => {
  async function pointers(format: string): Promise<string[]> {
    const fake = fakeGl();
    const device = webgl2Device(fake.gl);
    const pipeline = await pipelineOf(device, {
      buffers: [{ arrayStride: 16, attributes: [{ shaderLocation: 2, offset: 4, format }] }],
    });
    const buffer = device.createBuffer({ size: 48, usage: ['vertex', 'copy-dst'] });
    colourPass(device, {}, (p) => {
      p.setPipeline(pipeline);
      p.setVertexBuffer(0, buffer);
      p.draw(3);
    });
    return fake.calls.filter((c) => /^vertexAttrib(I?)Pointer\(/.test(c));
  }

  it.each([
    ['float32x3', 'vertexAttribPointer(2,3,FLOAT,false,16,4)'],
    ['float16x2', 'vertexAttribPointer(2,2,HALF_FLOAT,false,16,4)'],
    ['unorm8x4', 'vertexAttribPointer(2,4,UNSIGNED_BYTE,true,16,4)'],
    ['snorm16x2', 'vertexAttribPointer(2,2,SHORT,true,16,4)'],
    ['uint8x4', 'vertexAttribIPointer(2,4,UNSIGNED_BYTE,16,4)'],
    ['sint16x2', 'vertexAttribIPointer(2,2,SHORT,16,4)'],
    ['uint32x2', 'vertexAttribIPointer(2,2,UNSIGNED_INT,16,4)'],
    ['sint32', 'vertexAttribIPointer(2,1,INT,16,4)'],
  ])('sets %s with %s', async (format, call) => {
    expect(await pointers(format)).toEqual([call]);
  });

  it('refuses an unknown format when the pipeline is made, with the sentence of the table', async () => {
    const fake = fakeGl();
    await expect(
      pipelineOf(webgl2Device(fake.gl), {
        buffers: [
          { arrayStride: 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'unorm32x2' }] },
        ],
      }),
    ).rejects.toThrow(
      new TypeError('Vertex format "unorm32x2" is not supported yet on the WebGL2 tier.'),
    );
    expect(fake.of('linkProgram')).toEqual([]);
  });
});
