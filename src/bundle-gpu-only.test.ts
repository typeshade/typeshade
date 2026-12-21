// Verifies: Rule 11.7, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { typeshade, type TypeshadeViteOptions } from './vite.js';

const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SHADER = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
export function helper(x: f32): f32 { return x * 3.; }
export const LIMIT: f32 = 4.5;
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const CPU_ONLY = `"use typeshade";
export function gathered(xs: array<u32>, s: Set<u32>) {
  for (let i: u32 = 0; i < xs.length; i++) { s.add(xs[i]); }
  for (let i: u32 = 0; i < xs.length; i++) { s.add(i); }
}
export function helper(x: f32): f32 { return x * 3.; }
`;

const PAGE = (shader: string, names: string): string => `
import { createDevice } from ${JSON.stringify(join(import.meta.dirname, 'runtime.ts'))};
import { ${names} } from './${shader}';
const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
console.log(${names}, device);
`;

interface Chunk {
  readonly type: string;
  readonly fileName: string;
  readonly code: string;
  readonly modules: Readonly<Record<string, { readonly renderedLength: number }>>;
}

interface Built {
  readonly modules: readonly string[];
  readonly code: string;
  readonly chunks: number;
  readonly dir: string;
}

function project(files: Record<string, string>): string {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-gpu-only-'));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

async function build(
  dir: string,
  options: TypeshadeViteOptions,
  splitting: boolean,
  write = false,
): Promise<Built> {
  const { build: viteBuild } = await import('vite');
  const out = (await viteBuild({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    plugins: [typeshade(options)],
    resolve: {
      alias: {
        'typeshade/runtime/internal': join(import.meta.dirname, 'runtime-internal.ts'),
        'typeshade/fuse': join(import.meta.dirname, 'fuse.ts'),
      },
    },
    build: {
      write,
      outDir: join(dir, 'out'),
      minify: true,
      target: 'es2022',
      rollupOptions: {
        input: join(dir, 'main.ts'),
        output: { format: 'es', inlineDynamicImports: !splitting },
      },
    },
  })) as unknown as { output: Chunk[] } | { output: Chunk[] }[];
  const chunks = (Array.isArray(out) ? out[0]! : out).output.filter((o) => o.type === 'chunk');
  return {
    modules: chunks.flatMap((c) => Object.keys(c.modules)).map((m) => m.replaceAll('\\', '/')),
    code: chunks.map((c) => c.code).join('\n'),
    chunks: chunks.length,
    dir,
  };
}

const CPU_MODULES = [
  /\/src\/rhi\/cpu\.ts$/,
  /\/src\/rhi\/cpu\/(?!format\.ts|mipmaps\.ts)[a-z-]+\.ts$/,
  /\/src\/core\/cpu-runtime\/builtin-tables\.ts$/,
  /\/src\/core\/libm\//,
  /\/src\/core\/cpu-codegen-full-runtime\.ts$/,
];

const holding = (b: Built, pattern: RegExp): string[] => b.modules.filter((m) => pattern.test(m));

describe.each([
  ['a splitting bundler', true],
  ['a bundler that does not split', false],
])('a page of %s (change 0195, Rules 11.7, 11.11)', (_label, splitting) => {
  const dir = project({
    'lights.shade.ts': SHADER,
    'main.ts': PAGE('lights.shade.ts', 'scale, paint, helper, LIMIT'),
  });
  let whole: Built;
  let gpu: Built;
  let listed: Built;

  it('builds with every tier by default, and holds the CPU runtime, the libm and the CPU tier', async () => {
    whole = await build(dir, {}, splitting);
    for (const pattern of CPU_MODULES)
      expect(holding(whole, pattern), String(pattern)).not.toEqual([]);
    expect(whole.code).toContain('4.5');
  }, 120_000);

  it("builds the same page with tiers ['webgpu', 'webgl2'] and holds none of them", async () => {
    gpu = await build(dir, { tiers: ['webgpu', 'webgl2'] }, splitting);
    for (const pattern of CPU_MODULES) expect(holding(gpu, pattern), String(pattern)).toEqual([]);
    expect(gpu.modules.some((m) => /\/src\/runtime\/host\/draw-runtimes\.ts$/.test(m))).toBe(true);
    expect(gpu.modules.some((m) => m.startsWith('\0typeshade-no-cpu:'))).toBe(true);
  }, 120_000);

  it('leaves out the CPU form of each kernel and entry, and keeps the host form', () => {
    expect(whole.code).toMatch(/\bscale\b[^;]{0,40}function/);
    expect(gpu.code).not.toContain('$io0');
    expect(gpu.code).toContain('arrayLength');
    expect(gpu.code).toContain('4.5');
    const sizeOf = (b: Built): number => b.code.length;
    expect(sizeOf(whole) - sizeOf(gpu)).toBeGreaterThan(40_000);
  });

  it('keeps the whole build when the list names the CPU tier', async () => {
    listed = await build(dir, { tiers: ['webgpu', 'webgl2', 'cpu'] }, splitting);
    expect(listed.code).toBe(whole.code);
  }, 120_000);
});

describe('the host form of a build with no CPU tier runs (Rules 8.20, 8.21)', () => {
  it('calls an exported helper and reads an exported constant on the host', async () => {
    const dir = project({
      'lights.shade.ts': SHADER,
      'main.ts': `export { helper, LIMIT } from './lights.shade.ts';\n`,
    });
    const { build: viteBuild } = await import('vite');
    await viteBuild({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade({ tiers: ['webgpu', 'webgl2'] })],
      resolve: {
        alias: { 'typeshade/runtime/internal': join(import.meta.dirname, 'runtime-internal.ts') },
      },
      build: {
        outDir: join(dir, 'out'),
        minify: false,
        lib: { entry: join(dir, 'main.ts'), formats: ['es'], fileName: 'main' },
      },
    });
    const made = (await import(pathToFileURL(join(dir, 'out', 'main.js')).href)) as {
      helper(x: number): number;
      LIMIT: number;
    };
    expect(made.helper(2)).toBe(6);
    expect(made.LIMIT).toBe(4.5);
  }, 120_000);
});

