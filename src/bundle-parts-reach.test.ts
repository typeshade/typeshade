// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { typeshade } from './vite.js';
import {
  build,
  modulesOf,
  ON_CPU,
  OPEN,
  partsOf,
  project,
  ran,
  removeProjects,
  SEVEN,
  type Built,
} from './testing/parts-build.js';

afterAll(removeProjects);

const EVERY_WORD = `
export const use = (o) => [
  o.write(1), o.array([1]), o.arrayAs, o.fuse(), o.indirect, o.generateMipmaps(), o.callKernel(),
];
`;

const USE = `export const use = async (t) => {${SEVEN}};`;
const assigns = (code: string): boolean => /parts(\$\d+)?\.textureWrite = /.test(code);

function chunksOf(built: Built, entry: string): Built['chunks'] {
  const byName = new Map(built.chunks.map((c) => [c.fileName, c]));
  const seen = new Set<string>();
  const pending = [`${entry}.js`];
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    const chunk = byName.get(name);
    if (chunk === undefined || seen.has(name)) continue;
    seen.add(name);
    pending.push(...chunk.imports, ...chunk.dynamicImports);
  }
  return built.chunks.filter((c) => seen.has(c.fileName));
}

const loadedBy = (built: Built, entry: string): string =>
  chunksOf(built, entry)
    .map((c) => c.code)
    .join('');

const PARTS = ['arrays', 'fuse', 'indirect', 'mipmaps', 'texture-write'];

