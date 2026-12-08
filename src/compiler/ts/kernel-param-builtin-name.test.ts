// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bothTake } from '../../testing/both-halves.js';
import { reflect } from '../../core/reflect.js';
import { WGSL_PREDECLARED } from '../../core/reserved-words.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const HEADER = '"use typeshade";\n';

interface GlLoop {
  glsl: string;
  reads: { param: string; name: string; glsl: string }[];
  uniforms: { name: string; glsl: string }[];
}

function kernelOf(source: string, fuse: boolean): { wgsl: string; loop: GlLoop } {
  bothTake(HEADER + source);
  const face = hostFace(HEADER + source, { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const kernel = face.exports?.find((e) => e.kind === 'kernel')?.face as unknown as {
    gpu: { wgsl: string };
    gl: { loops: GlLoop[] };
  };
  return { wgsl: kernel.gpu.wgsl, loop: kernel.gl.loops[0]! };
}

const readsKernel = (name: string, extra = ''): string => `const K: f32 = sqrt(-1.);
${extra}export function addK(out: array<f32>, ${name}: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = ${name}[i] + K; }
}
`;

const declares = (glsl: string, type: string, name: string): boolean =>
  new RegExp(`^uniform ${type} ${name};$`, 'mu').test(glsl);

describe('a kernel array parameter named like a GLSL builtin function (#2052)', () => {
  for (const name of ['sqrt', 'mix', 'texelFetch', 'floatBitsToUint', 'textureSize', 'clamp']) {
    for (const fuse of [false, true]) {
      it(`${name}${fuse ? ' on the fuse path' : ''}: the sampler is respelled, the host finds it`, () => {
        const { wgsl, loop } = kernelOf(readsKernel(name), fuse);
        const read = loop.reads[0]!;
        expect(read).toMatchObject({ param: name, name, glsl: `${name}_` });
        expect(declares(loop.glsl, 'sampler2D', `${name}_`)).toBe(true);
        expect(declares(loop.glsl, 'sampler2D', name)).toBe(false);
        expect(loop.glsl).toContain('sqrt(_c');
        expect(wgsl.includes(`${name}_: array<f32>;`)).toBe(WGSL_PREDECLARED.has(name));
      });
    }
  }

  it('a scalar parameter is a uniform the host finds by its reported name', () => {
    const { loop } = kernelOf(
      `const K: f32 = sqrt(-1.);
export function addK(out: array<f32>, mix: f32): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = mix + K; }
}
`,
      false,
    );
    expect(loop.uniforms[0]).toMatchObject({ name: 'mix', glsl: 'mix_' });
    expect(declares(loop.glsl, 'float', 'mix_')).toBe(true);
    expect(declares(loop.glsl, 'float', 'mix')).toBe(false);
  });

  it('a scalar parameter that GLSL cannot spell no longer drops the WebGL2 face', () => {
    const { loop } = kernelOf(
      `export function scale(out: array<f32>, gl_k: f32): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = gl_k; }
}
`,
      false,
    );
    expect(loop.uniforms[0]).toMatchObject({ name: 'gl_k', glsl: 'ts_gl_k_' });
  });
});

describe('a kernel array parameter named like another name of the module', () => {
  const cases: readonly (readonly [string, string, string])[] = [
    ['a module constant', 'MC', 'const MC: f32 = 2.;\n'],
    ['a helper function', 'helper', 'function helper(x: f32): f32 { return x + 1.; }\n'],
    ['a struct', 'S', 'interface S { a: f32; }\nconst O: S = { a: 1. };\n'],
  ];
  for (const [what, name, extra] of cases) {
    it(`${what}: the sampler and the binding take their own spelling`, () => {
      const { loop } = kernelOf(readsKernel(name, extra), false);
      expect(loop.reads[0]!.glsl).toBe(`${name}_`);
      expect(declares(loop.glsl, 'sampler2D', `${name}_`)).toBe(true);
    });
  }
});

describe('a kernel array parameter named like a name the writer declares', () => {
  for (const name of ['_sfetch', 'typeshade_frag_pos', '_k', '_dispatch', '_out', '_start']) {
    it(`${name}: the sampler is respelled`, () => {
      const { loop } = kernelOf(readsKernel(name), false);
      expect(loop.reads[0]!.glsl).not.toBe(name);
      expect(declares(loop.glsl, 'sampler2D', loop.reads[0]!.glsl)).toBe(true);
      expect(declares(loop.glsl, 'sampler2D', name)).toBe(false);
    });
  }
});

describe('a resource of an entry module named like a GLSL builtin function (#2052)', () => {
  const entry = (decl: string): string => `const K: f32 = sqrt(-1.);
${decl}
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(sqrt[0] + K, 0, 0, 1); }
`;

  it('a storage binding is respelled on both targets', () => {
    const { result } = bothTake(HEADER + entry('declare const sqrt: storage<f32[]>;'));
    expect(result.wgsl).toContain('sqrt_');
    expect(declares(result.glsl!.fragment, 'sampler2D', 'sqrt_')).toBe(true);
    expect(result.glsl!.fragment).toContain('= sqrt(_c');
    const described = reflect(result.module).bindGroups[0]!.entries[0]!;
    expect(described).toMatchObject({ name: 'sqrt', emitted: 'sqrt_', emittedGlsl: 'sqrt_' });
  });

  it('a module constant named like a builtin the writer calls is respelled', () => {
    const { result } = bothTake(`${HEADER}const texelFetch: f32 = 2.;
declare const st: storage<f32[]>;
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(st[0] + texelFetch, 0, 0, 1); }
`);
    const fragment = result.glsl!.fragment;
    expect(fragment).toContain('texelFetch_');
    expect(fragment).toMatch(/return texelFetch\(t, /u);
  });
});

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("a kernel scalar parameter named like a field of the call's own uniform", () => {
  const program = (
    name: string,
    type: string,
  ): string => `export function f(out: array<f32>, src: array<f32>, ${name}: ${type}): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = src[i] + ${type === 'f32' ? name : `f32(${name})`}; }
}
`;

  for (const name of ['_start', '_n', '_in', '_out', '_off0', '_at0']) {
    for (const type of ['u32', 'i32', 'f32']) {
      it(`${name}: ${type} runs on no GPU tier and the CPU tier gives the value`, async () => {
        const source = HEADER + program(name, type);
        bothTake(source);
        const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
        expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
        const kernel = face.exports?.find((e) => e.kind === 'kernel')?.face as unknown as {
          gpu?: unknown;
          gl?: unknown;
          noGpu?: string;
        };
        expect(kernel.gpu).toBeUndefined();
        expect(kernel.gl).toBeUndefined();
        expect(kernel.noGpu).toContain(`the parameter "${name}"`);
        const dir = mkdtempSync(join(tmpdir(), 'typeshade-kernel-args-'));
        dirs.push(dir);
        writeFileSync(join(dir, 'm.shade.mjs'), face.code!);
        const loaded = (await import(pathToFileURL(join(dir, 'm.shade.mjs')).href)) as {
          f: (out: Float32Array, src: Float32Array, n: number) => Promise<void>;
        };
        const src = Float32Array.from([0.25, 1.75, 3.25]);
        const out = new Float32Array(3);
        await loaded.f(out, src, 100);
        expect([...out]).toEqual([100.25, 101.75, 103.25]);
      });
    }
  }

  it('_k: the uniform has one entry for the scalar, and the loop reads its own start', () => {
    const { loop } = kernelOf(program('_k', 'u32'), false);
    expect(loop.uniforms.map((u) => [u.name, u.glsl])).toEqual([
      ['_k', '_k_'],
      ['_start', '_start'],
    ]);
    expect(loop.glsl).toContain('uint i = (_start + uint(_k));');
    expect(declares(loop.glsl, 'uint', '_k_')).toBe(true);
  });
});
