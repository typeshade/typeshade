// Verifies: Rule 3.1, Rule 10.3, Rule 12.3 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'vitest';
import { compile } from './compile.js';
import { TS_CODES } from './codes.js';
import { checkDocuments } from '../../language-service/check.js';

const CLIP_COLOR = `
"use typeshade";

interface Clip {
  pos: builtin<"position">;
}

interface Color {
  color: location<0, vec4>;
}

@vertex export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: vec4(0., 0., 0., 1.) };
}

@fragment export function fs(): Color {
  return { color: vec4(1., 0., 0., 1.) };
}
`;

const COMPUTE_ONLY = `
"use typeshade";

@compute([64]) export function main(gid: builtin<"global_invocation_id">): void {
  const x = gid.x;
}
`;

const VERTEX_ONLY = `
"use typeshade";

interface Clip {
  pos: builtin<"position">;
}

@vertex export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: vec4(0., 0., 0., 1.) };
}
`;

const FRAGMENT_ONLY = `
"use typeshade";

interface Color {
  color: location<0, vec4>;
}

@fragment export function fs(): Color {
  return { color: vec4(1., 0., 0., 1.) };
}
`;

const RENDER_PLUS_COMPUTE =
  CLIP_COLOR +
  `
@compute([1]) export function cs(g: builtin<"global_invocation_id">): void {
  const x = g.x;
}
`;

const RENDER_READS_COMPUTE_OUTPUT = `
"use typeshade";
declare const img: storage<array<f32>, "read_write">;
declare const acc: storage<array<atomic<u32>, 1>, "read_write">;

interface Clip {
  pos: builtin<"position">;
}

interface Color {
  color: location<0, vec4>;
}

@vertex export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: vec4(0., 0., 0., 1.) };
}

@fragment export function fs(p: builtin<"position">): Color {
  return { color: vec4(img[u32(p.x)], 0., 0., 1.) };
}

@compute([4]) export function cs(g: builtin<"global_invocation_id">): void {
  atomicAdd(acc[0], 1);
  img[g.x] = 2.;
}
`;

const RENDER_PLUS_TEXTURE_COMPUTE =
  CLIP_COLOR +
  `
declare const t: texture_storage_2d<"rgba8snorm", "write">;
@compute([4]) export function cs(g: builtin<"global_invocation_id">): void {
  textureStore(t, vec2<i32>(i32(g.x), 0), vec4<f32>(1., 0., 0., 1.));
}
`;

const GLSL_UNSUPPORTED_BINDING = `
"use typeshade";
declare const m: storage<array<mat4, 2>>;

interface Clip {
  pos: builtin<"position">;
}

interface Color {
  color: location<0, vec4>;
}

@vertex export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: vec4(0., 0., 0., 1.) };
}

@fragment export function fs(): Color {
  return { color: m[0][0] };
}
`;

const TYPE_ERROR = `
"use typeshade";
export function f(a: f32, b: i32): f32 {
  return a + b;
}
`;

const BACKEND_THROW = `
"use typeshade";
export const K: f32 = 1e400;
`;

const BACKEND_THROW_READ = `
"use typeshade";
export const K: f32 = 1e400;
export function f(): f32 { return K * 2.; }
`;

const errorsOf = (s: ReturnType<typeof compile>) =>
  s.diagnostics.filter((d) => d.category === 'error');

