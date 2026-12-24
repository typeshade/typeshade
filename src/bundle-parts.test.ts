// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Device } from './runtime.js';
import { fakeDevice } from './runtime/testing/fake-device.js';
import { typeshade } from './vite.js';

const SRC = import.meta.dirname;
const TEMP_ROOT = join(SRC, '..', '.bun-test');
const RUNTIME = JSON.stringify(join(SRC, 'runtime.ts'));
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const PARTS = ['arrays', 'fuse', 'indirect', 'mipmaps', 'texture-write'] as const;

const DRAW = `
import { createDevice } from ${RUNTIME};
export async function draw(manifest, canvas, vertices) {
  const device = await createDevice({ prefer: ['webgpu', 'webgl2'], programs: [manifest] });
  const pipeline = await device.load(manifest).render({ targets: ['rgba8unorm'] });
  const frame = device.frame();
  frame.pass({ color: [canvas] }, (pass) => pass.draw(pipeline, {}, { vertices }));
  await frame.submit();
}
`;

const FEATURES: Readonly<Record<(typeof PARTS)[number], string>> = {
  arrays: 'export const use = (device) => device.array([1, 2]);',
  fuse: 'export const use = (device) => device.fuse(() => {});',
  indirect: 'export const geometry = (buffer) => ({ indirect: buffer });',
  mipmaps: 'export const use = (texture) => texture.generateMipmaps();',
  'texture-write': 'export const use = (texture, data) => texture.write(data);',
};