describe('a part comes only where an entry reaches the file and the runtime (change 0220)', () => {
  it('gives a page that never reaches the runtime no part and no runtime module', async () => {
    const built = await build(
      {
        'words.js': EVERY_WORD,
        'app.js': `${OPEN}export { createDevice };\nexport const go = (d, t) => [d.array([1]), d.fuse(() => {}), t.write(), t.generateMipmaps(), { indirect: 1 }];`,
      },
      { entries: { words: 'words.js', app: 'app.js' } },
    );
    expect(partsOf(built.chunks)).toEqual([...PARTS]);
    const words = modulesOf(chunksOf(built, 'words'));
    expect(words.filter((m) => /^(?:runtime|core|rhi)\b/.test(m))).toEqual([]);
    expect(loadedBy(built, 'words')).not.toContain('typeshade-part');
  }, 120_000);

  it('gives a page that imports the runtime by name and names no part none', async () => {
    const built = await build({ 'main.js': `${OPEN}export { createDevice };` });
    expect(partsOf(built.chunks)).toEqual([]);
  }, 120_000);

  it('keeps the part of every word under treeshake: false', async () => {
    const built = await build({ 'main.js': EVERY_WORD }, { treeshake: false });
    expect(partsOf(built.chunks)).toEqual(PARTS);
  }, 120_000);

  it('gives a build with no runtime at all no part', async () => {
    const built = await build({ 'main.js': EVERY_WORD });
    expect(partsOf(built.chunks)).toEqual([]);
  }, 120_000);

  it('gives the part to the entry with the runtime, and not to a word of another entry', async () => {
    const built = await build(
      {
        'one.js': `${OPEN}import { use } from './lib.js';\nexport { createDevice, use };`,
        'two.js': `export const w = (o) => o.write();`,
        'lib.js': USE,
      },
      { entries: { one: 'one.js', two: 'two.js' } },
    );
    expect(assigns(loadedBy(built, 'one'))).toBe(true);
    expect(assigns(loadedBy(built, 'two'))).toBe(false);
  }, 120_000);

  it('keeps the part of a module that two entries share, where one of them has the runtime', async () => {
    const built = await build(
      {
        'one.js': `${OPEN}import { w } from './shared.js';\nexport { createDevice, w };`,
        'two.js': `export { w } from './shared.js';`,
        'shared.js': `export const w = (o) => o.write();`,
      },
      { entries: { one: 'one.js', two: 'two.js' } },
    );
    expect(assigns(loadedBy(built, 'one'))).toBe(true);
    expect(partsOf(built.chunks)).toEqual(['texture-write']);
  }, 120_000);

  it('gives no part for a module that two entries without the runtime share', async () => {
    const built = await build(
      {
        'one.js': `export { w } from './shared.js';`,
        'two.js': `export { w } from './shared.js';`,
        'three.js': `${OPEN}export { createDevice };`,
        'shared.js': `export const w = (o) => o.write();`,
      },
      { entries: { one: 'one.js', two: 'two.js', three: 'three.js' } },
    );
    expect(partsOf(built.chunks)).toEqual([]);
  }, 120_000);

  it('decides in a build with CommonJS, a style, JSON and import.meta.glob', async () => {
    const built = await build(
      {
        'words.js': `import lib from 'lib';\nimport './a.css';\nimport data from './d.json';\nconst found = import.meta.glob('./g/*.js');\nexport { lib, data, found };`,
        'app.js': `${OPEN}export { createDevice };\nexport const w = (t) => t.write();`,
        'a.css': 'p { color: red }',
        'd.json': '{ "write": 1 }',
        'g/one.js': `export const one = (o) => o.write();`,
        'node_modules/lib/package.json': JSON.stringify({ name: 'lib', main: 'index.js' }),
        'node_modules/lib/index.js': `const own = require('./own.js');\nmodule.exports = { use: (t) => t.write(own) };`,
        'node_modules/lib/own.js': 'module.exports = 1;',
      },
      { entries: { words: 'words.js', app: 'app.js' } },
    );
    expect(partsOf(built.chunks)).toEqual(['texture-write']);
    expect(assigns(loadedBy(built, 'words'))).toBe(false);
  }, 120_000);

  it.each([
    [
      'a module that only takes the texture',
      { 'main.js': `${OPEN}import { use } from './lib.js';\n${ON_CPU('return use(t);')}` },
    ],
    [
      'that module behind import()',
      { 'main.js': `${OPEN}${ON_CPU("return (await import('./lib.js')).use(t);")}` },
    ],
    [
      'the runtime behind import()',
      {
        'main.js': `import { use } from './lib.js';\nglobalThis.R=(async()=>{const {run}=await import('./device.js');return run(use);})();`,
        'device.js': `${OPEN}export const run = async (use) => {const d=await createDevice({prefer:['cpu']});return use(d.texture({size:[2,2],format:'rgba8unorm'}));};`,
      },
    ],
    [
      'both behind import()',
      {
        'main.js': `globalThis.R=(async()=>{const {run}=await import('./device.js');const {use}=await import('./lib.js');return run(use);})();`,
        'device.js': `${OPEN}export const run = async (use) => {const d=await createDevice({prefer:['cpu']});return use(d.texture({size:[2,2],format:'rgba8unorm'}));};`,
      },
    ],
    [
      'a cycle between the module and the one that opens the device',
      {
        'main.js': `import { start } from './device.js';\nglobalThis.R=start();`,
        'device.js': `${OPEN}import { use } from './lib.js';\nexport const open = async () => (await createDevice({prefer:['cpu']})).texture({size:[2,2],format:'rgba8unorm'});\nexport const start = async () => use(await open());`,
        'lib.js': `import { open } from './device.js';\nexport const again = open;\nexport const use = async (t) => {${SEVEN}};`,
      },
    ],
  ])(
    'runs the write of %s',
    async (_label, files) => {
      const { value, built } = await ran({ 'lib.js': USE, ...files });
      expect(value).toBe(7);
      expect(partsOf(built.chunks)).toEqual(['texture-write']);
    },
    120_000,
  );

  it('gives no part to a cycle that never reaches the runtime', async () => {
    const built = await build({
      'main.js': `export { a } from './a.js';`,
      'a.js': `import { b } from './b.js';\nexport const a = (o) => o.write(b);`,
      'b.js': `import { a } from './a.js';\nexport const b = () => a;`,
    });
    expect(partsOf(built.chunks)).toEqual([]);
  }, 120_000);

  it('adds and removes the part when build --watch adds and removes the runtime', async () => {
    const without = `import { use } from './lib.js';\nexport { use };`;
    const withRuntime = `${OPEN}${without}\nexport { createDevice };`;
    const dir = project({ 'main.js': without, 'lib.js': USE });
    const { build: viteBuild } = await import('vite');
    const watcher = (await viteBuild({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()],
      resolve: {
        alias: [
          { find: /^typeshade\/runtime$/, replacement: join(import.meta.dirname, 'runtime.ts') },
        ],
      },
      build: {
        watch: {},
        outDir: join(dir, 'out'),
        minify: false,
        modulePreload: false,
        rollupOptions: { input: join(dir, 'main.js'), preserveEntrySignatures: 'strict' },
      },
    })) as unknown as {
      on(event: 'event', listener: (e: { code: string; error?: Error }) => void): void;
      close(): Promise<void>;
    };
    const held: boolean[] = [];
    const next = [withRuntime, without];
    try {
      await new Promise<void>((resolve, reject) => {
        watcher.on('event', (e) => {
          if (e.code === 'ERROR') reject(e.error);
          if (e.code !== 'END') return;
          const code = readdirSync(join(dir, 'out', 'assets'))
            .map((f) => readFileSync(join(dir, 'out', 'assets', f), 'utf8'))
            .join('');
          held.push(assigns(code));
          const source = next.shift();
          if (source === undefined) resolve();
          else writeFileSync(join(dir, 'main.js'), source);
        });
      });
    } finally {
      await watcher.close();
    }
    expect(held).toEqual([false, true, false]);
  }, 120_000);

  it('takes no part where the runtime stays outside the bundle', async () => {
    const built = await build(
      {
        'main.js': `import { createDevice } from 'typeshade/runtime';\nimport { make } from './ramp.shade.ts';\nexport { createDevice, make };\nexport const w = (t) => t.write();`,
        'ramp.shade.ts': `"use typeshade";
export function make(xs: array<f32>): f32[] {
  const out = new Float32Array(xs.length);
  for (let i: u32 = 0; i < xs.length; i++) out[i] = xs[i] * 2.;
  return out;
}
`,
      },
      {
        external: (id) => id.startsWith('typeshade'),
        config: { resolve: {} },
        build: { lib: { entry: 'main.js', formats: ['es'], fileName: () => 'main.js' } },
      },
    );
    const imported = built.chunks.flatMap((c) => [...c.imports, ...c.dynamicImports]);
    const own = new Set(built.chunks.map((c) => c.fileName));
    expect(imported.filter((i) => !own.has(i) && !i.startsWith('typeshade/'))).toEqual([]);
    expect(imported).toContain('typeshade/runtime/internal');
    expect(partsOf(built.chunks)).toEqual([]);
    expect(built.chunks.map((c) => c.code).join('')).not.toContain('typeshade-part');
  }, 120_000);

  it('refuses a write in a script that shares a device and loads no runtime', async () => {
    const built = await build(
      {
        'one.js': `${OPEN}window.open = async () => (await createDevice({prefer:['cpu']})).texture({size:[2,2],format:'rgba8unorm'});`,
        'two.js': `window.write = (t) => t.write(new Uint8Array(16));`,
      },
      { entries: { one: 'one.js', two: 'two.js' }, write: true },
    );
    writeFileSync(join(built.dir, 'out', 'package.json'), '{"type":"module"}');
    const shared = globalThis as { window?: unknown };
    const had = Object.hasOwn(shared, 'window');
    const before = shared.window;
    const window_: { open?: () => Promise<unknown>; write?: (t: unknown) => void } = {};
    shared.window = window_;
    try {
      for (const entry of ['one', 'two'])
        await import(pathToFileURL(join(built.dir, 'out', `${entry}.js`)).href);
      const texture = await window_.open!();
      expect(() => window_.write!(texture)).toThrow(
        new TypeError(
          'write(): the build holds no code for this. Write the name "write" in a file that the page loads together with typeshade/runtime, so that the build includes it.',
        ),
      );
    } finally {
      if (had) shared.window = before;
      else delete shared.window;
    }
  }, 120_000);
});

