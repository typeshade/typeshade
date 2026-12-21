import { describe, expect, it, vi } from 'bun:test';
import type { GeneratedCpu } from '../../core/host-entry.js';
import type { FragmentEntry } from '../../core/fragment-entry.js';
import {
  FULLSCREEN_VERTEX_GLSL,
  FULLSCREEN_VERTEX_NAME,
  FULLSCREEN_VERTEX_WGSL,
} from '../../core/fullscreen-vertex.js';
import { loadGlsl, type GlSource } from '../../core/gl-source.js';
import { VERTEX, drawManifestOf } from './draw-manifest.js';

const ENTRY: FragmentEntry = {
  name: 'shade',
  fn: 'fs',
  wgsl: '@fragment fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> { return p; }',
  params: ['position'],
  out: null,
  bindings: [],
  gl: { frag: '#version 300 es\nvoid main() {}\n', blocks: {}, samplers: {} },
};

const CPU = { F: {}, $: {} } as unknown as GeneratedCpu;

describe('the manifest of a fragment entry the runtime draws', () => {
  it('names the fullscreen vertex that the registry and the compile gate check', () => {
    expect(VERTEX).toBe(FULLSCREEN_VERTEX_NAME);
  });

  it('appends the fullscreen vertex to the WGSL', () => {
    const pack = drawManifestOf(ENTRY, CPU, 'webgpu');
    expect(pack.wgsl).toBe(`${ENTRY.wgsl}\n${FULLSCREEN_VERTEX_WGSL}\n`);
    expect(pack.entries.map((e) => e.name)).toEqual([FULLSCREEN_VERTEX_NAME, 'shade']);
  });

  it('links the fullscreen vertex to the GLSL fragment on WebGL2', () => {
    const { gl } = drawManifestOf(ENTRY, CPU, 'webgl2');
    const vertex = gl?.vertices?.[FULLSCREEN_VERTEX_NAME];
    const draw = gl?.draws?.['shade'];
    expect(vertex !== undefined && 'vertex' in vertex ? vertex.vertex : null).toBe(
      FULLSCREEN_VERTEX_GLSL,
    );
    expect<unknown>(draw !== undefined && 'fragment' in draw ? draw.fragment : null).toBe(
      ENTRY.gl?.frag,
    );
  });

  it('reads the GLSL of a lazy face only after the module has loaded, and only on WebGL2', async () => {
    const load = vi.fn(async () => ({ f0: 'lazy fragment' }));
    const source: GlSource = { load, key: 'f0' };
    const lazy: FragmentEntry = { ...ENTRY, gl: { ...ENTRY.gl!, frag: source } };
    expect(drawManifestOf(lazy, CPU, 'webgpu').gl).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
    expect(() => drawManifestOf(lazy, CPU, 'webgl2')).toThrow(/GLSL not loaded/);
    await loadGlsl(source);
    const draw = drawManifestOf(lazy, CPU, 'webgl2').gl?.draws?.['shade'];
    expect(draw !== undefined && 'fragment' in draw ? draw.fragment : null).toBe('lazy fragment');
  });
});
