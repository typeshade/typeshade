// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { typeshade, type TypeshadeTiers, type TypeshadeViteOptions } from './vite.js';
import type { CacheKeyGenerator, VitestPluginContext } from './vite-cache-key.js';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const tempDir = (): string => {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const d = mkdtempSync(join(TEMP_ROOT, 'typeshade-vite-tiers-'));
  dirs.push(d);
  return d;
};

const SHADER = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
export function helper(x: f32): f32 { return x * 3.; }
`;

const GPU: TypeshadeTiers = ['webgpu', 'webgl2'];

const dir = tempDir();

const generated = async (
  options: TypeshadeViteOptions,
  command: 'build' | 'serve',
): Promise<string> => {
  const file = join(dir, 'lights.shade.ts');
  writeFileSync(file, SHADER);
  const plugin = typeshade(options);
  plugin.configResolved({ command, root: dir });
  return (await plugin.transform(SHADER, file))!.code;
};

describe('the tiers option of the plugin (change 0195)', () => {
  it('takes a list that keeps the two GPU tiers, and refuses another at the start of the build', () => {
    expect(() => typeshade({ tiers: GPU })).not.toThrow();
    expect(() => typeshade({ tiers: ['webgpu', 'webgl2', 'cpu'] })).not.toThrow();
    expect(() => typeshade({ tiers: ['webgpu'] as unknown as TypeshadeTiers })).toThrow(
      "typeshade(): tiers must keep 'webgl2'",
    );
    expect(() => typeshade({ tiers: ['webgl2', 'cpu'] as unknown as TypeshadeTiers })).toThrow(
      "typeshade(): tiers must keep 'webgpu'",
    );
  });

  it('writes no CPU form of a kernel in a build, and the same module as before with no option', async () => {
    const whole = await generated({}, 'build');
    const gpu = await generated({ tiers: GPU }, 'build');
    expect(whole).toContain('"helper": function');
    expect(whole).not.toContain('"scale": function');
    expect(whole).toContain('typeshade-cpu');
    expect(gpu).not.toContain('"scale": function');
    expect(gpu).not.toContain('typeshade-cpu');
    expect(gpu).toContain('"helper": function');
    expect(await generated({ tiers: ['webgpu', 'webgl2', 'cpu'] }, 'build')).toBe(whole);
  });

  it('keeps every tier in vite dev, where the runtime is pre-bundled and no stub applies', async () => {
    expect(await generated({ tiers: GPU }, 'serve')).toBe(await generated({}, 'serve'));
  });

  it('replaces the CPU modules of the package in a build only', () => {
    const dir = import.meta.dirname.replace(/\\/g, '/') + '/';
    const importer = `${dir}runtime/host/draw-runtimes.ts`;
    const build = typeshade({ tiers: GPU });
    build.configResolved({ command: 'build' });
    expect(build.resolveId('../../rhi/cpu.js', importer)).toMatch(/^\0typeshade-no-cpu:rhi\/cpu$/);
    const serve = typeshade({ tiers: GPU });
    serve.configResolved({ command: 'serve' });
    expect(serve.resolveId('../../rhi/cpu.js', importer)).toBeUndefined();
    const whole = typeshade();
    whole.configResolved({ command: 'build' });
    expect(whole.resolveId('../../rhi/cpu.js', importer)).toBeUndefined();
  });

  it('changes the Vitest cache key of a shader module', () => {
    const keyFor = (options: TypeshadeViteOptions): string | undefined | false => {
      let generator: CacheKeyGenerator | undefined;
      const plugin = typeshade(options) as unknown as {
        configureVitest(context: VitestPluginContext): void;
      };
      plugin.configureVitest({ defineCacheKeyGenerator: (cb) => void (generator = cb) });
      const dir = tempDir();
      const file = join(dir, 'a.shade.ts');
      writeFileSync(file, SHADER);
      return generator!({ id: file, sourceCode: SHADER });
    };
    expect(keyFor({ tiers: GPU })).not.toBe(keyFor({}));
    expect(keyFor({ tiers: GPU })).toBe(keyFor({ tiers: GPU }));
  });

  it('fails the build when no CPU module was replaced, so the runtime and the modules would disagree', async () => {
    const file = join(dir, 'lights.shade.ts');
    writeFileSync(file, SHADER);
    const plugin = typeshade({ tiers: GPU });
    plugin.configResolved({ command: 'build', root: dir });
    await plugin.transform(SHADER, file);
    expect(() => plugin.generateBundle({}, {})).toThrow('no import of the package');
    plugin.resolveId(
      '../core/cpu-in-build.js',
      import.meta.dirname.replace(/\\/g, '/') + '/runtime/x.ts',
    );
    await plugin.load('\0typeshade-no-cpu:core/cpu-in-build');
    expect(() => plugin.generateBundle({}, {})).not.toThrow();
  });
});
