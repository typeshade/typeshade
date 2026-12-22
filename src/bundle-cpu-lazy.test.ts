// Verifies: Rule 11.7, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

const PAGE = (shader: string, names: string): string => `
import { createDevice } from ${JSON.stringify(join(import.meta.dirname, 'runtime.ts'))};
import { ${names} } from './${shader}';
const device = await createDevice({ prefer: ['webgpu', 'webgl2'] });
console.log(${names}, device);
`;

interface Chunk {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry: boolean;
  readonly imports: readonly string[];
  readonly code: string;
  readonly modules: Readonly<Record<string, { readonly renderedLength: number }>>;
}

interface Built {
  readonly eager: readonly string[];
  readonly lazy: readonly string[];
  readonly eagerBytes: number;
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
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const reached = new Set<string>();
  const pending = chunks.filter((c) => c.isEntry).map((c) => c.fileName);
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    if (reached.has(name)) continue;
    reached.add(name);
    pending.push(...(byName.get(name)?.imports ?? []));
  }
  const modulesOf = (list: readonly Chunk[]): string[] =>
    list.flatMap((c) => Object.keys(c.modules)).map((m) => m.replaceAll('\\', '/'));
  return {
    eager: modulesOf(chunks.filter((c) => reached.has(c.fileName))),
    lazy: modulesOf(chunks.filter((c) => !reached.has(c.fileName))),
    eagerBytes: chunks
      .filter((c) => reached.has(c.fileName))
      .reduce((n, c) => n + Buffer.byteLength(c.code), 0),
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

const holding = (modules: readonly string[], pattern: RegExp): string[] =>
  modules.filter((m) => pattern.test(m));

describe('the CPU-tier form of a module in a build that splits (change 0195, design 1)', () => {
  const dir = project({
    'lights.shade.ts': SHADER,
    'main.ts': PAGE('lights.shade.ts', 'scale, paint, helper, LIMIT'),
  });
  let whole: Built;
  let gpu: Built;

  it('puts the CPU runtime, the libm and the CPU device out of the first load', async () => {
    whole = await build(dir, {}, true);
    for (const pattern of CPU_MODULES) {
      expect(holding(whole.eager, pattern), String(pattern)).toEqual([]);
      expect(holding(whole.lazy, pattern), String(pattern)).not.toEqual([]);
    }
  }, 120_000);

  it('holds the CPU-tier form of the module in a chunk that loads later', () => {
    expect(whole.eager.some((m) => /lights\.shade\.ts$/.test(m))).toBe(true);
    expect(whole.eager.some((m) => m.endsWith('?typeshade-cpu'))).toBe(false);
    expect(whole.lazy.some((m) => /lights\.shade\.ts\?typeshade-cpu$/.test(m))).toBe(true);
  });

  it('keeps the first load near the size of a build that leaves the CPU tier out', async () => {
    gpu = await build(dir, { tiers: ['webgpu', 'webgl2'] }, true);
    expect(whole.eagerBytes - gpu.eagerBytes).toBeLessThan(10_000);
    expect(whole.eagerBytes).toBeLessThan(300_000);
  }, 120_000);

  it('keeps every CPU module in a build that does not split, as it holds them today', async () => {
    const flat = await build(dir, {}, false);
    for (const pattern of CPU_MODULES) expect(holding(flat.modules, pattern)).not.toEqual([]);
    expect(flat.chunks).toBe(1);
  }, 120_000);
});
