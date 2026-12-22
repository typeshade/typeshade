// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { CPU_STUBS, cpuStubText, resolveCpuStub } from './vite-cpu-stubs.js';

const DIRECTORY = '/pkg/src/';

const exportsOfStub = (text: string): string[] =>
  [...text.matchAll(/export const (\w+)/g)].map((m) => m[1]!).sort();

describe('the stub of each CPU module a build with no CPU tier replaces (change 0195)', () => {
  it.each([
    ['rhi/cpu', () => import('./rhi/cpu.js')],
    ['rhi/cpu/format', () => import('./rhi/cpu/format.js')],
    ['rhi/cpu/mipmaps', () => import('./rhi/cpu/mipmaps.js')],
    ['core/cpu-in-build', () => import('./core/cpu-in-build.js')],
  ])('%s has the exports of the module it replaces', async (name, load) => {
    expect(exportsOfStub(CPU_STUBS[name]!)).toEqual(Object.keys(await load()).sort());
  });

  it('refuses a call of a function of the CPU tier, with the same words everywhere', () => {
    for (const name of ['rhi/cpu', 'rhi/cpu/mipmaps']) {
      const text = CPU_STUBS[name]!;
      const made = new Function(
        `${text.replace(/export const/g, 'const')}\nreturn { ${exportsOfStub(text).join(', ')} };`,
      )() as Record<string, () => never>;
      for (const call of Object.values(made))
        expect(call).toThrow('the cpu tier is not in this build');
    }
  });

  it('holds no texture format, so no format is held on the CPU tier', () => {
    expect(CPU_STUBS['rhi/cpu/format']).toBe('export const FORMATS = {};');
  });
});

describe('which import of the package a stub answers', () => {
  const at = (source: string, importer: string | undefined): string | undefined =>
    resolveCpuStub(DIRECTORY, source, importer);

  it.each([
    ['../../rhi/cpu.js', '/pkg/src/runtime/host/draw-runtimes.ts', 'rhi/cpu'],
    ['../../rhi/cpu.js', '/pkg/src/runtime/device/runtimes.ts', 'rhi/cpu'],
    ['../../rhi/cpu/format.js', '/pkg/src/runtime/device/texture-options.ts', 'rhi/cpu/format'],
    ['../cpu/mipmaps.js', '/pkg/src/rhi/mipmaps/generate.ts', 'rhi/cpu/mipmaps'],
    ['./cpu-in-build.js', '/pkg/src/core/tiers.ts', 'core/cpu-in-build'],
    ['../rhi/cpu.js', 'C:\\pkg\\src\\runtime\\cpu.ts'.replace(/\\/g, '/'), undefined],
  ])('%s from %s', (source, importer, name) => {
    const id = at(source, importer);
    expect(id === undefined ? undefined : cpuStubText(id)).toBe(
      name === undefined ? undefined : CPU_STUBS[name],
    );
  });

  it('leaves alone an import of another module, a package import and an importer outside', () => {
    expect(
      at('../../rhi/cpu-program.js', '/pkg/src/runtime/host/entry-manifest.ts'),
    ).toBeUndefined();
    expect(at('../../rhi/cpu/device.js', '/pkg/src/runtime/host/x.ts')).toBeUndefined();
    expect(at('typeshade/runtime', '/pkg/src/runtime/host/x.ts')).toBeUndefined();
    expect(at('../rhi/cpu.js', '/host/app/src/main.ts')).toBeUndefined();
    expect(at('../rhi/cpu.js', undefined)).toBeUndefined();
    expect(cpuStubText('/pkg/src/rhi/cpu.ts')).toBeUndefined();
  });
});