describe('compile() contract', () => {
  it('yields wgsl and glsl for a vertex+fragment module, and eval runs', () => {
    const s = compile(CLIP_COLOR);
    expect(errorsOf(s)).toEqual([]);
    expect(s.wgsl).toMatch(/@vertex/);
    expect(s.wgsl).toMatch(/@fragment/);
    expect(s.glsl?.vertex).toMatch(/#version 300 es/);
    expect(s.glsl?.fragment).toMatch(/#version 300 es/);
    expect((s.eval('fs') as { color: number[] }).color).toEqual([1, 0, 0, 1]);
  });

  it('yields wgsl but no glsl and no warning for a compute-only module', () => {
    const s = compile(COMPUTE_ONLY);
    expect(s.diagnostics).toEqual([]);
    expect(s.wgsl).toMatch(/@compute/);
    expect(s.glsl).toBeUndefined();
  });

  it('yields wgsl and glsl for a vertex-only module', () => {
    const s = compile(VERTEX_ONLY);
    expect(s.diagnostics).toEqual([]);
    expect(s.wgsl).toMatch(/@vertex/);
    expect(s.glsl?.vertex).toMatch(/#version 300 es/);
    expect(s.glsl?.fragment).toMatch(/#version 300 es/);
  });

  it('yields wgsl and glsl for a fragment-only module, and eval runs', () => {
    const s = compile(FRAGMENT_ONLY);
    expect(s.diagnostics).toEqual([]);
    expect(s.wgsl).toMatch(/@fragment/);
    expect(s.glsl?.fragment).toMatch(/#version 300 es/);
    expect((s.eval('fs') as { color: number[] }).color).toEqual([1, 0, 0, 1]);
  });

  it('emits the GLSL of a render+compute module, whose compute entry runs as a pass program', () => {
    const s = compile(RENDER_PLUS_COMPUTE);
    expect(s.diagnostics).toEqual([]);
    expect(s.wgsl).toMatch(/@compute/);
    expect(s.glsl?.fragment).toMatch(/void main\(\)/);
    expect(s.glsl?.fragment).not.toMatch(/\bcs\b/);
    expect((s.eval('fs') as { color: number[] }).color).toEqual([1, 0, 0, 1]);
  });

  it('keeps the wgsl of a render+compute module when only the GLSL backend cannot emit it', () => {
    const s = compile(
      RENDER_PLUS_COMPUTE.replace(
        '"use typeshade";',
        '"use typeshade";\ndeclare const k: uniform<array<vec4, 2>>;',
      ).replace('vec4(1., 0., 0., 1.)', 'k[0]'),
    );
    expect(errorsOf(s)).toEqual([]);
    expect(s.wgsl).toMatch(/@compute/);
    expect(s.glsl).toBeUndefined();
    expect(s.diagnostics.map((d) => [d.code, d.category])).toEqual([[TS_CODES.BACKEND, 'warning']]);
    expect(s.diagnostics[0]!.message).toMatch(/uniform binding 'k' must be a struct/);
  });

  it('reads, in the render programs, the storage only its compute entry writes', () => {
    const s = compile(RENDER_READS_COMPUTE_OUTPUT);
    expect(s.diagnostics).toEqual([]);
    expect(s.glsl?.fragment).toMatch(/sampler2D img/);
    expect(s.glsl?.fragment).not.toMatch(/\bacc\b/);
  });

  it('warns, and keeps the GLSL, when a compute entry has no pass program (Rule 10.3)', () => {
    const s = compile(RENDER_PLUS_TEXTURE_COMPUTE);
    expect(errorsOf(s)).toEqual([]);
    expect(s.glsl).toBeDefined();
    expect(s.diagnostics.map((d) => [d.code, d.category])).toEqual([[TS_CODES.BACKEND, 'warning']]);
    expect(s.diagnostics[0]!.message).toBe(
      'Backend emit failed: compute entry \'cs\' has no WebGL2 pass program: it reaches the texture_storage_2d<rgba8snorm, write> "t", a format that is not supported yet on the WebGL2 tier (Rule 10.5)',
    );
  });

  it('words the missing pass program the same in the editor (Rule 12.7)', () => {
    const gap =
      'compute entry \'cs\' has no WebGL2 pass program: it reaches the texture_storage_2d<rgba8snorm, write> "t", a format that is not supported yet on the WebGL2 tier (Rule 10.5)';
    const editor = checkDocuments([
      { path: 'a.shade.ts', uri: '/p/a.shade.ts', text: RENDER_PLUS_TEXTURE_COMPUTE },
    ]).diagnostics.filter((d) => d.code === TS_CODES.BACKEND);
    expect(editor).toHaveLength(1);
    expect(editor[0]!.message).toContain(gap);
    expect(compile(RENDER_PLUS_TEXTURE_COMPUTE).diagnostics[0]!.message).toContain(gap);
  });

  it('keeps the wgsl of a vertex+fragment module whose binding the GLSL backend cannot spell', () => {
    const s = compile(GLSL_UNSUPPORTED_BINDING);
    expect(errorsOf(s)).toEqual([]);
    expect(s.wgsl).toMatch(/var<storage/);
    expect(s.glsl).toBeUndefined();
    expect(s.diagnostics.map((d) => [d.code, d.category])).toEqual([[TS_CODES.BACKEND, 'warning']]);
    expect(s.diagnostics[0]!.message).toMatch(/storage binding 'm'/);
  });

  it('yields diagnostics and no shader text for a type error, and eval throws with the message', () => {
    const s = compile(TYPE_ERROR);
    const errors = errorsOf(s);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]!.code).toBe(TS_CODES.TYPE_MISMATCH);
    expect(s.wgsl).toBeUndefined();
    expect(s.glsl).toBeUndefined();
    expect(s.module.funcs.map((f) => f.name)).toEqual(['f']);
    const first = errors[0]!;
    expect(() => s.eval('f', [1, 2])).toThrow(first.message);
    expect(() => s.eval('f', [1, 2])).toThrow(`${first.fileName}:${first.line}:${first.character}`);
    expect(() => s.eval('f', [1, 2])).toThrow(first.code!);
  });

  it('yields one MISSING_DIRECTIVE error and no shader text for a source without the directive', () => {
    const s = compile('export function f(): f32 { return 1.; }');
    expect(s.diagnostics.map((d) => [d.code, d.category])).toEqual([
      [TS_CODES.MISSING_DIRECTIVE, 'error'],
    ]);
    expect(s.wgsl).toBeUndefined();
    expect(s.glsl).toBeUndefined();
    expect(s.module.funcs).toEqual([]);
    expect(() => s.eval('f')).toThrow(/use typeshade/);
  });

  it('converts a backend throw on a front-end-clean module into a BACKEND diagnostic', () => {
    let s: ReturnType<typeof compile> | undefined;
    expect(() => {
      s = compile(BACKEND_THROW);
    }).not.toThrow();
    expect(s!.diagnostics.map((d) => [d.code, d.category])).toEqual([[TS_CODES.BACKEND, 'error']]);
    expect(s!.diagnostics[0]!.message).toMatch(/Backend emit failed/);
    expect(s!.diagnostics[0]!.message).toMatch(/SD0017/);
    expect(s!.diagnostics[0]!.line).toBe(2);
    expect(s!.wgsl).toBeUndefined();
    expect(s!.glsl).toBeUndefined();
    expect(() => s!.eval('K')).toThrow(/Backend emit failed/);
  });

  it('reports an emitModule throw on a const a function reads, instead of emitting the functions alone', () => {
    const s = compile(BACKEND_THROW_READ);
    expect(s.diagnostics.map((d) => [d.code, d.category])).toEqual([[TS_CODES.BACKEND, 'error']]);
    expect(s.diagnostics[0]!.message).toMatch(/SD0017/);
    expect(s.wgsl).toBeUndefined();
    expect(s.glsl).toBeUndefined();
    expect(() => s.eval('f')).toThrow(/Backend emit failed/);
  });

  it('reports a backend throw the front end already caught as that same diagnostic, once', () => {
    const s = compile(`"use typeshade";\nexport function f(): f32 { return 1e400; }`);
    expect(s.diagnostics.map((d) => d.code)).toEqual([TS_CODES.BACKEND]);
    expect(s.wgsl).toBeUndefined();
    expect(s.glsl).toBeUndefined();
  });
});
