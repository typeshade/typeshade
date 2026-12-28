// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assigns,
  build,
  loadedBy,
  modulesOf,
  opened,
  OPEN,
  partsOf,
  played,
  removeProjects,
  RUNTIME,
  SRC,
  WRITES,
  type Options,
} from './testing/parts-build.js';

afterAll(removeProjects);

const NAMED = "'typeshade/runtime'";
const DEVICE = opened(NAMED);
const OPENS = `${OPEN}export const make = () => createDevice();`;
const STORE = `let set;\nexport const texture = new Promise((r) => { set = r; });\nexport { set };`;
const GIVES = `import { open } from './device.js';\nimport { set } from './store.js';\nopen().then(set);`;
const TAKES = `import { texture } from './store.js';\nimport { w } from './shared.js';\nglobalThis.R = texture.then(w);`;

async function handed(
  files: Readonly<Record<string, string>>,
  options: Options & { readonly run?: readonly string[] } = {},
): Promise<unknown> {
  const entries = options.entries ?? { give: 'give.js', play: 'play.js' };
  const built = await build(
    { 'device.js': DEVICE, 'shared.js': WRITES, ...files },
    { ...options, entries, write: true },
  );
  let value: unknown;
  for (const entry of options.run ?? Object.keys(entries)) value = await played(built, entry);
  return value;
}

describe('a device that passes between entries through a module (change 0220)', () => {
  it('runs a write where the two entries share that module', async () => {
    expect(await handed({ 'store.js': STORE, 'give.js': GIVES, 'play.js': TAKES })).toBe(7);
  }, 120_000);

  it('runs a write where a third entry passes it on through a second module', async () => {
    const files = {
      'store.js': STORE,
      'second.js': STORE,
      'give.js': GIVES,
      'relay.js': `import { texture } from './store.js';\nimport { set } from './second.js';\ntexture.then(set);`,
      'play.js': `import { texture } from './second.js';\nimport { w } from './shared.js';\nglobalThis.R = texture.then(w);`,
    };
    const entries = { give: 'give.js', relay: 'relay.js', play: 'play.js' };
    expect(await handed(files, { entries })).toBe(7);
  }, 120_000);

  it('runs a write in an emitted chunk that shares that module', async () => {
    const emits = {
      name: 'emits',
      buildStart(this: { emitFile(f: object): void; environment: { config: { root: string } } }) {
        this.emitFile({
          type: 'chunk',
          id: join(this.environment.config.root, 'play.js'),
          fileName: 'play.js',
        });
      },
    };
    const files = { 'store.js': STORE, 'give.js': GIVES, 'play.js': TAKES };
    const options = { entries: { give: 'give.js' }, plugins: [emits], run: ['give', 'play'] };
    expect(await handed(files, options)).toBe(7);
  }, 120_000);

  const LIBRARY = {
    lib: {
      entry: { index: 'index.js', fx: 'fx.js' },
      formats: ['es'],
      fileName: (_format: string, name: string) => `${name}.js`,
    },
  };

  it.each([
    ['the build', { build: LIBRARY }],
    [
      'one environment',
      {
        builder: true,
        config: {
          builder: { sharedConfigBuild: true },
          environments: { client: { build: LIBRARY } },
        },
      },
    ],
  ])(
    'runs a write of a library of %s whose consumer joins two entries',
    async (_where, options) => {
      const built = await build(
        { 'index.js': `export { open } from './device.js';`, 'fx.js': WRITES, 'device.js': DEVICE },
        { ...options, entries: { index: 'index.js', fx: 'fx.js' }, write: true },
      );
      writeFileSync(
        join(built.dir, 'out', 'use.js'),
        `import { open } from './index.js';\nimport { w } from './fx.js';\nglobalThis.R = open().then(w);`,
      );
      expect(await played(built, 'use')).toBe(7);
    },
    120_000,
  );

  it('keeps every word of a library build, and none where nothing can read its slot', async () => {
    const lib = { build: { lib: { entry: 'main.js', formats: ['es'] } } };
    const words = `export const w = (o) => o.write();`;
    const held = await build({ 'main.js': `${OPEN}export { createDevice };\n${words}` }, lib);
    expect(partsOf(held.chunks)).toEqual(['texture-write']);
    const none = await build({ 'main.js': words }, lib);
    expect(partsOf(none.chunks)).toEqual([]);
    expect(modulesOf(none.chunks).filter((m) => /^(?:runtime|core|rhi)\b/.test(m))).toEqual([]);
  }, 120_000);

  it('adds no part for a runtime import under treeshake: false', async () => {
    const built = await build({ 'main.js': OPENS }, { treeshake: false });
    expect(partsOf(built.chunks)).toEqual(['arrays']);
  }, 120_000);
});

