// Verifies: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test';
import { SourceMap, type SourceMapPayload, type SourceMapping } from 'node:module';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fakeGl } from './rhi/webgl2-fake-gl.js';
import type { Pack } from './core/manifest-types.js';
import type { Device } from './runtime.js';
import { fakeDevice } from './runtime/testing/fake-device.js';
import { bothTake } from './testing/both-halves.js';
import type { LoadFormContext, ResolveOptions } from './vite-load-form.js';
import { typeshade } from './vite.js';

const SRC = import.meta.dirname;
const TEMP_ROOT = join(SRC, '..', '.bun-test');
const VERSION = '#version 300 es';
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const SHADER = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@vertex export function corner(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
@compute([1]) export function step(g: builtin<"global_invocation_id">): void { xs[g.x] += 1.; }
export function twice(x: f32): f32 { return x * 2.; }
`;

interface ModuleGraph {
  getModuleIds(): Iterable<string>;
  getModuleInfo(id: string): { readonly meta: Readonly<Record<string, unknown>> };
}
interface Chunk {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry: boolean;
  readonly name: string;
  readonly imports: readonly string[];
  readonly code: string;
  readonly modules: Readonly<Record<string, { readonly code: string | null }>>;
}
interface Built {
  readonly dir: string;
  readonly chunks: readonly Chunk[];
}
interface Options {
  readonly entries?: readonly string[];
  readonly plugins?: readonly object[];
  readonly config?: object;
  readonly build?: object;
  readonly output?: object;
  readonly minify?: boolean;
}

function project(files: Readonly<Record<string, string>>): string {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-form-'));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

async function build(
  files: Readonly<Record<string, string>>,
  { entries = ['main'], plugins = [typeshade()], ...options }: Options = {},
): Promise<Built> {
  const dir = project(files);
  const { build: viteBuild } = await import('vite');
  const out = (await viteBuild({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    plugins: plugins as never[],
    ...options.config,
    build: {
      outDir: join(dir, 'out'),
      minify: options.minify === true ? 'esbuild' : false,
      target: 'es2022',
      modulePreload: false,
      ...options.build,
      rollupOptions: {
        input: Object.fromEntries(entries.map((e) => [e, join(dir, `${e}.js`)])),
        preserveEntrySignatures: 'strict',
        output: { format: 'es', entryFileNames: '[name].js', ...options.output },
      },
    },
  })) as unknown as { output: Chunk[] } | { output: Chunk[] }[];
  writeFileSync(join(dir, 'out', 'package.json'), '{"type":"module"}');
  const { output } = Array.isArray(out) ? out[0]! : out;
  return { dir, chunks: output.filter((c) => c.type === 'chunk') };
}

function firstLoad({ chunks }: Built, entry: string): Chunk[] {
  const seen = new Set<Chunk>();
  const pending = [`${entry}.js`];
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    const chunk = chunks.find((c) => c.fileName === name);
    if (chunk === undefined || seen.has(chunk)) continue;
    seen.add(chunk);
    pending.push(...chunk.imports);
  }
  return [...seen];
}

const formOf = (built: Built, entry: string, shader: string): string => {
  const texts = firstLoad(built, entry).flatMap((c) =>
    Object.entries(c.modules)
      .filter(([id]) => id.includes(`/${shader}.shade.ts`))
      .map(([, m]) => m.code ?? ''),
  );
  if (!texts.some((t) => t.includes('@fragment'))) return 'no manifest';
  return texts.some((t) => t.includes(VERSION)) ? 'whole form' : 'load form';
};

const load = async <T>({ dir }: Built, entry = 'main'): Promise<T> =>
  (await import(pathToFileURL(join(dir, 'out', `${entry}.js`)).href)) as T;

const DEVICE = `import { createDevice } from 'typeshade/runtime';\n`;
const USES: readonly (readonly [string, string, string])[] = [
  ['load form', 'device.load(program)', 'export const f = (d) => d.load(program);'],
  [
    'load form',
    'createDevice({ programs })',
    `${DEVICE}export const f = () => createDevice({ programs: [program] });`,
  ],
  ['whole form', 'a field', 'export const f = () => program.wgsl;'],
  ['whole form', 'a copy', 'export const f = () => ({ ...program });'],
  ['whole form', 'a post', 'export const f = (w) => w.postMessage({ programs: [program] });'],
  ['whole form', 'a re-export', 'export { program };'],
  ['whole form', 'a table', 'export const f = { program };'],
  [
    'whole form',
    'an own function',
    'const g = (d, p) => d.load(p); export const f = (d) => g(d, program);',
  ],
  [
    'whole form',
    '#load',
    'export class A { #load(p) { return p; } f() { return this.#load(program); } }',
  ],
  [
    'whole form',
    'super.load',
    'export const f = (B) => class extends B { f() { return super.load(program); } };',
  ],
  [
    'whole form',
    'an own createDevice',
    'export const f = (createDevice) => createDevice({ programs: [program] });',
  ],
  [
    'whole form',
    'a createDevice of another file',
    `import { createDevice } from './own.js';\nexport const f = () => createDevice({ programs: [program] });`,
  ],
  ['whole form', 'the word manifest', 'export const f = (d) => [d.load(program), "manifest"];'],
];

describe('the form that each page gets for its use of the default import (change 0223)', () => {
  let built: Built;
  beforeAll(async () => {
    bothTake(SHADER);
    const files: Record<string, string> = {
      'named.js': `import program, { twice } from './named.shade.ts';\nexport const f = (d) => [twice(2), d.load(program)];`,
      'named.shade.ts': SHADER,
      'space.js': `import * as all from './space.shade.ts';\nexport const f = (d) => d.load(all.default);`,
      'space.shade.ts': SHADER,
      'lazy.js': `export const f = async (d) => d.load((await import('./lazy.shade.ts')).default);`,
      'lazy.shade.ts': SHADER,
      'calls.js': `export { twice } from './calls.shade.ts';`,
      'calls.shade.ts': SHADER,
    };
    const own = 'export const createDevice = ({ programs }) => JSON.stringify(programs);';
    USES.forEach(([, , code], i) => {
      files[`use${i}.js`] = `import program from './use${i}.shade.ts';\n${code}`;
      files[`use${i}.shade.ts`] = SHADER;
    });
    built = await build(
      { ...files, 'own.js': own },
      {
        entries: Object.keys(files)
          .filter((f) => f.endsWith('.js'))
          .map((f) => f.slice(0, -3)),
      },
    );
  }, 120_000);

  it.each(USES.map(([form, use], i) => [form, use, `use${i}`] as const))(
    'is the %s for %s',
    (form, _use, entry) => {
      expect(formOf(built, entry, entry)).toBe(form);
    },
  );

  it('is the load form beside a named import, which still runs', async () => {
    expect(formOf(built, 'named', 'named')).toBe('load form');
    const { f } = await load<{ f(d: object): unknown[] }>(built, 'named');
    expect(f({ load: (p: Pack) => p.wgsl.includes('@fragment') })).toEqual([4, true]);
  });

  it('is the whole form for import * as and import()', async () => {
    expect(formOf(built, 'space', 'space')).toBe('whole form');
    const { f } = await load<{ f(d: object): Promise<unknown> }>(built, 'lazy');
    expect(await f({ load: (p: Pack) => JSON.stringify(p.gl).includes(VERSION) })).toBe(true);
  });

  it('leaves what other plugins read and give at the imports of the file', async () => {
    const seen: unknown[] = [];
    const virtual = {
      name: 'virtual',
      enforce: 'pre',
      async resolveId(
        this: LoadFormContext,
        source: string,
        importer: string,
        options: ResolveOptions,
      ) {
        if (source === 'virt') {
          seen.push(options.attributes);
          return `\0virt-${options.attributes?.['type']}`;
        }
        if (source !== './scene.shade.ts') return null;
        const found = await this.resolve(source, importer, { ...options, skipSelf: true });
        return { ...found, meta: { virtual: { mark: 1 } } };
      },
      load: (id: string) => (id.startsWith('\0virt-') ? `export default "${id.slice(1)}";` : null),
    };
    const marks: unknown[] = [];
    const reader = {
      name: 'reader',
      buildEnd(this: ModuleGraph) {
        for (const id of this.getModuleIds())
          if (id.includes('typeshade-load') && !id.includes('typeshade-load-gl'))
            marks.push(this.getModuleInfo(id).meta['virtual']);
      },
    };
    const built = await build(
      {
        'scene.shade.ts': SHADER,
        'main.js': `import scene from './scene.shade.ts';
import kind from 'virt' with { type: 'v' };
export const go = (d) => d.load(scene);
export { kind };`,
      },
      { plugins: [typeshade(), virtual, reader] },
    );
    expect(built.chunks.map((c) => c.code).join('')).toContain('virt-v');
    expect(new Set(seen.map((s) => JSON.stringify(s)))).toEqual(new Set(['{"type":"v"}']));
    expect(marks).toContainEqual({ mark: 1 });
  });

  it('is no manifest at all for a page that imports a function', () => {
    expect(formOf(built, 'calls', 'calls')).toBe('no manifest');
    const text = firstLoad(built, 'calls').map((c) => c.code);
    expect(text.join('')).not.toMatch(/is not in this page|loadForm|wholeForm/);
  });
});

const TWO_COLORS = `${SHADER}@fragment export function blue(): vec4 { return vec4(0., 0., 0.75, 1.); }
`;
const DRAWN = SHADER.replace(/declare const xs.*\n/, '').replace(/@compute.*\n/, '');

const BOTH = {
  'main.js': `import { createDevice } from 'typeshade/runtime';
import scene from './scene.shade.ts';
const box = { load(p) { return (this.kept = p); } };
box.load(scene);
export const program = box.kept;
export const open = (options) => createDevice({ ...options });
export const loaded = (d) => d.load(scene);
export const whole = () => import('./late.js').then((late) => late.scene);
export async function draw(d, p) {
  const pipeline = await d.load(p).render({ fragment: 'paint', targets: ['rgba8unorm'] });
  if (p.entries.some((e) => e.name === 'step')) await d.load(p).compute('step');
  const target = d.texture({ size: [2, 2], format: 'rgba8unorm' });
  const frame = d.frame();
  frame.pass({ color: [target] }, (pass) => pass.draw(pipeline, {}, { count: 3 }));
  await frame.submit();
}
`,
  'late.js': `import scene from './scene.shade.ts';\nexport { scene };`,
  'scene.shade.ts': SHADER,
};

interface Page {
  readonly program: Pack;
  open(options: object): Promise<Device>;
  loaded(device: Device): { readonly manifest: Pack };
  whole(): Promise<Pack>;
  draw(device: Device, program: Pack): Promise<void>;
}

const refusal = (field: string): string =>
  `"${field}" of scene.shade.ts is not in this page: each file that imports the program only loads it. To keep it, write the word "manifest" in the code of such a file, for example in a list of strings.`;

const glDevice = (page: Page) => {
  const gl = fakeGl({ returns: { getExtension: () => ({}) } });
  return page.open({ device: gl.gl }).then((device) => ({ device, gl }));
};

describe('a built page that only loads a program (change 0223)', () => {
  it('keeps its gl in a chunk of its own, and its glsl in none', async () => {
    const { 'late.js': _late, ...files } = BOTH;
    const main = files['main.js'].replace(/.*late\.js.*\n/, '');
    const built = await build({ ...files, 'main.js': main, 'scene.shade.ts': DRAWN });
    expect(formOf(built, 'main', 'scene')).toBe('load form');
    const holding = built.chunks.filter(
      (c) => c.code.includes('void main()') && /scene/.test(c.name),
    );
    expect(holding).toHaveLength(1);
    expect(built.chunks.map((c) => c.code).join('')).not.toMatch(/"?glsl"?: ?\{/);
  }, 120_000);

  it('refuses each read, copy and post of the GLSL until a file brings the whole form', async () => {
    bothTake(DRAWN);
    const page = await load<Page>(await build({ ...BOTH, 'scene.shade.ts': DRAWN }));
    const { program } = page;
    const gpu = await page.open({ device: fakeDevice().device });
    const { manifest } = page.loaded(gpu);
    expect(manifest).toBe(program);
    for (const field of ['gl', 'glsl'] as const) {
      expect(() => program[field]).toThrow(new TypeError(refusal(field)));
      expect(() => manifest[field]).toThrow(refusal(field));
    }
    const copies = [
      () => JSON.stringify(program),
      () => ({ ...manifest }),
      () => Object.entries(program),
      () => structuredClone(program),
    ];
    for (const copy of copies) expect(copy).toThrow(TypeError);
    await page.draw(gpu, program);
    Object.freeze(program);
    expect(await page.whole()).toBe(program);
    for (const copy of copies) expect(copy).not.toThrow();
    expect(JSON.stringify(manifest.gl)).toContain(VERSION);
    expect(manifest.glsl!.fragment).toContain(VERSION);
    await gpu.dispose();
  }, 120_000);

  it('draws and computes on WebGL2, through a Proxy and Object.create too', async () => {
    const page = await load<Page>(await build(BOTH));
    const { device, gl } = await glDevice(page);
    const { program } = page;
    for (const p of [program, new Proxy(program, {}), Object.create(program) as Pack]) {
      const before = gl.of('drawArraysInstanced', 'drawArrays').length;
      await page.draw(device, p);
      expect(gl.of('drawArraysInstanced', 'drawArrays').length).toBeGreaterThan(before);
    }
    expect(() => program.gl).toThrow(refusal('gl'));
    await device.dispose();
  }, 120_000);

  it('rejects render() on WebGL2 when the second module does not load, and draws on WebGPU', async () => {
    const built = await build(BOTH);
    const out = join(built.dir, 'out', 'assets');
    const second = built.chunks.filter((c) =>
      Object.keys(c.modules).some((id) => id.endsWith('?typeshade-load-gl')),
    );
    expect(second).toHaveLength(1);
    const files = readdirSync(out).filter((f) => second[0]!.fileName.endsWith(f));
    for (const f of files) rmSync(join(out, f));
    const page = await load<Page>(built);
    const { device } = await glDevice(page);
    const program = device.load(page.program);
    const state = { fragment: 'paint', targets: ['rgba8unorm'] } as const;
    await expect(program.render(state as never)).rejects.toThrow();
    await expect(program.compute('step' as never)).rejects.toThrow();
    const gpu = await page.open({ device: fakeDevice().device });
    await page.draw(gpu, page.program);
    await gpu.dispose();
    await device.dispose();
  }, 120_000);

  it('gives one object when the file with the whole form runs first', async () => {
    const built = await build({
      'main.js': `import { scene, copy } from './reads.js';\nimport { kept } from './loads.js';\nexport { scene, copy, kept };`,
      'reads.js': `import scene from './scene.shade.ts';\nexport const copy = { ...scene };\nexport { scene };`,
      'loads.js': `import scene from './scene.shade.ts';\nconst box = { load: (p) => p };\nexport const kept = box.load(scene);`,
      'scene.shade.ts': SHADER,
    });
    const page = await load<{ scene: Pack; copy: Pack; kept: Pack }>(built);
    expect(page.kept).toBe(page.scene);
    expect(page.copy.gl).toBe(page.kept.gl);
  }, 120_000);

  it('runs its modules in the order of the imports, in a circle too', async () => {
    const other = SHADER.replace('vec4(1., 0.', 'vec4(0.625, 0.');
    const built = await build({
      'main.js': `import scene, { twice } from './scene.shade.ts';
import other from './other.shade.ts';
import { got } from './b.js';
export function go(d) { return [d.load(scene), d.load(other), twice(2)]; }
export const result = () => got;`,
      'b.js': `import { go } from './main.js';\nexport const got = go({ load: (p) => p.wgsl.includes('0.625') });`,
      'scene.shade.ts': SHADER,
      'other.shade.ts': other,
    });
    expect(formOf(built, 'main', 'scene')).toBe('load form');
    expect(formOf(built, 'main', 'other')).toBe('load form');
    expect((await load<{ result(): unknown }>(built)).result()).toEqual([false, true, 4]);
  }, 120_000);

  it('leaves the statements around an import with no semicolon, and their source map', async () => {
    const main = `const log = [];
const pick = (x) => (log.push('called'), x)
import scene from './scene.shade.ts'
(() => { log.push('ran') })()
export const write = (d) => d.load(scene);
export { log, pick }`;
    const built = await build(
      { 'main.js': main, 'scene.shade.ts': SHADER },
      { build: { sourcemap: true } },
    );
    expect(formOf(built, 'main', 'scene')).toBe('load form');
    expect((await load<{ log: string[] }>(built)).log).toEqual(['ran']);
    const { code, map } = built.chunks.find((c) => c.fileName === 'main.js')! as unknown as {
      code: string;
      map: SourceMapPayload;
    };
    const lines = code.split('\n');
    const sources = new SourceMap(map);
    for (const word of ['log.push("called")', 'log.push("ran")', 'd.load(']) {
      const at = lines.findIndex((l) => l.includes(word));
      const text = word.replaceAll('"', "'");
      const found = sources.findEntry(at, lines[at]!.indexOf(word)) as SourceMapping;
      const original = main.split('\n').findIndex((l) => l.includes(text));
      expect([found.originalLine, found.originalColumn]).toEqual([
        original,
        main.split('\n')[original]!.indexOf(text),
      ]);
    }
  }, 120_000);

  it('compiles on WebGL2 the state that each call was given', async () => {
    const page = await load<Page>(await build({ ...BOTH, 'scene.shade.ts': TWO_COLORS }));
    const { device, gl } = await glDevice(page);
    const program = device.load(page.program);
    const state = { fragment: 'paint', targets: ['rgba8unorm'] };
    const paint = program.render(state as never);
    state.fragment = 'blue';
    await Promise.all([paint, program.render(state as never)]);
    const compiled = JSON.stringify(gl.of('shaderSource'));
    expect(compiled).toContain('vec4(1.0,0.0,0.0,1.0)');
    expect(compiled).toContain('0.75');
    await device.dispose();
  }, 120_000);

  it('refuses a walk through every field of the loaded program, which reaches its manifest', async () => {
    const page = await load<Page>(await build(BOTH));
    const gpu = await page.open({ device: fakeDevice().device });
    const walk = (value: unknown, seen = new Set<unknown>()): void => {
      if (typeof value !== 'object' || value === null || seen.has(value)) return;
      seen.add(value);
      for (const key in value) walk((value as Record<string, unknown>)[key], seen);
    };
    const loaded = page.loaded(gpu);
    expect(() => walk(loaded)).toThrow(TypeError);
    await page.whole();
    expect(() => walk(loaded)).not.toThrow();
    await gpu.dispose();
  }, 120_000);

  it('prints the notes of a shader file once', async () => {
    const info = spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      const shader = `${SHADER}declare function fog(x: f32): f32;
@fragment export function misty(): vec4 { return vec4(fog(1.)); }
`;
      await build({ ...BOTH, 'scene.shade.ts': shader });
      const notes = info.mock.calls.filter(([text]) => String(text).includes('fog'));
      expect(notes).toHaveLength(1);
    } finally {
      info.mockRestore();
    }
  }, 120_000);

  it('refuses a copy that the emit of the host makes', async () => {
    const built = await build(
      {
        ...BOTH,
        'main.js': `import { createDevice } from 'typeshade/runtime';
import scene from './scene.shade.ts';
export const run = async (device) => {
  const d = await createDevice({ device, emit: (p) => ({ ...p }) });
  return d.load(scene, { console: true });
};`,
      },
      { plugins: [typeshade({ ir: true })] },
    );
    const { run } = await load<{ run(device: object): Promise<unknown> }>(built);
    await expect(run(fakeDevice().device)).rejects.toThrow(refusal('gl'));
  }, 120_000);

  it('selects the console variant of a load form', async () => {
    const built = await build({
      'main.js': `import { createDevice } from 'typeshade/runtime';
import scene from './scene.shade.ts';
export const run = async (device) => {
  const d = await createDevice({ device });
  await d.load(scene, { console: true }).compute('step');
};`,
      'scene.shade.ts': SHADER.replace('xs[g.x] += 1.;', 'console.log("at", g.x); xs[g.x] += 1.;'),
    });
    expect(formOf(built, 'main', 'scene')).toBe('load form');
    const gpu = fakeDevice();
    await (await load<{ run(device: object): Promise<void> }>(built)).run(gpu.device);
    expect(gpu.modules.join('')).toContain('_console');
  }, 120_000);
});

describe('a worker whose plugins hold typeshade() (change 0223)', () => {
  it.each([
    ['load form in the format es', 'es', true],
    ['whole form in the format of Vite, one file', undefined, false],
  ] as const)(
    'gets the %s',
    async (_form, format, light) => {
      const dir = project({
        'page.js': `new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });`,
        'worker.js': `import scene from './scene.shade.ts';\nonmessage = (e) => e.data.load(scene);`,
        'scene.shade.ts': SHADER,
      });
      const { build: viteBuild } = await import('vite');
      const out = (await viteBuild({
        root: dir,
        configFile: false,
        logLevel: 'silent',
        plugins: [typeshade()],
        worker: { ...(format === undefined ? {} : { format }), plugins: () => [typeshade()] },
        build: { write: false, minify: false, rollupOptions: { input: join(dir, 'page.js') } },
      })) as unknown as { output: { fileName: string; source?: unknown }[] };
      const worker = out.output.find((o) => /worker/.test(o.fileName))!;
      const text = String(worker.source);
      expect(text.includes('is not in this page')).toBe(light);
      expect(text.includes(VERSION)).toBe(!light);
    },
    120_000,
  );
});

const LOADS = {
  'main.js': `import scene from './scene.shade.ts';\nexport const f = (d) => d.load(scene);`,
  'scene.shade.ts': SHADER,
};
const oneFile = { output: { inlineDynamicImports: true } };

describe('the builds that keep the whole form (change 0223)', () => {
  it.each([
    ['a server build', { build: { ssr: true } }],
    [
      'a build without the plugin of the options hook',
      { plugins: [{ ...typeshade(), options: undefined }] },
    ],
    ['a build with inlineDynamicImports', oneFile],
  ] as readonly (readonly [string, Options])[])(
    'are %s, with the output of today',
    async (_what, options) => {
      const built = await build(LOADS, options);
      const text = built.chunks.map((c) => c.code).join('');
      expect(formOf(built, 'main', 'scene')).toBe('whole form');
      expect(text).not.toMatch(/loadForm|wholeForm|is not in this page/);
      expect(JSON.stringify(built.chunks.map((c) => Object.keys(c.modules)))).not.toContain(
        'typeshade-load',
      );
    },
    120_000,
  );

  it.each([
    ['external', /^typeshade/, 'whole form'],
    ['in the library', undefined, 'load form'],
  ])(
    'are a library build that leaves typeshade external, and not one with typeshade %s',
    async (_where, external, form) => {
      const dir = project(LOADS);
      const { build: viteBuild } = await import('vite');
      const out = (await viteBuild({
        root: dir,
        configFile: false,
        logLevel: 'silent',
        plugins: [typeshade()] as never[],
        build: {
          write: false,
          minify: false,
          lib: { entry: join(dir, 'main.js'), formats: ['es'], fileName: () => 'main.js' },
          ...(external === undefined ? {} : { rollupOptions: { external } }),
        },
      })) as unknown as { output: Chunk[] }[];
      const chunks = out[0]!.output.filter((c) => c.type === 'chunk');
      expect(formOf({ dir, chunks }, 'main', 'scene')).toBe(form);
    },
    120_000,
  );

  it('are a server environment and not the client of one plugin', async () => {
    const dir = project(LOADS);
    const { createBuilder } = await import('vite');
    const environment = (ssr: boolean) => ({
      build: {
        ssr,
        write: false,
        minify: false as const,
        rollupOptions: {
          input: join(dir, 'main.js'),
          preserveEntrySignatures: 'strict' as const,
          output: { entryFileNames: '[name].js' },
        },
      },
    });
    const builder = await createBuilder({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()],
      environments: { client: environment(false), ssr: environment(true) },
    });
    const forms: string[] = [];
    for (const name of ['client', 'ssr', 'client'] as const) {
      const out = (await builder.build(builder.environments[name]!)) as unknown as {
        output: Chunk[];
      };
      const chunks = out.output.filter((c) => c.type === 'chunk');
      forms.push(formOf({ dir, chunks }, 'main', 'scene'));
    }
    expect(forms).toEqual(['load form', 'whole form', 'load form']);
  }, 120_000);

  it('are vite dev', async () => {
    const dir = project(LOADS);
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
      expect((await server.transformRequest('/main.js'))?.code).not.toContain('typeshade-load');
      expect((await server.transformRequest('/scene.shade.ts'))?.code).not.toMatch(/wholeForm/);
    } finally {
      await server.close();
    }
  }, 120_000);
});

describe('build --watch of a page that only loads a program (change 0223)', () => {
  it('builds again when the shader file changes, and writes its view', async () => {
    const dir = project(LOADS);
    const { build: viteBuild } = await import('vite');
    const watcher = (await viteBuild({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()] as never[],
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
    const { readFileSync, existsSync } = await import('node:fs');
    const held: boolean[] = [];
    let late: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        late = setTimeout(() => reject(new Error('the watcher did not build again')), 30_000);
        watcher.on('event', (e) => {
          if (e.code === 'ERROR') reject(e.error);
          if (e.code !== 'END') return;
          const assets = join(dir, 'out', 'assets');
          const text = readdirSync(assets).map((f) => readFileSync(join(assets, f), 'utf8'));
          held.push(text.join('').includes('0.625'));
          if (held.length === 1)
            writeFileSync(
              join(dir, 'scene.shade.ts'),
              SHADER.replace('vec4(1., 0.', 'vec4(0.625, 0.'),
            );
          else resolve();
        });
      });
    } finally {
      clearTimeout(late);
      await watcher.close();
    }
    expect(held).toEqual([false, true]);
    expect(existsSync(join(dir, 'scene.shade.typeshade.ts'))).toBe(true);
  }, 120_000);
});

describe('the first load of a page that draws the program of a shader file (change 0223)', () => {
  const PAGE = `import { createDevice } from 'typeshade/runtime';
import scene from './scene.shade.ts';
export async function draw(canvas) {
  const device = await createDevice({ programs: [scene] });
  const pipeline = await device.load(scene).render({ fragment: 'paint', targets: ['rgba8unorm'] });
  const frame = device.frame();
  frame.pass({ color: [canvas] }, (pass) => pass.draw(pipeline, {}, { count: 3 }));
  await frame.submit();
}
`;
  const MOST = 111_000;

  it(`weighs at most ${MOST.toLocaleString('en-US')} bytes, and holds no GLSL`, async () => {
    const built = await build({ 'main.js': PAGE, 'scene.shade.ts': SHADER }, { minify: true });
    const code = firstLoad(built, 'main').map((c) => c.code);
    expect(code.join('')).not.toContain(VERSION);
    const bytes = code.reduce((n, c) => n + Buffer.byteLength(c), 0);
    expect(bytes).toBeGreaterThan(60_000);
    expect(bytes).toBeLessThanOrEqual(MOST);
  }, 120_000);
});
