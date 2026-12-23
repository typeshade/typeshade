import { describe, expect, it } from 'bun:test';
import type { FragmentEntry } from '../../core/fragment-entry.js';
import type { GeneratedCpu } from '../../core/host-entry.js';
import { FRAGMENT, fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { webgl2Painter } from './draw-painters.js';
import type { Frame } from './draw-frame.js';

const CPU = { F: {}, $: {} } as unknown as GeneratedCpu;
const FRAME = {
  residents: new Map(),
  bytes: new Map(),
  samplers: new Map(),
  images: new Map(),
} as unknown as Frame;

const ENTRY: FragmentEntry = {
  name: 'shade',
  fn: 'fs',
  wgsl: '@fragment fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> { return p; }',
  params: ['position'],
  out: null,
  bindings: [],
  gl: { frag: FRAGMENT, blocks: {}, samplers: {} },
};

const LOST =
  'shade(): the WebGL2 context is lost. Call preventDefault() in a "webglcontextlost" listener of its canvas, and call again after "webglcontextrestored".';

const task = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const fake = fakeGl();
  const painter = webgl2Painter(fake.gl);
  const draw = async (): Promise<string> => {
    const start = fake.calls.length;
    await painter.prepare(ENTRY, CPU);
    await painter.paint(ENTRY, CPU, FRAME);
    const calls = fake.calls.slice(start);
    expect(calls.filter((c) => c.startsWith('drawArraysInstanced('))).toHaveLength(1);
    return calls.find((c) => /^useProgram\(program/.test(c))!;
  };
  return { fake, draw };
}

describe('a call-layer draw on a WebGL2 context that is lost and restored (#2718)', () => {
  it('refuses while the context is lost, before the event and after it', async () => {
    const { fake, draw } = setup();
    await draw();
    fake.lose();
    const calls = fake.calls.length;
    await expect(draw()).rejects.toThrow(LOST);
    await task();
    await expect(draw()).rejects.toThrow(LOST);
    expect(fake.calls.slice(calls)).toEqual(['isContextLost()', 'isContextLost()']);
  });

  it('makes each object again after a restore, once', async () => {
    const { fake, draw } = setup();
    const before = await draw();
    expect(await draw()).toBe(before);
    fake.lose();
    await task();
    fake.restore();
    const made = fake.of('createFramebuffer').length;
    const after = await draw();
    expect(after).not.toBe(before);
    expect(await draw()).toBe(after);
    expect(fake.of('createFramebuffer').length).toBe(made * 2);
  });

  it('draws after a restore when the first call met the lost context', async () => {
    const { fake, draw } = setup();
    fake.lose();
    await expect(draw()).rejects.toThrow(LOST);
    await task();
    fake.restore();
    await draw();
  });

  it('draws with new objects when the loss and the restore fall between prepare and paint', async () => {
    const { fake, draw } = setup();
    const before = await draw();
    const painter = webgl2Painter(fake.gl);
    await painter.prepare(ENTRY, CPU);
    fake.lose();
    fake.restore();
    const start = fake.calls.length;
    await painter.paint(ENTRY, CPU, FRAME);
    const used = fake.calls.slice(start).filter((c) => /^useProgram\(program/.test(c));
    expect(new Set(used).size).toBe(1);
    expect(used[0]).not.toBe(before);
  });

  it('refuses the draw when the context is lost inside the pass', async () => {
    const fake = fakeGl({ returns: { drawArraysInstanced: () => fake.lose() } });
    const painter = webgl2Painter(fake.gl);
    await painter.prepare(ENTRY, CPU);
    await expect((async () => painter.paint(ENTRY, CPU, FRAME))()).rejects.toThrow(LOST);
  });

  it('refuses the draw in the same words when the canvas is multisampled (#2717)', async () => {
    let lost = false;
    const alive = (): true | null => (lost ? null : true);
    const fake = fakeGl({
      parameters: { SAMPLES: 4 },
      returns: {
        getShaderParameter: alive,
        getProgramParameter: alive,
        drawArraysInstanced: () => {
          lost = true;
          fake.lose();
        },
      },
    });
    const painter = webgl2Painter(fake.gl);
    await painter.prepare(ENTRY, CPU);
    await expect((async () => painter.paint(ENTRY, CPU, FRAME))()).rejects.toThrow(LOST);
  });

  it('refuses the draw in the same words when the loss makes a call of the draw throw', async () => {
    const fake = fakeGl({
      parameters: { SAMPLES: 4 },
      returns: {
        isEnabled: () => {
          fake.lose();
          throw new Error('a call on a lost context');
        },
      },
    });
    const painter = webgl2Painter(fake.gl);
    await painter.prepare(ENTRY, CPU);
    await expect((async () => painter.paint(ENTRY, CPU, FRAME))()).rejects.toThrow(LOST);
  });

  it('gives the error of its pass to the caller, and the state back to the host, with no copy to the canvas (#2743)', async () => {
    const fake = fakeGl({
      returns: {
        drawArraysInstanced: () => {
          throw new TypeError('the pass failed');
        },
      },
    });
    const painter = webgl2Painter(fake.gl);
    await painter.prepare(ENTRY, CPU);
    await expect((async () => painter.paint(ENTRY, CPU, FRAME))()).rejects.toThrow(
      'the pass failed',
    );
    expect(fake.of('blitFramebuffer')).toEqual([]);
    const calls = fake.calls.filter((c) => c !== 'isContextLost()');
    expect(calls.slice(-4).map((c) => c.split('(')[0])).toEqual([
      'viewport',
      'depthRange',
      'blendColor',
      'bindFramebuffer',
    ]);
    expect(calls.at(-1)).toBe('bindFramebuffer(FRAMEBUFFER,null)');
  });
});