describe('an import() that another plugin resolves (change 0220)', () => {
  const resolves = (source: string, answer: object) => ({
    name: 'resolves',
    resolveDynamicImport: (s: unknown) => (s === source ? answer : null),
  });

  it.each([
    ['the module that holds the word', 'virtual:shared', 'shared.js', "'typeshade/runtime'"],
    ['the runtime', 'virtual:runtime', join(SRC, 'runtime.ts'), "'virtual:runtime'"],
  ])(
    'runs the write where it is %s',
    async (_label, source, target, from) => {
      const word = from === NAMED;
      const built = await build(
        {
          'main.js': word
            ? `import { open } from './device.js';\nglobalThis.R = open().then(async (t) => (await import('virtual:shared')).w(t));`
            : `${WRITES.replace('export ', '')}\nglobalThis.R = import('virtual:runtime').then(async (r) => w((await r.createDevice({ prefer: ['cpu'] })).texture({ size: [2, 2], format: 'rgba8unorm' })));`,
          'device.js': DEVICE,
          'shared.js': WRITES,
        },
        {
          write: true,
          plugins: [
            {
              name: 'resolves',
              resolveDynamicImport(this: unknown, s: unknown, importer: string) {
                if (s !== source) return null;
                return { id: word ? join(importer, '..', target) : target };
              },
            },
          ],
        },
      );
      expect(await played(built, 'main')).toBe(7);
    },
    120_000,
  );

  it('still decides where the answer is outside the bundle', async () => {
    const built = await build(
      {
        'main.js': `${OPEN}export { createDevice };\nexport const load = () => import('virtual:out');`,
        'guide.js': `export const w = (o) => o.write();`,
      },
      {
        entries: { main: 'main.js', guide: 'guide.js' },
        plugins: [resolves('virtual:out', { id: 'https://example.com/a.js', external: true })],
      },
    );
    expect(partsOf(built.chunks)).toEqual([]);
  }, 120_000);
});

describe('a module graph with a cycle and a top-level await (change 0220)', () => {
  const MAKE = `export async function make() { return createDevice({ prefer: ['cpu'] }); }\nglobalThis.R = r;`;
  const TEXTURE = `.texture({ size: [2, 2], format: 'rgba8unorm' })`;

  it.each([
    ['write', `await use((await make())${TEXTURE})`, WRITES.replace(' w ', ' use '), 7],
    [
      'fuse',
      'await use(await make())',
      `export const use = async (d) => { let n = 0; await d.fuse(() => { n = 5; }); return n; };`,
      5,
    ],
  ])(
    'installs the part of %s before the module that imports the runtime calls it',
    async (_word, call, use, result) => {
      const built = await build(
        {
          'main.js': `import { createDevice } from ${RUNTIME};\nimport { r } from './w.js';\n${MAKE}`,
          'w.js': `import { make } from './main.js';\nimport { use } from './u.js';\nexport const r = ${call};`,
          'u.js': use,
          'other.js': `export * from './u.js';`,
        },
        { entries: { main: 'main.js', other: 'other.js' }, write: true },
      );
      expect(await played(built, 'main')).toBe(result);
    },
    120_000,
  );
});

describe('which modules two entries share (change 0220)', () => {
  it('gives no part for a helper of the bundler alone', async () => {
    const built = await build(
      {
        'guide.js': `export const w = async (o) => (await import('./lazy.js')).x(o.write());`,
        'play.js': `${OPENS}\nexport const load = () => import('./lazy2.js');`,
        'lazy.js': `export const x = (a) => a;`,
        'lazy2.js': `export const y = 1;`,
      },
      { entries: { guide: 'guide.js', play: 'play.js' }, build: { modulePreload: true } },
    );
    expect(assigns(loadedBy(built, 'play'))).toBe(false);
    expect(partsOf(built.chunks)).toEqual([]);
  }, 120_000);

  it('moves the part for a module that both share, a data module too', async () => {
    const built = await build(
      {
        'guide.js': `import data from './data.json';\nexport const w = (o) => o.write(data);`,
        'play.js': `import data from './data.json';\n${OPENS}\nexport { data };`,
        'data.json': '{ "a": 1 }',
      },
      { entries: { guide: 'guide.js', play: 'play.js' } },
    );
    expect(assigns(loadedBy(built, 'play'))).toBe(true);
    expect(assigns(loadedBy(built, 'guide'))).toBe(false);
  }, 120_000);

  it('gives the page that does not load the runtime nothing where it loads it lazily elsewhere', async () => {
    const built = await build(
      {
        'play.js': `${OPENS}\nimport './shared.js';`,
        'guide.js': `export const open = () => import('./demo.js');`,
        'demo.js': `export { w } from './shared.js';`,
        'shared.js': `export const w = (o) => o.write();\nglobalThis.shared = w;`,
      },
      { entries: { play: 'play.js', guide: 'guide.js' } },
    );
    expect(assigns(loadedBy(built, 'play'))).toBe(true);
    expect(assigns(loadedBy(built, 'guide'))).toBe(false);
  }, 120_000);

  it('counts an entry that another module imports as an entry', async () => {
    const built = await build(
      {
        'guide.js': `export const w = (o) => o.write();\nglobalThis.shared = w;`,
        'play.js': `${OPENS}\nimport './guide.js';`,
      },
      { entries: { guide: 'guide.js', play: 'play.js' } },
    );
    expect(assigns(loadedBy(built, 'play'))).toBe(true);
    expect(assigns(loadedBy(built, 'guide'))).toBe(false);
  }, 120_000);
});
