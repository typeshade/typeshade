import { describe, expect, it } from 'bun:test';
import { compile, emitGlslModule, emitModule } from '../src/index.js';
import type { ModuleDecl } from '../src/index.js';
import { FULLSCREEN_VERTEX_GLSL, FULLSCREEN_VERTEX_WGSL } from '../src/core/fullscreen-vertex.js';
import { shadeExamples } from './_shade.js';
import { glslPair, isFragmentOnly, pipelineWgsl, suppliedVertexRefusal } from './_pair.js';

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

const PAIR = shadeExamples.find((e) => e.id === 'hello')!.module;

describe('a module with a fragment entry and no vertex entry', () => {
  it('is fragment-only, and a vertex + fragment pair is not', () => {
    expect(isFragmentOnly(FRAGMENT_ONLY)).toBe(true);
    expect(isFragmentOnly(PAIR)).toBe(false);
  });

  it('draws with the runtime fullscreen vertex in GLSL', () => {
    const pair = glslPair(FRAGMENT_ONLY);
    expect(pair.vertex).toBe(FULLSCREEN_VERTEX_GLSL);
    expect(pair.vertex).toContain('void main()');
    expect(pair.fragment).toBe(emitGlslModule(FRAGMENT_ONLY, 'fragment'));
    expect(pair.fragment).toContain('void main()');
  });

  it('draws with the runtime fullscreen vertex in WGSL', () => {
    const wgsl = emitModule(FRAGMENT_ONLY);
    expect(pipelineWgsl(FRAGMENT_ONLY, wgsl)).toBe(`${wgsl}\n${FULLSCREEN_VERTEX_WGSL}\n`);
  });

  it('is drawable when its fragment entry reads builtins only', () => {
    expect(suppliedVertexRefusal(FRAGMENT_ONLY)).toBeNull();
  });

  it('is refused when its fragment entry reads a located input', () => {
    const located = moduleOf(`
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  return vec4(uv, 0, 1);
}
`);
    expect(isFragmentOnly(located)).toBe(true);
    expect(suppliedVertexRefusal(located)).toContain('which is no builtin');
  });

  it('is refused when it has two fragment entries', () => {
    const two = moduleOf(`
@fragment
export function a(p: builtin<"position">): vec4 {
  return p;
}

@fragment
export function b(p: builtin<"position">): vec4 {
  return p;
}
`);
    expect(suppliedVertexRefusal(two)).toContain('2 fragment entries');
  });
});

describe('a module with a vertex entry', () => {
  it('keeps its own emitted stages', () => {
    const pair = glslPair(PAIR);
    expect(pair.vertex).toBe(emitGlslModule(PAIR, 'vertex'));
    expect(pair.fragment).toBe(emitGlslModule(PAIR, 'fragment'));
    const wgsl = emitModule(PAIR);
    expect(pipelineWgsl(PAIR, wgsl)).toBe(wgsl);
  });
});
