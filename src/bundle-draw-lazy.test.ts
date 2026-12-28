// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { typeshade } from './vite.js';

const SRC = import.meta.dirname;
const TEMP_ROOT = join(SRC, '..', '.bun-test');

const PAGE = `
import { createDevice } from ${JSON.stringify(join(SRC, 'runtime.ts'))};
export async function draw(manifest, canvas, vertices) {
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'], programs: [manifest] });
  const pipeline = await device.load(manifest).render({ targets: ['rgba8unorm'] });
  const frame = device.frame();
  frame.pass({ color: [canvas] }, (pass) => pass.draw(pipeline, {}, { vertices }));
  await frame.submit();
}
`;

const NOT_NEEDED_TO_DRAW = [
  'core/fuse-inorder.ts',
  'core/fuse-run.ts',
  'core/console.ts',
  'core/console-print.ts',
  'core/gl-default-state.ts',
  'core/gl-lost-context.ts',
  'core/host-compute.ts',
  'core/host-kernel.ts',
  'core/host-entry/cpu-values.ts',
  'core/host-entry/dispatch-batch.ts',
  'rhi/compressed/gl-internal-formats.ts',
  'rhi/cpu.ts',
  'rhi/cpu/format.ts',
  'rhi/webgl2.ts',
  'rhi/webgl2/compression-names.ts',
  'rhi/webgl2/format.ts',
  'core/cpu-texture.ts',
  'runtime/device/host-context.ts',
  'runtime/gl.ts',
  'runtime/program/atomic-log.ts',
  'runtime/program/compute-pipeline.ts',
  'runtime/region.ts',
  'runtime/resource-state.ts',
  'runtime/resource.ts',
  'runtime/runtime/console-rows.ts',
];

const NOT_NEEDED_WITH_THE_PLUGIN = [
  'core/gl-fence.ts',
  'core/resident.ts',
  'core/resident/kind-decision.ts',
  'runtime/device/buffer-store.ts',
  'runtime/device/pooled.ts',
  'runtime/program/resident-binding.ts',
];

interface Chunk {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry: boolean;
  readonly imports: readonly string[];
  readonly code: string;
  readonly modules: Readonly<Record<string, { readonly renderedLength: number }>>;
}

describe.each([
  ['without the plugin', [], 154_000],
  ['with the plugin (change 0220)', [typeshade()], 108_500],
])('the first load of a page that opens a device and draws (#2877), %s', (_how, plugins, most) => {
  let dir: string;
  let eager: readonly string[];
  let lazy: readonly string[];
  let bytes: number;

  beforeAll(async () => {
    mkdirSync(TEMP_ROOT, { recursive: true });
    dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-draw-'));
    writeFileSync(join(dir, 'main.js'), PAGE);
    const { build } = await import('vite');
    const out = (await build({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: plugins as never[],
      build: {
        write: false,
        minify: 'esbuild',
        target: 'es2022',
        rollupOptions: {
          input: join(dir, 'main.js'),
          preserveEntrySignatures: 'strict',
          output: { format: 'es' },
        },
      },
    })) as unknown as { output: Chunk[] };
    const chunks = out.output.filter((c) => c.type === 'chunk');
    const byName = new Map(chunks.map((c) => [c.fileName, c]));
    const reached = new Set<string>();
    const pending = chunks.filter((c) => c.isEntry).map((c) => c.fileName);
    for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
      if (reached.has(name)) continue;
      reached.add(name);
      pending.push(...byName.get(name)!.imports);
    }
    const modulesOf = (list: readonly Chunk[]): string[] =>
      list.flatMap((c) =>
        Object.entries(c.modules)
          .filter(([, m]) => m.renderedLength > 0)
          .map(([id]) => relative(SRC, id).replaceAll('\\', '/')),
      );
    const first = chunks.filter((c) => reached.has(c.fileName));
    eager = modulesOf(first);
    lazy = modulesOf(chunks.filter((c) => !reached.has(c.fileName)));
    bytes = first.reduce((n, c) => n + Buffer.byteLength(c.code), 0);
  }, 120_000);

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('holds the program runtime and the WebGPU device', () => {
    for (const module of ['runtime/program.ts', 'runtime/runtime.ts', 'rhi/webgpu.ts'])
      expect(eager).toContain(module);
  });

  it('names only modules that exist under src/', () => {
    const named = [...NOT_NEEDED_TO_DRAW, ...NOT_NEEDED_WITH_THE_PLUGIN];
    expect(named.filter((m) => !existsSync(join(SRC, m)))).toEqual([]);
  });

  it('holds no module that a draw does not need', () => {
    expect(eager.filter((m) => NOT_NEEDED_TO_DRAW.includes(m))).toEqual([]);
  });

  it('holds no code of a Buffer where no file of the page names one', () => {
    const held = eager.filter((m) => NOT_NEEDED_WITH_THE_PLUGIN.includes(m));
    expect(held.length === 0).toBe(plugins.length > 0);
  });

  it('keeps the parts of a first use in chunks that load later', () => {
    for (const module of [
      'core/cpu-texture.ts',
      'runtime/device/host-context.ts',
      'runtime/gl.ts',
      'runtime/runtime/console-rows.ts',
      'runtime/program/compute-pipeline.ts',
    ])
      expect(lazy).toContain(module);
  });

  it('holds the plan of a texture write only where the page can write one', () => {
    expect(eager.includes('core/texture-write.ts')).toBe(plugins.length === 0);
    expect(lazy.includes('core/texture-write.ts')).toBe(plugins.length > 0);
  });

  it('holds the executor of a fuse scope only where the page can open one', () => {
    for (const module of ['core/fuse-inorder.ts', 'core/host-entry/dispatch-batch.ts'])
      expect(lazy.includes(module)).toBe(plugins.length === 0);
  });

  it(`weighs at most ${most.toLocaleString('en-US')} bytes`, () => {
    expect(bytes).toBeGreaterThan(60_000);
    expect(bytes).toBeLessThanOrEqual(most);
  });
});
