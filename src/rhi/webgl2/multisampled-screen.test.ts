import { describe, expect, it } from 'bun:test';
import type { RhiColorAttachment } from '../rhi.js';
import { at, colour, recorded, setup } from '../webgl2-pass-fixtures.js';
import type { FakeGlOptions } from '../webgl2-fake-gl.js';

const HOST = {
  VIEWPORT: new Int32Array([1, 2, 30, 40]),
  VERTEX_ARRAY_BINDING: { __name: 'host vertex array' },
  ACTIVE_TEXTURE: 7,
  TEXTURE_BINDING_2D: { __name: 'host texture' },
  SAMPLER_BINDING: { __name: 'host sampler' },
};

function canvasPass(
  samples: number,
  over: Partial<RhiColorAttachment>,
  options: FakeGlOptions = {},
) {
  const on = new Set(['BLEND', 'DEPTH_TEST']);
  const fake = setup({
    ...options,
    size: [10, 7],
    parameters: { ...HOST, SAMPLES: samples, ...options.parameters },
    returns: { isEnabled: (cap) => on.has(fake.named(cap as number)), ...options.returns },
  });
  const pass = () =>
    recorded(fake, (d) => ({
      colorAttachments: [
        colour(d),
        {
          view: d.createView(d.currentTexture(fake.device.fromNative('canvas', fake.gl)!)),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
          ...over,
        },
      ],
    }));
  return { fake, pass };
}

describe('a pass into a multisampled canvas on WebGL2 (#2717)', () => {
  it('ends with a full-screen draw of the texture of the canvas, and no blit', () => {
    const { pass } = canvasPass(4, {});
    const { end } = pass();
    expect(end.filter((c) => c.startsWith('blitFramebuffer('))).toEqual([]);
    const draw = at(end, 'drawArrays(TRIANGLES,0,3)');
    expect(draw).toBeGreaterThan(0);
    const target = end
      .slice(0, draw)
      .filter((c) => /^bindFramebuffer\((DRAW_)?FRAME/.test(c))
      .at(-1);
    expect(target).toBe('bindFramebuffer(FRAMEBUFFER,null)');
    expect(end.slice(0, draw)).toEqual(
      expect.arrayContaining(['viewport(0,0,10,7)', 'disable(BLEND)', 'disable(DEPTH_TEST)']),
    );
    expect(end.slice(0, draw)).not.toContain('disable(CULL_FACE)');
  });

  it('gives back each state that the draw set', () => {
    const { pass } = canvasPass(4, {});
    const { end } = pass();
    expect(end.slice(at(end, 'drawArrays(') + 1)).toEqual([
      'useProgram(null)',
      'bindVertexArray(host vertex array)',
      'bindTexture(TEXTURE_2D,host texture)',
      'bindSampler(0,host sampler)',
      'activeTexture(7)',
      'enable(BLEND)',
      'enable(DEPTH_TEST)',
      'viewport(1,2,30,40)',
      expect.stringMatching(/^bindFramebuffer\(FRAMEBUFFER,fbo/),
      'viewport(1,2,30,40)',
      'depthRange(0,1)',
      'blendColor(0,0,0,0)',
      'bindFramebuffer(FRAMEBUFFER,null)',
    ]);
  });

  it('fills the triangle of the copy under a polygon mode of the host, and gives the mode back', () => {
    const modes: unknown[] = [];
    const { fake, pass } = canvasPass(
      4,
      {},
      {
        extensions: {
          WEBGL_polygon_mode: {
            POLYGON_MODE_WEBGL: 0x0b40,
            FILL_WEBGL: 0x1b02,
            polygonModeWEBGL: (_face: number, mode: number) =>
              modes.push([mode, fake.of('drawArrays').length]),
          },
        },
        parameters: { [String(0x0b40)]: 0x1b01 },
      },
    );
    pass();
    expect(modes).toEqual([
      [0x1b02, 0],
      [0x1b01, 1],
    ]);
  });

  it('makes one vertex array and one program for many passes', () => {
    const { fake, pass } = canvasPass(4, {});
    pass();
    pass();
    expect(fake.of('createVertexArray')).toHaveLength(1);
    expect(fake.of('createProgram')).toHaveLength(1);
  });

  it('asks for the samples once, and keeps the blit where the canvas has none', () => {
    const { fake, pass } = canvasPass(0, {});
    pass();
    const { end } = pass();
    expect(fake.calls.filter((c) => c === 'getParameter(SAMPLES)')).toHaveLength(1);
    expect(end.filter((c) => c.startsWith('drawArrays('))).toEqual([]);
    expect(end).toContain('blitFramebuffer(0,0,10,7,0,7,10,0,COLOR_BUFFER_BIT,NEAREST)');
  });

  it.each([
    [undefined, undefined, 'RGBA8'],
    [undefined, { alpha: true }, 'RGBA8'],
    [undefined, { alpha: false }, 'RGB8'],
    ['RGB8', { alpha: false }, 'RGB8'],
    ['SRGB8_ALPHA8', { alpha: true }, 'SRGB8_ALPHA8'],
  ])('loads a canvas of %p and %p through a texture of its format', (own, attributes, format) => {
    const { pass } = canvasPass(
      4,
      { loadOp: 'load' },
      {
        ...(own === undefined ? {} : { bufferFormat: own }),
        returns: { getContextAttributes: () => attributes },
      },
    );
    pass();
    const { begin } = pass();
    const made = at(begin, `texStorage2D(TEXTURE_2D,1,${format},10,7)`);
    const copied = at(begin, 'copyTexSubImage2D(TEXTURE_2D,0,0,0,0,0,10,7)');
    const flipped = at(begin, 'blitFramebuffer(0,0,10,7,0,7,10,0,COLOR_BUFFER_BIT,NEAREST)');
    expect(made).toBeGreaterThan(0);
    expect(copied).toBeGreaterThan(made);
    expect(flipped).toBeGreaterThan(copied);
    expect(begin[copied + 1]).toBe('bindTexture(TEXTURE_2D,host texture)');
    expect(begin.filter((c) => c.startsWith('deleteTexture('))).toHaveLength(1);
  });
});
