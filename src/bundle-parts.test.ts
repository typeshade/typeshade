// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { packModule } from './compiler/ts/pack.js';
import { fakeGl } from './rhi/webgl2-fake-gl.js';
import type { Device } from './runtime.js';
import { fakeDevice } from './runtime/testing/fake-device.js';
import { bothTake } from './testing/both-halves.js';
import { typeshade } from './vite.js';

const SRC = import.meta.dirname;
const TEMP_ROOT = join(SRC, '..', '.bun-test');
const RUNTIME = JSON.stringify(join(SRC, 'runtime.ts'));
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const PARTS = ['arrays', 'fuse', 'indirect', 'mipmaps', 'texture-write'] as const;
const ALL = ['arrays', 'fuse', 'indirect', 'mipmaps', 'textureWrite'] as const;

const assigned = (code: string): string[] =>
  ALL.filter((name) => new RegExp(`parts(\\$\\d+)?\\.${name} = `).test(code));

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
  readonly external?: RegExp | ((id: string) => boolean);
  readonly ssr?: boolean;
  readonly plugins?: readonly object[];
  readonly config?: Readonly<Record<string, unknown>>;
  readonly build?: Readonly<Record<string, unknown>>;
  readonly treeshake?: unknown;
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
    plugins: [
      ...((options.plugins ?? []) as never[]),
      ...(options.plugin === false ? [] : [typeshade()]),
    ],
    resolve: {
      alias: [
        { find: /^typeshade\/runtime$/, replacement: join(SRC, 'runtime.ts') },
        { find: /^typeshade\/fuse$/, replacement: join(SRC, 'fuse.ts') },
      ],
    },
    ...options.config,
    build: {
      write: options.write === true,
      outDir: join(dir, 'out'),
      minify: false,
      target: 'es2022',
      modulePreload: false,
      ...options.build,
      ...(options.ssr === true ? { ssr: true } : {}),
      rollupOptions: {
        input,
        preserveEntrySignatures: 'strict',
        ...(options.external !== undefined ? { external: options.external as never } : {}),
        ...(options.treeshake !== undefined ? { treeshake: options.treeshake as never } : {}),
        output: { format: 'es', entryFileNames: '[name].js' },
      },
    },
  })) as unknown as { output: Chunk[] } | { output: Chunk[] }[];
  const { output } = Array.isArray(out) ? out[0]! : out;
  return { dir, chunks: output.filter((c) => c.type === 'chunk') } satisfies Built;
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

  it('holds every part for a bundler that does not take the plugin of the options hook', async () => {
    const built = await build(
      { 'main.js': DRAW },
      { plugin: false, plugins: [{ ...typeshade(), options: undefined }] },
    );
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
      expect(assigned(worker)).toEqual(
        expected.map((p) => (p === 'texture-write' ? 'textureWrite' : p)),
      );
    },
    120_000,
  );

  it.each([
    ['a function', (id: string) => !id.startsWith('.') && !id.startsWith('/')],
    ['a pattern', /^typeshade/],
  ])(
    'leaves a library no import that it cannot resolve, with external as %s',
    async (_label, external) => {
      const built = await build(
        {
          'main.js': `import { createDevice } from 'typeshade/runtime';\nexport const go = async () => (await createDevice()).fuse(() => {});`,
        },
        {
          external,
          config: { resolve: {} },
          build: { lib: { entry: 'main.js', formats: ['es'], fileName: () => 'main.js' } },
        },
      );
      const imported = built.chunks.flatMap((c) => [...c.imports, ...c.dynamicImports]);
      expect(imported).toEqual(['typeshade/runtime']);
      expect(built.chunks.map((c) => c.code).join('')).not.toContain('typeshade-part');
    },
    120_000,
  );

  it.each([
    ['the smallest preset', 'smallest'],
    ['no module with side effects', { moduleSideEffects: false }],
  ])(
    'keeps the part that a page names, under treeshake %s',
    async (_label, treeshake) => {
      const built = await build({ 'main.js': `${DRAW}\n${FEATURES.fuse}` }, { treeshake });
      expect(partsOf(built.chunks)).toEqual(['fuse']);
    },
    120_000,
  );

  it('holds the same parts in each build of build --watch', async () => {
    const dir = project({ 'main.js': `${DRAW}\n${FEATURES.fuse}` });
    const { build: viteBuild } = await import('vite');
    const watcher = (await viteBuild({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()],
      build: {
        watch: {},
        outDir: join(dir, 'out'),
        minify: false,
        rollupOptions: { input: join(dir, 'main.js'), preserveEntrySignatures: 'strict' },
      },
    })) as unknown as {
      on(event: 'event', listener: (e: { code: string; error?: Error }) => void): void;
      close(): Promise<void>;
    };
    const held: string[][] = [];
    try {
      await new Promise<void>((resolve, reject) => {
        watcher.on('event', (e) => {
          if (e.code === 'ERROR') reject(e.error);
          if (e.code !== 'END') return;
          const code = readdirSync(join(dir, 'out', 'assets'))
            .map((f) => readFileSync(join(dir, 'out', 'assets', f), 'utf8'))
            .join('');
          held.push(assigned(code));
          if (held.length === 1)
            writeFileSync(join(dir, 'main.js'), `${DRAW}\n${FEATURES.fuse}\nexport const n = 1;`);
          else resolve();
        });
      });
    } finally {
      await watcher.close();
    }
    expect(held).toEqual([['fuse'], ['fuse']]);
  }, 120_000);

  it('keeps each build of one plugin to itself, client and server', async () => {
    const dir = project({ 'main.js': DRAW });
    const { createBuilder } = await import('vite');
    const names = ['client', 'ssr'] as const;
    const builder = await createBuilder({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()],
      environments: Object.fromEntries(
        names.map((name) => [
          name,
          {
            build: {
              ssr: name !== 'client',
              outDir: join(dir, name),
              minify: false,
              rollupOptions: { input: join(dir, 'main.js'), preserveEntrySignatures: 'strict' },
            },
          },
        ]),
      ),
    });
    const held: Record<string, string[]>[] = [];
    for (const order of [names, [...names].reverse()])
      for (const name of order) {
        const out = (await builder.build(builder.environments[name]!)) as unknown as {
          output: Chunk[];
        };
        held.push({ [name]: assigned(out.output.map((o) => o.code ?? '').join('')) });
      }
    const client = { client: [] };
    const server = { ssr: [...ALL] };
    expect(held).toEqual([client, server, server, client]);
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

const LEFT_THE_FIRST_LOAD = `
export const write = async (gpu) => {
  const device = await createDevice({ device: gpu });
  device.texture({ size: [2, 2], format: 'rgba8unorm' }).write(new Uint8Array(16).fill(7));
  const families = device.textureCompression;
  await drawWith(device, 3, 'count');
  await device.dispose();
  return families;
};
export const record = async (gpu, manifest) => {
  const events = [];
  const device = await createDevice({ device: gpu, console: (e) => events.push(e) });
  const pipeline = await device.load(manifest).compute();
  const frame = device.frame();
  frame.dispatch(pipeline, { out: gpu.createBuffer({ size: 16, usage: 0x80 }) }, 1);
  const { console: rows } = await frame.submit();
  await device.dispose();
  return { events, rows };
};
`;

const RECORDS = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">) {
  console.log("i", gid.x);
  out[gid.x] = 1.;
}
`;

interface LeftPage {
  write(gpu: unknown): Promise<readonly string[]>;
  record(gpu: unknown, manifest: unknown): Promise<{ events: unknown[]; rows: unknown[] }>;
}

describe('the code that left the first load runs on a built page (change 0220)', () => {
  it('writes a texture and draws on WebGPU and on WebGL2, and reads the console', async () => {
    const built = (await page(LEFT_THE_FIRST_LOAD)) as unknown as LeftPage;

    const gpu = fakeDevice();
    expect(await built.write(gpu.device)).toEqual([]);
    expect(gpu.textureWrites).toHaveLength(1);
    expect(gpu.commands).toContain('draw 3');

    const gl = fakeGl({ returns: { getExtension: () => ({}) } });
    expect(await built.write(gl.gl)).toEqual(['bc', 'etc2', 'astc']);
    expect(gl.of('texSubImage2D').length).toBeGreaterThan(0);
    expect(gl.of('drawArraysInstanced').length + gl.of('drawArrays').length).toBeGreaterThan(0);

    const recording = fakeDevice();
    const words = new Uint32Array(64);
    words[0] = 5;
    words.set([0, 3, 0, 0, 3], 2);
    recording.setConsole(words);
    const manifest = packModule(bothTake(RECORDS).result.module!, { console: true });
    const { events, rows } = await built.record(recording.device, manifest);
    expect(rows).toEqual([{ entry: 'main', lines: 1, dropped: 0 }]);
    expect(events).toEqual([expect.objectContaining({ method: 'log', args: ['i', 3] })]);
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
  it('adds no plugin to the options of a dev server', () => {
    const plugin = typeshade() as unknown as {
      configResolved(config: { readonly command: string }): void;
      options(input: object): unknown;
    };
    plugin.configResolved({ command: 'serve' });
    expect(plugin.options({})).toBeNull();
  });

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

async function ran(
  files: Readonly<Record<string, string>>,
  options: Options = {},
): Promise<{ readonly value: unknown; readonly built: Built }> {
  const built = await build(files, { ...options, write: true });
  writeFileSync(join(built.dir, 'out', 'package.json'), '{"type":"module"}');
  const entry = built.chunks.find((c) => c.isEntry) ?? built.chunks[0]!;
  const globals = globalThis as { R?: unknown };
  globals.R = undefined;
  await import(pathToFileURL(join(built.dir, 'out', entry.fileName)).href);
  return { value: await globals.R, built };
}

const OPEN = `import { createDevice } from 'typeshade/runtime';\n`;
const SEVEN = `t.write(new Uint8Array(16).fill(7));return (await t.read())[0];`;
const ON_CPU = (body: string): string =>
  `globalThis.R=(async()=>{const d=await createDevice({prefer:['cpu']});const t=d.texture({size:[2,2],format:'rgba8unorm'});${body}})();`;
const LIB = `export const use = async (t) => {${SEVEN}};`;
const USING = `${OPEN}import { use } from 'it';\n${ON_CPU('return use(t);')}`;

const virtual = (id: string) => ({
  name: 'virtual',
  resolveId: (source: string) => (source === 'it' ? id : undefined),
  load: (loaded: string) => (loaded === id ? LIB : undefined),
});

describe('a module reaches a page as JavaScript, whatever it was (change 0220)', () => {
  it('reads an inline script of index.html', async () => {
    const { value, built } = await ran(
      { 'index.html': `<!doctype html><script type="module">\n${OPEN}${ON_CPU(SEVEN)}\n</script>` },
      { entries: { index: 'index.html' } },
    );
    expect(value).toBe(7);
    expect(partsOf(built.chunks)).toEqual(['texture-write']);
  }, 120_000);

  it.each(['\0virtual:it', 'virtual:it'])(
    'reads the virtual module %j of another plugin',
    async (id) => {
      const { value } = await ran({ 'main.js': USING }, { plugins: [virtual(id)] });
      expect(value).toBe(7);
    },
    120_000,
  );

  it('reads a custom extension that another plugin compiles', async () => {
    const compiler = {
      name: 'civet',
      transform: (code: string, id: string) =>
        id.endsWith('.civet')
          ? { code: code.replace('to use', 'export const use ='), map: null }
          : null,
    };
    const { value } = await ran(
      {
        'main.js': USING.replace("'it'", "'./it.civet'"),
        'it.civet': `to use async (t) => {${SEVEN}};`,
      },
      { plugins: [compiler] },
    );
    expect(value).toBe(7);
  }, 120_000);

  it('reads a CommonJS file of the project that commonjsOptions includes', async () => {
    const { value } = await ran(
      {
        'main.js': USING.replace("'it'", "'./it.cjs'"),
        'it.cjs': `exports.use = async (t) => {${SEVEN}};`,
      },
      { build: { commonjsOptions: { include: [/it\.cjs/, /node_modules/] } } },
    );
    expect(value).toBe(7);
  }, 120_000);

  it.each([
    [
      'a UMD package',
      `(function (g, f) { typeof exports === 'object' && typeof module !== 'undefined' ? f(exports) : f((g.L = {})); })(this, function (e) { e.write = () => 'w'; });`,
    ],
    [
      'a package that names module by another name',
      `var e = module; e.exports = { write: () => 'w' };`,
    ],
  ])(
    'builds %s that says write and has nothing to do with TypeShade',
    async (_label, source) => {
      const { value } = await ran({
        'main.js': `${OPEN}import lib from 'lib';\nglobalThis.R = lib.write();\nexport { createDevice };`,
        'node_modules/lib/package.json': JSON.stringify({ name: 'lib', main: 'index.js' }),
        'node_modules/lib/index.js': source,
      });
      expect(value).toBe('w');
    },
    120_000,
  );

  it.each(['App.vue', 'App.svelte'])(
    'writes no text into the markup of %s',
    async (name) => {
      const markup = `<!-- the <script> of it -->\n<svelte:head><script src="x.js"></script></svelte:head>\n<p on="write">x</p>`;
      const compiler = {
        name: 'markup',
        transform: (code: string, id: string) =>
          id.endsWith(name)
            ? {
                code: `export const source = ${JSON.stringify(code)};\nexport const use = async (t) => {${SEVEN}};`,
                map: null,
              }
            : null,
      };
      const { value } = await ran(
        {
          'main.js': `${OPEN}import { source, use } from './${name}';\n${ON_CPU('return [source, await use(t)];')}`,
          [name]: markup,
        },
        { plugins: [compiler] },
      );
      expect(value).toEqual([markup, 7]);
    },
    120_000,
  );
});

const REACH = `
import { createDevice } from 'typeshade/runtime';
import { fuse } from 'typeshade/fuse';
import scene from './scene.shade.ts';
export const open = (device) => createDevice({ device });
export const scopes = async () => {
  const device = await createDevice({ prefer: ['cpu'] });
  return [(await fuse(() => {})) !== undefined, (await device.fuse(() => {})) !== undefined];
};
export async function fill(device) {
  const texture = device.texture({ size: [2, 2], format: 'rgba8unorm', mipLevelCount: 2 });
  texture.write(new Uint8Array(16));
  texture.generateMipmaps();
  await device.wait();
}
export async function record(device) {
  const pipeline = await device.load(scene).render({ targets: ['rgba8unorm'] });
  const counts = device.array(new Uint32Array([3, 1, 0, 0]));
  const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
  const frame = device.frame();
  frame.pass({ color: [target] }, (pass) => pass.draw(pipeline, {}, { indirect: counts }));
  await frame.submit();
}
`;

interface Reach {
  open(gpu: unknown): Promise<Device>;
  scopes(): Promise<readonly boolean[]>;
  fill(device: Device): Promise<void>;
  record(device: Device): Promise<void>;
}

describe('a built page reaches its parts (change 0220)', () => {
  let built: Reach;

  beforeAll(async () => {
    const out = await build({ 'main.js': REACH, 'scene.shade.ts': SHADER }, { write: true });
    writeFileSync(join(out.dir, 'out', 'package.json'), '{"type":"module"}');
    built = (await import(pathToFileURL(join(out.dir, 'out', 'main.js')).href)) as Reach;
  }, 120_000);

  it('draws from an indirect record', async () => {
    const fake = fakeDevice();
    const device = await built.open(fake.device);
    await built.record(device);
    expect(fake.indirectBuffers).toHaveLength(1);
    await device.dispose();
  });

  it('runs fuse() of typeshade/fuse and device.fuse()', async () => {
    expect(await built.scopes()).toEqual([true, true]);
  });

  it('writes and fills the mip levels of a texture on the WebGL2 tier', async () => {
    const fake = fakeGl();
    const device = await built.open(fake.gl);
    await built.fill(device);
    expect(device.tier).toBe('webgl2');
    expect(fake.calls.some((c) => c.startsWith('texSubImage2D('))).toBe(true);
    await device.dispose();
  });
});

const KERNELS = `"use typeshade";
export class P { life: f32 = 2.; }
export function lives(xs: array<P>, out: array<f32>): void {
  for (let i = 0; i < xs.length; i++) out[i] = xs[i].life;
}
export function total(xs: array<P>): f32 {
  let sum: f32 = 0.;
  for (let i = 0; i < xs.length; i++) sum += xs[i].life;
  return sum + f32(xs.length);
}
export declare const data: storage<array<f32>>;
@vertex export function corner(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(data[i], 0., 0., 1.);
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const RESULTS = `
import { createDevice, zeros } from ${RUNTIME};
import scene, { P, total } from './scene.shade.ts';
export const open = (device) => createDevice(device ? { device } : { prefer: ['cpu'] });
export const made = () => total(zeros(P, 3));
export async function kept(device) {
  const used = device.use();
  const result = total(zeros(P, 3));
  used.dispose();
  const value = Array.from(await result.read());
  const { live } = device.statistics;
  device.release(result);
  return { value, live };
}
export async function drawn(device, bindings, geometry) {
  const pipeline = await device.load(scene).render({ targets: ['rgba8unorm'] });
  const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
  const frame = device.frame();
  frame.pass({ color: [target] }, (pass) => pass.draw(pipeline, bindings, geometry));
  await frame.submit();
}
`;

interface Results {
  open(gpu?: unknown): Promise<Device>;
  made(): { read(): Promise<ArrayLike<number>> };
  kept(device: Device): Promise<{ value: number[]; live: number }>;
  drawn(device: Device, bindings: object, geometry: object): Promise<void>;
}

describe('a page that names no array() takes the Buffer of a kernel result (change 0220)', () => {
  let built: Results;
  let held: string[];

  beforeAll(async () => {
    const out = await build({ 'main.js': RESULTS, 'scene.shade.ts': KERNELS }, { write: true });
    held = partsOf(out.chunks);
    writeFileSync(join(out.dir, 'out', 'package.json'), '{"type":"module"}');
    built = (await import(pathToFileURL(join(out.dir, 'out', 'main.js')).href)) as Results;
  }, 120_000);

  it('holds the arrays part for the kernel call of the shader module', () => {
    expect(held).toEqual(['arrays']);
  });

  it('keeps the result on the device in use, and releases it', async () => {
    const device = await built.open();
    expect(await built.kept(device)).toEqual({ value: [3], live: 1 });
    await device.dispose();
  });

  it('binds the result to a draw on WebGPU', async () => {
    const fake = fakeDevice();
    const device = await built.open(fake.device);
    const result = built.made();
    await result.read();
    await built.drawn(device, { data: result }, { count: 3 });
    await device.dispose();
  });
});

const OWN_BUFFERS = `
import { array } from ${RUNTIME};
export const ofDevice = (d) => ({ data: d.array([0.5]), indices: d.array(new Uint32Array([0, 1, 2])) });
export const free = () => ({ data: array([0.5]), indices: array(new Uint32Array([0, 1, 2])) });
`;

describe('a built page binds and draws the Buffers that array() gives (change 0220)', () => {
  let built: Results & {
    ofDevice(device: Device): { data: unknown; indices: unknown };
    free(): { data: unknown; indices: unknown };
  };

  beforeAll(async () => {
    const out = await build(
      { 'main.js': `${RESULTS}\n${OWN_BUFFERS}`, 'scene.shade.ts': KERNELS },
      { write: true },
    );
    writeFileSync(join(out.dir, 'out', 'package.json'), '{"type":"module"}');
    built = (await import(pathToFileURL(join(out.dir, 'out', 'main.js')).href)) as typeof built;
  }, 120_000);

  it.each(['ofDevice', 'free'] as const)(
    'as a binding and as the indices, from %s',
    async (from) => {
      const fake = fakeDevice();
      const device = await built.open(fake.device);
      const { data, indices } = from === 'free' ? built.free() : built.ofDevice(device);
      await built.drawn(device, { data }, { indices, count: 3 });
      await device.dispose();
    },
  );

  it('refuses release() of a value that is no Buffer', async () => {
    const device = await built.open();
    const { label } = device as unknown as { readonly label: string };
    expect(thrown(() => device.release({} as never))).toBe(
      `${label}.release(): takes a Buffer this device made with array().`,
    );
    await device.dispose();
  });
});

describe('the other host code that gives a Buffer (change 0220)', () => {
  it.each([
    [
      'typeshade/algorithms',
      `import { fill } from ${JSON.stringify(join(SRC, 'algorithms', 'index.ts'))};\nexport const use = (x) => fill(x, 1);`,
    ],
  ])(
    'holds the arrays part for %s',
    async (_what, source) => {
      const built = await build({ 'main.js': `${DRAW}\n${source}` });
      expect(partsOf(built.chunks)).toEqual(['arrays']);
    },
    120_000,
  );

  it.each([
    ['an array that a kernel function makes', '', `ramp(zeros(P, 3))`, [0, 2, 4]],
    [
      'the reduction of typeshade/algorithms over one',
      `import { sum } from ${JSON.stringify(join(SRC, 'algorithms', 'index.ts'))};`,
      `sum(ramp(zeros(P, 3)))`,
      [6],
    ],
  ])(
    'keeps on the device in use, reads and releases %s',
    async (_what, imports, call, value) => {
      const out = await build(
        {
          'main.js': `
import { createDevice, zeros } from ${RUNTIME};
import { P, ramp } from './ramp.shade.ts';
${imports}
export async function run() {
  const device = await createDevice({ prefer: ['cpu'] });
  const used = device.use();
  const result = ${call};
  used.dispose();
  const value = Array.from(await result.read());
  const before = device.statistics.live;
  device.release(result);
  await device.dispose();
  return { value, held: before > 0 };
}
`,
          'ramp.shade.ts': `"use typeshade";
export class P { life: f32 = 2.; }
export function ramp(xs: array<P>): f32[] {
  const out = new Float32Array(xs.length);
  for (let i: u32 = 0; i < xs.length; i++) out[i] = xs[i].life + f32(i) * 2.;
  return out;
}
`,
        },
        { write: true },
      );
      expect(partsOf(out.chunks)).toEqual(['arrays']);
      writeFileSync(join(out.dir, 'out', 'package.json'), '{"type":"module"}');
      const built = (await import(pathToFileURL(join(out.dir, 'out', 'main.js')).href)) as {
        run(): Promise<unknown>;
      };
      expect(await built.run()).toEqual({ value, held: true });
    },
    120_000,
  );

  it('holds the store and the binding of a Buffer for a page that names fuse()', async () => {
    const built = await build({ 'main.js': `${DRAW}\n${FEATURES.fuse}` });
    expect(modulesOf(built.chunks)).toContain('runtime/device/buffer-store.ts');
    expect(modulesOf(built.chunks)).toContain('runtime/program/resident-binding.ts');
  }, 120_000);
});