describe('a call that only the CPU tier can run, in a build with no CPU tier (Question 3)', () => {
  const listed = ['webgpu', 'webgl2'] as const;

  it('fails the build and names the call, when the page calls it', async () => {
    const dir = project({
      'cpu.shade.ts': CPU_ONLY,
      'main.ts': PAGE('cpu.shade.ts', 'gathered, helper'),
    });
    await expect(build(dir, { tiers: listed }, true)).rejects.toThrow(
      /gathered\(\) of .*cpu\.shade\.ts: it runs on the CPU, loops 1 and 2 both add to the Set/,
    );
  }, 120_000);

  it('names the tiers of the build, and says how to keep the call', async () => {
    const dir = project({
      'cpu.shade.ts': CPU_ONLY,
      'main.ts': PAGE('cpu.shade.ts', 'gathered'),
    });
    await expect(build(dir, { tiers: listed }, false)).rejects.toThrow(
      /the tiers webgpu, webgl2.*Add 'cpu' to the tiers option/s,
    );
  }, 120_000);

  it('builds when the page leaves the call out, and the helper next to it stays', async () => {
    const dir = project({
      'cpu.shade.ts': CPU_ONLY,
      'main.ts': PAGE('cpu.shade.ts', 'helper'),
    });
    const built = await build(dir, { tiers: listed }, true);
    expect(built.code).not.toContain('gathered');
  }, 120_000);

  it('builds with the CPU tier in the list', async () => {
    const dir = project({
      'cpu.shade.ts': CPU_ONLY,
      'main.ts': PAGE('cpu.shade.ts', 'gathered, helper'),
    });
    const built = await build(dir, { tiers: ['webgpu', 'webgl2', 'cpu'] }, true);
    expect(holding(built, /\/src\/rhi\/cpu\.ts$/)).not.toEqual([]);
  }, 120_000);
});