const SHADER = `"use typeshade";
@vertex export function corner(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const RUN = `
import { createDevice } from ${RUNTIME};
import scene from './scene.shade.ts';
export const open = (device) => createDevice(device ? { device } : { prefer: ['cpu'] });
export async function drawWith(device, buffer, key) {
  const pipeline = await device.load(scene).render({ targets: ['rgba8unorm'] });
  const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
  const frame = device.frame();
  frame.pass({ color: [target] }, (pass) => pass.draw(pipeline, {}, { [key]: buffer }));
  await frame.submit();
}
`;

interface Chunk {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry: boolean;
  readonly name: string;
  readonly imports: readonly string[];
  readonly dynamicImports: readonly string[];
  readonly code: string;
  readonly modules: Readonly<Record<string, { readonly renderedLength: number }>>;
}

interface Built {
  readonly chunks: readonly Chunk[];
  readonly dir: string;
}

function project(files: Readonly<Record<string, string>>): string {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-parts-'));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

interface Options {
  readonly entries?: Readonly<Record<string, string>>;
  readonly plugin?: boolean;
  readonly write?: boolean;
  readonly external?: RegExp;
  readonly ssr?: boolean;
}

async function build(files: Readonly<Record<string, string>>, options: Options = {}) {
  const dir = project(files);
  const { build: viteBuild } = await import('vite');
  const input = Object.fromEntries(
    Object.entries(options.entries ?? { main: 'main.js' }).map(([k, v]) => [k, join(dir, v)]),
  );
  const out = (await viteBuild({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    plugins: options.plugin === false ? [] : [typeshade()],
    build: {
      write: options.write === true,
      outDir: join(dir, 'out'),
      minify: false,
      target: 'es2022',
      modulePreload: false,
      ...(options.ssr === true ? { ssr: true } : {}),
      rollupOptions: {
        input,
        preserveEntrySignatures: 'strict',
        ...(options.external !== undefined ? { external: options.external } : {}),
        output: { format: 'es', entryFileNames: '[name].js' },
      },
    },
  })) as unknown as { output: Chunk[] };
  return { dir, chunks: out.output.filter((c) => c.type === 'chunk') } satisfies Built;
}

const modulesOf = (chunks: readonly Chunk[]): string[] =>
  chunks.flatMap((c) =>
    Object.entries(c.modules)
      .filter(([, m]) => m.renderedLength > 0)
      .map(([id]) => relative(SRC, id).replaceAll('\\', '/')),
  );

const partsOf = (chunks: readonly Chunk[]): string[] =>
  modulesOf(chunks)
    .filter((m) => /^runtime\/parts\/(?!all)/.test(m))
    .map((m) => m.slice('runtime/parts/'.length, -'.ts'.length))
    .sort();

function reachedFrom(built: Built, entry: string, lazy: boolean): Chunk[] {
  const byName = new Map(built.chunks.map((c) => [c.fileName, c]));
  const seen = new Set<string>();
  const pending = [`${entry}.js`];
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    const chunk = byName.get(name);
    if (chunk === undefined || seen.has(name)) continue;
    seen.add(name);
    pending.push(...chunk.imports, ...(lazy ? chunk.dynamicImports : []));
  }
  return built.chunks.filter((c) => seen.has(c.fileName));
}

const firstLoad = (built: Built, entry: string): Chunk[] => reachedFrom(built, entry, false);
const loadedWith = (built: Built, entry: string): Chunk[] => reachedFrom(built, entry, true);

describe('a production build holds the parts that a file of the page names (change 0220)', () => {
  it('holds none for a page that only draws', async () => {
    const built = await build({ 'main.js': DRAW });
    expect(partsOf(built.chunks)).toEqual([]);
    for (const module of [
      'core/fuse-record.ts',
      'rhi/mipmaps/generate.ts',
      'runtime/device/chunk-plan.ts',
    ])
      expect(modulesOf(built.chunks)).not.toContain(module);
    expect(modulesOf(firstLoad(built, 'main'))).not.toContain('runtime/indirect-geometry.ts');
    expect(modulesOf(built.chunks)).toContain('runtime/parts.ts');
  }, 120_000);

  for (const part of PARTS)
    it(`holds the ${part} part alone for a page that names it`, async () => {
      const built = await build({ 'main.js': `${DRAW}\n${FEATURES[part]}` });
      expect(partsOf(built.chunks)).toEqual([part]);
    }, 120_000);

  it('gives a part to the entry that names it, and not to the other one', async () => {
    const built = await build(
      { 'one.js': `${DRAW}\n${FEATURES.fuse}`, 'two.js': DRAW },
      { entries: { one: 'one.js', two: 'two.js' } },
    );
    expect(partsOf(loadedWith(built, 'one'))).toEqual(['fuse']);
    expect(partsOf(loadedWith(built, 'two'))).toEqual([]);
  }, 120_000);

  it.each([
    ['an ES module', 'export const use = (t, d) => t.write(d);', `import { use } from 'lib';`],
    [
      'a CommonJS module',
      'module.exports = { use: (t, d) => t.write(d) };',
      `import lib from 'lib';\nconst { use } = lib;`,
    ],
  ])(
    'reads a package in node_modules that is %s',
    async (_label, source, importing) => {
      const built = await build({
        'main.js': `${DRAW}\n${importing}\nexport { use };`,
        'node_modules/lib/package.json': JSON.stringify({ name: 'lib', main: 'index.js' }),
        'node_modules/lib/index.js': source,
      });
      expect(partsOf(built.chunks)).toEqual(['texture-write']);
      expect(built.chunks.map((c) => c.code).join('\n')).not.toMatch(/\brequire\("typeshade-part/);
    },
    120_000,
  );

  it('holds the arrays part for the free array() beside a device', async () => {
    const built = await build({
      'main.js': `${DRAW}\nimport { array } from ${RUNTIME};\nexport const made = () => array([1, 2]);`,
    });
    expect(partsOf(built.chunks)).toEqual(['arrays']);
  }, 120_000);

  it('holds every part without the plugin', async () => {
    const built = await build({ 'main.js': DRAW }, { plugin: false });
    expect(partsOf(built.chunks)).toEqual([...PARTS]);
  }, 120_000);

  it('holds every part in a server build', async () => {
    const built = await build({ 'main.js': DRAW }, { ssr: true });
    expect(partsOf(built.chunks)).toEqual([...PARTS]);
  }, 120_000);

  it.each([
    ['with the plugin, the parts that a file of the worker names', true, ['fuse']],
    ['without the plugin, every part', false, [...PARTS]],
  ])(
    'gives a worker %s',
    async (_label, plugins, expected) => {
      const dir = project({
        'main.js': `new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });`,
        'worker.js': `import { createDevice } from ${RUNTIME};\nonmessage = async () => (await createDevice()).fuse(() => {});`,
      });
      const { build: viteBuild } = await import('vite');
      const out = (await viteBuild({
        root: dir,
        configFile: false,
        logLevel: 'silent',
        plugins: [typeshade()],
        worker: { format: 'es', ...(plugins ? { plugins: () => [typeshade()] } : {}) },
        build: { write: false, minify: false, rollupOptions: { input: join(dir, 'main.js') } },
      })) as unknown as { output: { fileName: string; source?: unknown }[] };
      const worker = out.output
        .filter((o) => /worker/.test(o.fileName))
        .map((o) => String(o.source))
        .join('');
      const held = ['arrays', 'fuse', 'indirect', 'mipmaps', 'textureWrite'].filter((name) =>
        worker.includes(`parts.${name} = `),
      );
      expect(held).toEqual(expected.map((p) => (p === 'texture-write' ? 'textureWrite' : p)));
    },
    120_000,
  );

  it('holds no part where the runtime is external to the bundle', async () => {
    const built = await build(
      { 'main.js': `import 'typeshade/runtime';\n${FEATURES.fuse}` },
      { external: /^typeshade/ },
    );
    expect(partsOf(built.chunks)).toEqual([]);
  }, 120_000);
});

interface Page {
  open(gpu?: unknown): Promise<Device>;
  drawWith(device: unknown, buffer: unknown, key: string): Promise<void>;
  array(value: readonly number[]): { read(): Promise<ArrayLike<number>> };
  run(device: Device): Promise<unknown>;
  call(owner: object, name: string, ...args: unknown[]): unknown;
  free(name: string, ...args: unknown[]): unknown;
}

async function page(source: string): Promise<Page> {
  const built = await build(
    { 'main.js': `${RUN}\n${source}`, 'scene.shade.ts': SHADER },
    { write: true },
  );
  writeFileSync(join(built.dir, 'out', 'package.json'), '{"type":"module"}');
  return (await import(pathToFileURL(join(built.dir, 'out', 'main.js')).href)) as Page;
}

const NAMED = `
import { array } from ${RUNTIME};
export { array };
export const run = async (device) => {
  const made = device.array([1, 2]);
  const used = device.use();
  const free = array([3]);
  used.dispose();
  const texture = device.texture({ size: [2, 2], format: 'rgba8unorm', mipLevelCount: 2 });
  texture.write(new Uint8Array(16).fill(7));
  texture.generateMipmaps();
  const report = await device.fuse(() => {});
  return {
    made: Array.from(await made.read()),
    free: Array.from(await free.read()),
    texel: (await texture.read({ mipLevel: 1 }))[0],
    fused: report !== undefined,
  };
};
`;

const COMPUTED = `
export const call = (owner, name, ...args) => owner[name](...args);
`;

const NAMESPACE = `
import * as runtime from ${RUNTIME};
export const free = (name, ...args) => runtime[name](...args);
`;

const refusal = (call: string, name: string): string =>
  `${call}: the build holds no code for this. Write the name "${name}" in a file of the page, so that the build includes it.`;

const thrown = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  return 'did not throw';
};

describe('a built page runs (change 0220)', () => {
  it('runs each feature that it names', async () => {
    const built = await page(NAMED);
    const device = await built.open();
    expect(await built.run(device)).toEqual({ made: [1, 2], free: [3], texel: 7, fused: true });
    await device.dispose();
  }, 120_000);

  it('refuses a feature whose name it computes, with the name to write', async () => {
    const built = await page(COMPUTED);
    const device = await built.open();
    const texture = device.texture({ size: [2, 2], format: 'rgba8unorm', mipLevelCount: 2 });
    const { label } = device as unknown as { readonly label: string };
    const join_ = (...pieces: string[]) => pieces.join('');
    expect(thrown(() => built.call(device, join_('arr', 'ay'), [1]))).toBe(
      refusal(`${label}.array()`, 'array'),
    );
    await expect(
      built.call(device, join_('fu', 'se'), () => {}) as Promise<unknown>,
    ).rejects.toThrow(refusal(`${label}.fuse()`, 'fuse'));
    expect(thrown(() => built.call(texture, join_('wr', 'ite'), new Uint8Array(16)))).toBe(
      refusal('write()', 'write'),
    );
    expect(thrown(() => built.call(texture, join_('generate', 'Mipmaps')))).toBe(
      refusal('generateMipmaps()', 'generateMipmaps'),
    );
    const frame = device.frame();
    expect(thrown(() => built.call(frame, join_('generate', 'Mipmaps'), texture))).toBe(
      refusal('generateMipmaps()', 'generateMipmaps'),
    );
    const gpu = await built.open(fakeDevice().device);
    await expect(built.drawWith(gpu, {}, join_('indi', 'rect'))).rejects.toThrow(
      refusal('geometry.indirect', 'indirect'),
    );
    await gpu.dispose();
    await device.dispose();
  }, 120_000);
});

describe('the module of the free array() imports its part (change 0220)', () => {
  it('runs array() on the device in use for a page that computes the name', async () => {
    const built = await page(NAMESPACE);
    const device = await built.open();
    const used = device.use();
    const made = built.free(['arr', 'ay'].join(''), [3]) as { read(): Promise<ArrayLike<number>> };
    used.dispose();
    expect(Array.from(await made.read())).toEqual([3]);
    await device.dispose();
  }, 120_000);
});

describe('vite dev serves the whole runtime (change 0220)', () => {
  it('adds no import and keeps the module of all parts', async () => {
    const dir = project({ 'main.js': `${DRAW}\n${FEATURES.fuse}` });
    const { createServer } = await import('vite');
    const server = await createServer({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()],
      server: { middlewareMode: true, ws: false, fs: { strict: false } },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    try {
      const main = await server.transformRequest('/main.js');
      expect(main?.code).not.toContain('runtime/parts/');
      const device = await server.transformRequest(`/@fs${join(SRC, 'runtime', 'device.ts')}`);
      expect(device?.code).toContain('runtime/parts/all.ts');
    } finally {
      await server.close();
    }
  }, 120_000);
});
