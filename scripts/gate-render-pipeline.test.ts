import { describe, expect, it } from 'bun:test';
import { compile, emitModule } from '../src/index.js';
import type { ModuleDecl } from '../src/index.js';
import {
  FULLSCREEN_VERTEX_GLSL,
  FULLSCREEN_VERTEX_NAME,
  FULLSCREEN_VERTEX_WGSL,
} from '../src/core/fullscreen-vertex.js';
import { shadeExamples } from '../examples/_shade.js';
import { renderPairOf } from './gate-render-pipeline.js';

const moduleOf = (source: string): ModuleDecl => {
  const { diagnostics, module } = compile(`"use typeshade";\n${source}`, {
    fileName: 'probe.shade.ts',
  });
  expect(diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return module;
};

const FRAGMENT_ONLY = moduleOf(`
declare const size: uniform<vec2>;

@fragment
export function fs(p: builtin<"position">): vec4 {
  return vec4(p.x / size.x, p.y / size.y, 0, 1);
}
`);

describe('the render pair the compile gate builds for a fragment-only module', () => {
  const wgsl = emitModule(FRAGMENT_ONLY);

  it('registered renderable, links the runtime vertex and builds a pipeline from it', () => {
    const pair = renderPairOf(FRAGMENT_ONLY, true, wgsl);
    expect(pair.glsl?.vertex).toBe(FULLSCREEN_VERTEX_GLSL);
    expect(pair.glsl?.fragment).toContain('void main()');
    expect(pair.pipeline).toEqual({
      vertexEntry: FULLSCREEN_VERTEX_NAME,
      fragmentEntry: 'fs',
      buffers: [],
      targets: [{ format: 'rgba8unorm' }],
    });
    expect(pair.pipelineWgsl).toBe(`${wgsl}\n${FULLSCREEN_VERTEX_WGSL}\n`);
    expect(pair.pipelineWgsl).toContain(`fn ${FULLSCREEN_VERTEX_NAME}(`);
  });

  it('registered non-renderable, builds no pair', () => {
    const pair = renderPairOf(FRAGMENT_ONLY, false, wgsl);
    expect(pair.glsl).toBeNull();
    expect(pair.pipeline).toBeNull();
    expect(pair.pipelineSkip).toBe('no vertex + fragment pair');
    expect(pair.pipelineWgsl).toBeUndefined();
  });

  it('with a located fragment input, builds no pipeline and says why', () => {
    const located = moduleOf(`
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  return vec4(uv, 0, 1);
}
`);
    const pair = renderPairOf(located, true, emitModule(located));
    expect(pair.pipeline).toBeNull();
    expect(pair.pipelineSkip).toContain('which is no builtin');
  });
});

describe('the render pair the compile gate builds for a vertex + fragment module', () => {
  it('uses the module own vertex entry and its own text', () => {
    const module = shadeExamples.find((e) => e.id === 'hello')!.module;
    const text = emitModule(module);
    const pair = renderPairOf(module, true, text);
    expect(pair.pipeline?.vertexEntry).toBe('vs');
    expect(pair.pipelineWgsl).toBeUndefined();
    expect(pair.glsl?.vertex).not.toBe(FULLSCREEN_VERTEX_GLSL);
  });
});
