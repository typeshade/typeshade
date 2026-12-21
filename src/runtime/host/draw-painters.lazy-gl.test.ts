import { describe, expect, it, vi } from 'bun:test';
import type { FragmentEntry } from '../../core/fragment-entry.js';
import type { GeneratedCpu } from '../../core/host-entry.js';
import type { GlSource } from '../../core/gl-source.js';
import { recordingGl } from '../testing/gl-names-fixtures.js';
import { webgl2Painter } from './draw-painters.js';

const CPU = { F: {}, $: {} } as unknown as GeneratedCpu;

const entryWith = (frag: GlSource): FragmentEntry => ({
  name: 'shade',
  fn: 'fs',
  wgsl: '@fragment fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> { return p; }',
  params: ['position'],
  out: null,
  bindings: [],
  gl: { frag, blocks: {}, samplers: {} },
});

describe('a WebGL2 draw of a fragment entry whose GLSL a face loads', () => {
  it('loads the module before it builds the program, and the program holds the text', async () => {
    const load = vi.fn(async () => ({
      f0: '#version 300 es\nprecision highp float;\nvoid main() {}\n',
    }));
    const { gl, calls } = recordingGl();
    const painter = await webgl2Painter(gl);
    expect(load).not.toHaveBeenCalled();
    await painter.prepare(entryWith({ load, key: 'f0' }), CPU);
    expect(load).toHaveBeenCalledTimes(1);
    const texts = calls.filter(([n]) => n === 'shaderSource').map(([, a]) => String(a[1]));
    expect(texts.some((t) => t.includes('void main() {}'))).toBe(true);
  });

  it('rejects the draw with the load error when the module cannot load', async () => {
    const failing: GlSource = {
      load: async () => {
        throw new Error('chunk 404');
      },
      key: 'f0',
    };
    const { gl, calls } = recordingGl();
    const painter = await webgl2Painter(gl);
    await expect(painter.prepare(entryWith(failing), CPU)).rejects.toThrow('chunk 404');
    expect(calls.some(([n]) => n === 'shaderSource')).toBe(false);
  });
});