const WRITES = `export const w = async (t) => {${SEVEN}};`;
const GUIDE = `export { w } from './shared.js';`;
const RUNTIME_FILE = JSON.stringify(join(import.meta.dirname, 'runtime.ts'));
const FROM_PROJECT = "'../../src/runtime.ts'";
const COMPILER = "'../../src/core/version.ts'";
const opened = (from: string): string =>
  `import { createDevice } from ${from};\nexport const open = async () => (await createDevice({prefer:['cpu']})).texture({size:[2,2],format:'rgba8unorm'});`;
const PLAY = `import { w } from './shared.js';\nimport { open } from './device.js';\nglobalThis.R=open().then(w);`;

async function played(built: Built): Promise<unknown> {
  writeFileSync(join(built.dir, 'out', 'package.json'), '{"type":"module"}');
  const globals = globalThis as { R?: unknown };
  globals.R = undefined;
  await import(pathToFileURL(join(built.dir, 'out', 'play.js')).href);
  return await globals.R;
}

const holdsNoRuntime = (built: Built, entry: string): void => {
  expect(
    modulesOf(chunksOf(built, entry)).filter((m) => /^(?:runtime|core|rhi)\b/.test(m)),
  ).toEqual([]);
};

describe('a file that pages with and without the runtime share (change 0220)', () => {
  it.each([
    ['imports the runtime', {}],
    [
      'loads the runtime behind import()',
      {
        'play.js': `import { w } from './shared.js';\nglobalThis.R=import('./device.js').then((d)=>d.open()).then(w);`,
      },
    ],
    [
      'loads the file and the runtime behind import()',
      {
        'play.js': `globalThis.R=import('./device.js').then(async (d)=>(await import('./shared.js')).w(await d.open()));`,
      },
    ],
    ['has no side effect in its package', { 'package.json': '{"sideEffects":false}' }],
    ['imports the runtime by an absolute path', { 'device.js': opened(RUNTIME_FILE) }],
    ['imports the runtime by a relative path', { 'device.js': opened(FROM_PROJECT) }],
    [
      'imports the runtime by a relative path behind import()',
      {
        'device.js': `export const open = async () => (await (await import(${FROM_PROJECT})).createDevice({prefer:['cpu']})).texture({size:[2,2],format:'rgba8unorm'});`,
      },
    ],
  ])(
    'runs the write of the page that %s, and gives the other page nothing',
    async (_label, files) => {
      const built = await build(
        {
          'guide.js': GUIDE,
          'play.js': PLAY,
          'device.js': opened("'typeshade/runtime'"),
          'shared.js': WRITES,
          ...files,
        },
        { entries: { guide: 'guide.js', play: 'play.js' }, write: true },
      );
      holdsNoRuntime(built, 'guide');
      expect(await played(built)).toBe(7);
    },
    120_000,
  );

  it.each([
    ['imports the runtime by an alias', { 'device.js': opened("'@gpu'") }],
    [
      'takes the runtime through a file that passes on a relative import',
      {
        'device.js': `import make from './gpu.js';\nexport const open = async () => (await make({prefer:['cpu']})).texture({size:[2,2],format:'rgba8unorm'});`,
        'gpu.js': `import { createDevice } from ${FROM_PROJECT};\nexport default createDevice;`,
        'package.json': '{"sideEffects":false}',
      },
    ],
    [
      'takes the runtime through export * of a relative path',
      {
        'device.js': opened("'./gpu.js'"),
        'gpu.js': `export * from ${FROM_PROJECT};`,
        'package.json': '{"sideEffects":false}',
      },
    ],
    [
      'takes the runtime through a file that only passes it on',
      {
        'device.js': opened("'./gpu.js'"),
        'gpu.js': `export { createDevice } from 'typeshade/runtime';`,
        'package.json': '{"sideEffects":false}',
      },
    ],
    [
      'takes the runtime through a file that imports it and exports it',
      {
        'device.js': `import make from './gpu.js';\nexport const open = async () => (await make({prefer:['cpu']})).texture({size:[2,2],format:'rgba8unorm'});`,
        'gpu.js': `import { createDevice } from 'typeshade/runtime';\nexport default createDevice;`,
        'package.json': '{"sideEffects":false}',
      },
    ],
  ])(
    'keeps the part on the shared file for a page that %s',
    async (_label, files) => {
      const built = await build(
        { 'guide.js': GUIDE, 'play.js': PLAY, 'shared.js': WRITES, ...files },
        {
          entries: { guide: 'guide.js', play: 'play.js' },
          write: true,
          config: {
            resolve: {
              alias: {
                '@gpu': join(import.meta.dirname, 'runtime.ts'),
                'typeshade/runtime': join(import.meta.dirname, 'runtime.ts'),
              },
            },
          },
        },
      );
      expect(assigns(loadedBy(built, 'guide'))).toBe(true);
      expect(await played(built)).toBe(7);
    },
    120_000,
  );

  it.each([
    ['the runtime', `import('./device.js').then((d)=>d.open()).then(w)`],
    [
      'the runtime and a second user of the file',
      `import('./device.js').then(async (d)=>(await import('./late.js')).w(await d.open()))`,
    ],
  ])(
    'keeps the part out of the first load of a page that loads %s by import()',
    async (_label, run) => {
      const built = await build(
        {
          'play.js': `import { w } from './shared.js';\nglobalThis.R=${run};\nexport { w };`,
          'late.js': `export { w } from './shared.js';`,
          'device.js': opened(FROM_PROJECT),
          'shared.js': WRITES,
        },
        { entries: { play: 'play.js' }, write: true },
      );
      const byName = new Map(built.chunks.map((c) => [c.fileName, c]));
      const first = new Set(['play.js']);
      for (const name of first) for (const next of byName.get(name)!.imports) first.add(next);
      const loaded = built.chunks.filter((c) => first.has(c.fileName));
      expect(modulesOf(loaded).filter((m) => /^(?:runtime|core|rhi)\b/.test(m))).toEqual([]);
      expect(await played(built)).toBe(7);
    },
    120_000,
  );

  it('adds no part to a file that imports only the compiler of the package', async () => {
    const built = await build(
      {
        'guide.js': GUIDE,
        'play.js': `import { version } from './tool.js';\n${PLAY}\nexport { version };`,
        'device.js': opened(FROM_PROJECT),
        'tool.js': `import { VERSION } from ${COMPILER};\nexport const version = () => VERSION;`,
        'shared.js': WRITES,
      },
      { entries: { guide: 'guide.js', play: 'play.js' } },
    );
    const added = built.chunks
      .flatMap((c) => Object.entries(c.modules))
      .filter(([id, m]) => id.startsWith('\0typeshade-part:') && m.renderedLength > 0);
    expect(added.map(([id]) => id.slice(id.indexOf(':d:')))).toEqual([':d:texture-write']);
  }, 120_000);

  it('gives no part to a page with the runtime that does not load the shared file', async () => {
    const built = await build(
      {
        'guide.js': GUIDE,
        'play.js': PLAY,
        'device.js': opened("'typeshade/runtime'"),
        'shared.js': WRITES,
        'other.js': `${OPEN}export { createDevice };`,
      },
      { entries: { guide: 'guide.js', play: 'play.js', other: 'other.js' } },
    );
    expect(assigns(loadedBy(built, 'play'))).toBe(true);
    expect(assigns(loadedBy(built, 'other'))).toBe(false);
  }, 120_000);

  it('moves the part when build --watch gives an entry the runtime and takes it back', async () => {
    const dir = project({
      'guide.js': GUIDE,
      'play.js': PLAY,
      'device.js': opened("'typeshade/runtime'"),
      'shared.js': WRITES,
      'other.js': `${OPEN}export { createDevice };`,
    });
    let chunks: Built['chunks'] = [];
    const { build: viteBuild } = await import('vite');
    const watcher = (await viteBuild({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [
        typeshade(),
        {
          name: 'chunks',
          generateBundle(_options: unknown, bundle: object) {
            chunks = (Object.values(bundle) as Built['chunks'][number][]).filter(
              (c) => c.type === 'chunk',
            );
          },
        },
      ],
      resolve: {
        alias: [
          { find: /^typeshade\/runtime$/, replacement: join(import.meta.dirname, 'runtime.ts') },
        ],
      },
      build: {
        watch: {},
        outDir: join(dir, 'out'),
        minify: false,
        modulePreload: false,
        rollupOptions: {
          input: Object.fromEntries(
            ['guide', 'play', 'other'].map((name) => [name, join(dir, `${name}.js`)]),
          ),
          preserveEntrySignatures: 'strict',
          output: { entryFileNames: '[name].js' },
        },
      },
    })) as unknown as {
      on(event: 'event', listener: (e: { code: string; error?: Error }) => void): void;
      close(): Promise<void>;
    };
    const held: boolean[][] = [];
    const next = [`${OPEN}${GUIDE}\nexport { createDevice };`, GUIDE];
    try {
      await new Promise<void>((resolve, reject) => {
        watcher.on('event', (e) => {
          if (e.code === 'ERROR') reject(e.error);
          if (e.code !== 'END') return;
          const built = { dir, chunks };
          held.push(['guide', 'play', 'other'].map((name) => assigns(loadedBy(built, name))));
          const source = next.shift();
          if (source === undefined) resolve();
          else writeFileSync(join(dir, 'guide.js'), source);
        });
      });
    } finally {
      await watcher.close();
    }
    expect(held).toEqual([
      [false, true, false],
      [true, true, false],
      [false, true, false],
    ]);
  }, 120_000);
});
