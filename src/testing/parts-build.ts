import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { typeshade } from '../vite.js';

export const SRC = join(import.meta.dirname, '..');
export const TEMP_ROOT = join(SRC, '..', '.bun-test');
export const RUNTIME = JSON.stringify(join(SRC, 'runtime.ts'));
const dirs: string[] = [];
export const removeProjects = (): void => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
};

export interface Chunk {
  readonly type: string;
  readonly fileName: string;
  readonly isEntry: boolean;
  readonly name: string;
  readonly imports: readonly string[];
  readonly dynamicImports: readonly string[];
  readonly code: string;
  readonly modules: Readonly<Record<string, { readonly renderedLength: number }>>;
}

export interface Built {
  readonly chunks: readonly Chunk[];
  readonly dir: string;
}

export function project(files: Readonly<Record<string, string>>): string {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const dir = mkdtempSync(join(TEMP_ROOT, 'typeshade-parts-'));
  dirs.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

export interface Options {
  readonly builder?: boolean;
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

export async function build(files: Readonly<Record<string, string>>, options: Options = {}) {
  const dir = project(files);
  const { build: viteBuild, createBuilder } = await import('vite');
  const input = Object.fromEntries(
    Object.entries(options.entries ?? { main: 'main.js' }).map(([k, v]) => [k, join(dir, v)]),
  );
  const buildOf = async (config: Parameters<typeof viteBuild>[0]) => {
    if (options.builder !== true) return viteBuild(config);
    const builder = await createBuilder(config);
    return builder.build(builder.environments['client']!);
  };
  const out = (await buildOf({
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

export const modulesOf = (chunks: readonly Chunk[]): string[] =>
  chunks.flatMap((c) =>
    Object.entries(c.modules)
      .filter(([, m]) => m.renderedLength > 0)
      .map(([id]) => relative(SRC, id).replaceAll('\\', '/')),
  );

export const partsOf = (chunks: readonly Chunk[]): string[] =>
  modulesOf(chunks)
    .filter((m) => /^runtime\/parts\/(?!all)/.test(m))
    .map((m) => m.slice('runtime/parts/'.length, -'.ts'.length))
    .sort();

export async function ran(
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

export const OPEN = `import { createDevice } from 'typeshade/runtime';\n`;
export const SEVEN = `t.write(new Uint8Array(16).fill(7));return (await t.read())[0];`;
export const ON_CPU = (body: string): string =>
  `globalThis.R=(async()=>{const d=await createDevice({prefer:['cpu']});const t=d.texture({size:[2,2],format:'rgba8unorm'});${body}})();`;
export const LIB = `export const use = async (t) => {${SEVEN}};`;

export function chunksOf(built: Built, entry: string): Built['chunks'] {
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

export const loadedBy = (built: Built, entry: string): string =>
  chunksOf(built, entry)
    .map((c) => c.code)
    .join('');

export const assigns = (code: string): boolean => /parts(\$\d+)?\.textureWrite = /.test(code);

export const holdsNoRuntime = (built: Built, entry: string): boolean =>
  modulesOf(chunksOf(built, entry)).every((m) => !/^(?:runtime|core|rhi)\b/.test(m));

export const WRITES = `export const w = async (t) => {${SEVEN}};`;
export const GUIDE = `export { w } from './shared.js';`;
export const RUNTIME_FILE = JSON.stringify(join(SRC, 'runtime.ts'));
export const FROM_PROJECT = "'../../src/runtime.ts'";
export const COMPILER = "'../../src/core/version.ts'";
export const opened = (from: string): string =>
  `import { createDevice } from ${from};\nexport const open = async () => (await createDevice({prefer:['cpu']})).texture({size:[2,2],format:'rgba8unorm'});`;
export const PLAY = `import { w } from './shared.js';\nimport { open } from './device.js';\nglobalThis.R=open().then(w);`;

export async function played(built: Built, entry = 'play'): Promise<unknown> {
  writeFileSync(join(built.dir, 'out', 'package.json'), '{"type":"module"}');
  const globals = globalThis as { R?: unknown };
  globals.R = undefined;
  await import(pathToFileURL(join(built.dir, 'out', `${entry}.js`)).href);
  return await globals.R;
}
