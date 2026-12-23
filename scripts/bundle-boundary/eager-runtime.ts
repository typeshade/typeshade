// The eager chunk of a page that runs the program runtime and loads the compiler on its first edit.
//
// The runtime is a small part of the library, and a bundler keeps one copy of each module. A
// module that both the runtime and the compiler import lands in the chunk the runtime loads at
// once, with every part of it that the compiler uses. This check builds the way the website does
// (Vite, Rollup, `createDevice` of `src/runtime.ts` in the entry, the compiler behind dynamic
// imports) and builds the runtime alone. It compares the two eager chunks:
//
// 1. A module of more than `EXTRA_MODULE_BYTES` bytes in the eager chunk with the compiler, which
//    the standalone runtime does not load, is a compiler module that reached the eager chunk.
// 2. The eager chunk with the compiler may weigh at most `EAGER_SLACK_BYTES` more than the
//    standalone runtime. The rest is what the two share in modules both use.
//
// The numbers are measured with the same build, so a change of the bundler moves both of them.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

/** The most the eager chunk with the compiler may weigh above the standalone runtime, in raw
 *  bytes. Measured 2026-12-01 at 5,636 (the modules `console`, `device-info`, `manifest-types`
 *  and a few smaller ones that the compiler uses more of than the runtime, and the loader of the
 *  dynamic imports). Raised to 6142 on 2026-12-09 (change 0174, milestone 1), the measured number,
 *  by the owner's word of 2026-12-08 on room: the change touched the compiler-shared modules
 *  `core/cpu-texture.ts` and `core/kernel-texture.ts` and added `core/host-entry/image-source.ts`.
 *  Raised to 6255 on 2026-12-11 (change 0182, S1), the measured number: `core/host-globals.ts`
 *  and `core/gl-types.ts` reach the eager chunk through the compiler-shared modules.
 *  Raised to 6386 on 2026-12-14 (change 0182, S5), the measured number: the new modules
 *  `core/ir/nodes/function-readers.ts` and `core/ir/nodes/raw-stmt.ts` change the module boundaries.
 *  Raised to 6388 on 2026-12-14 (change 0188, D4), the measured number of the merge with S5.
 *  Raised to 6390 on 2026-12-14 (change 0050, W2), the measured number.
 *  Raised to 6391 on 2026-12-14 (change 0186, C1), the measured number: the compressed format table.
 *  Raised to 6392 on 2026-12-14 (change 0186, C1), the measured number: the texts of the refusals.
 *  Raised to 6401 on 2026-12-14 (change 0177, M5), the measured number: `CpuTexture` holds levels.
 *  Raised to 6404 on 2026-12-15 (change 0177, M5), the measured number of the merge with C1 of change 0186.
 *  Raised to 6410 on 2026-12-15 (change 0186, C2), the measured number: the WebGL2 compressed blocks.
 *  Raised to 6411 on 2026-12-15 (change 0177, M2), the measured number: the mip options and views.
 *  Raised to 6453 on 2026-12-15 (change 0186, C3), the measured number: the compression report and refusals of the device.
 *  Raised to 6464 on 2026-12-15 (change 0185, I2), the measured number: the indirect form of a draw
 *  and its new modules change the module boundaries.
 *  Set to 6452 on 2026-12-15 (change 0177, M4), the measured number after generateMipmaps and the merge of 0185 I3.
 *  Raised to 6505 on 2026-12-15 (#1259), the measured number: the CPU tier is a lazy chunk, so its
 *  entry moves behind a dynamic import.
 *  Raised to 6685 on 2026-12-15 (change 0194, milestone b), the measured number: the request-log
 *  names that the runtime and the fallback pass share.
 *  Raised to 6703 on 2026-12-15 (#1267), the measured number: the refusals of a Buffer or a texture
 *  of another GPU device add a module, two registries and a module for gpuHandle.
 *  Raised to 6830 on 2026-12-16 (change 0196), the measured number: the planner slot, the loader of the
 *  executor and the in-order flag of a merged report.
 *  Raised to 8334 on 2026-12-16 (change 0174, milestone 4), the measured number: `createRuntime` left
 *  the entry, so the standalone runtime is the chunk of `createDevice`, which holds the call layer,
 *  and what the compiler shares with it counts as extra (scripts/bundle-boundary.ts, D38 of the record).
 *  Raised to 8338 on 2026-12-22 (#2543), the measured number: the 121 modules of the eager chunk and
 *  their rendered lengths equal those of main, and the 4 bytes are longer minified names.
 *  The bytes were not measured for each module. Lower it when a change brings the number down.
 *  Raised to 8340 on 2026-12-22 (createDevice() refuses an unknown option key, OD-13), the measured
 *  number: the list of the keys and its refusal.
 *  Raised to 8464 on 2026-12-23 (configure(), device.load() and device.fuse() refuse an unknown
 *  option key, OD-13), the measured number: the lists of the keys and their refusals. The bytes
 *  were not measured for each module.
 *  Set to 8131 on 2026-12-23, the measured number, with #2718: the kernel loops on WebGL2 size their
 *  textures in `core/gl-texture-size.ts` and `core/gl-lost-context.ts`.
 *  Raised to 8132 on 2026-12-23 (#2940), the measured number: the marker of a struct that the
 *  compiler made is one more module that the compiler and the runtime share.
 *  Raised to 8145 on 2026-12-23 (the third batch of fixes), the measured number: longer minified
 *  names in the generated entry that loads the lazy chunks.
 *  Raised to 8206 on 2026-12-23 (#1279), the measured number: the bit counts are a table that the
 *  CPU builtins and the constant evaluator share.
 *  Raised to 8273 on 2026-12-23 (the operations of an `f64`), the measured number: both chunks gain
 *  the same two modules, `core/fp64/host-words.ts` and `core/fp64/df64-lib/split.ts`, with equal
 *  rendered lengths, and the 67 bytes are longer minified names.
 *  Raised to 8274 on 2026-12-23 (#2803, #2824), the measured number: `core/own-field.ts` and
 *  `core/workgroup-memory.ts` are two more modules.
 *  Raised to 8289 on 2026-12-23 (host symbols in the IR, change 0209), the measured number. The
 *  bytes were not measured for each module.
 *  Raised to 8293 on 2026-12-24 (#3080), the measured number: the names of the GLSL helpers of the
 *  packs and `ldexp`. The bytes were not measured for each module. */
export const EAGER_SLACK_BYTES = 8293;

/** The most bytes of a module that only the eager chunk with the compiler holds. A module a
 *  runtime helper imports and the compiler uses more of brings a few hundred bytes. */
export const EXTRA_MODULE_BYTES = 1000;

/** What the website imports lazily, as the compiler's chunk: the modules `live-shader-compile.ts`
 *  and the playground's language worker import. */
export const LAZY_COMPILER_ENTRIES: readonly string[] = [
  'src/index.ts',
  'src/language-service/index.ts',
  'src/core/reflect.ts',
  'src/core/oracle.ts',
  'src/core/ir/nodes.ts',
  'src/core/passes/console-buffer.ts',
  'src/core/backends/wgsl.ts',
  'src/core/backends/glsl.ts',
  'src/core/passes/opt/optimize.ts',
  'src/core/cpu-runtime.ts',
  'src/compiler/ts/source-file.ts',
  'src/fuse.ts',
  'src/dev.ts',
];

export const RUNTIME_ENTRY = 'src/runtime.ts';

/** One emitted chunk, as the build reports it. `modules` maps each source module to the bytes it
 *  renders in this chunk. `imports` lists the chunks it imports statically. */
export interface Chunk {
  readonly name: string;
  readonly code: string;
  readonly isEntry: boolean;
  readonly imports: readonly string[];
  readonly modules: Readonly<Record<string, number>>;
}

/** The chunks a page fetches before any dynamic import: the entry and its static imports. */
export interface EagerGraph {
  readonly raw: number;
  readonly gzip: number;
  readonly chunks: number;
  readonly modules: ReadonlyMap<string, number>;
}

export function eagerGraph(chunks: readonly Chunk[]): EagerGraph {
  const byName = new Map(chunks.map((c) => [c.name, c]));
  const entry = chunks.find((c) => c.isEntry);
  if (entry === undefined) throw new Error('the build produced no entry chunk');
  const seen = new Set<string>();
  const modules = new Map<string, number>();
  let raw = 0;
  let gzip = 0;
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const chunk = byName.get(name);
    if (chunk === undefined) throw new Error(`the entry imports ${name}, which was not emitted`);
    raw += Buffer.byteLength(chunk.code);
    gzip += gzipSync(chunk.code, { level: 9 }).length;
    for (const [module, bytes] of Object.entries(chunk.modules))
      modules.set(module, (modules.get(module) ?? 0) + bytes);
    for (const next of chunk.imports) visit(next);
  };
  visit(entry.name);
  return { raw, gzip, chunks: seen.size, modules };
}

/** What the check refuses. `alone` is the eager chunk of the runtime with no compiler in the page,
 *  `shared` the one with the compiler behind dynamic imports; `ignored` names the modules of the
 *  measuring entry itself. */
export function eagerProblems(
  alone: EagerGraph,
  shared: EagerGraph,
  ignored: (module: string) => boolean,
  slack: number = EAGER_SLACK_BYTES,
  extra: number = EXTRA_MODULE_BYTES,
): string[] {
  const problems: string[] = [];
  for (const [module, bytes] of shared.modules)
    if (!alone.modules.has(module) && !ignored(module) && bytes > extra)
      problems.push(
        `${module} (${bytes} bytes) is in the eager chunk of the runtime with a lazy compiler, and the runtime alone does not load it`,
      );
  if (shared.raw > alone.raw + slack)
    problems.push(
      `the eager chunk with a lazy compiler is ${shared.raw} bytes, ${shared.raw - alone.raw} over the runtime alone (${alone.raw}); the most allowed is ${slack}`,
    );
  return problems;
}

/** The instrument: a build that holds no compiler in a lazy chunk, or an eager chunk without the
 *  runtime, measures nothing. */
export function eagerBlindness(
  alone: EagerGraph,
  shared: EagerGraph,
  chunks: readonly Chunk[],
): string[] {
  const problems: string[] = [];
  const lazyCompiler = chunks.some(
    (c) => !c.isEntry && Object.keys(c.modules).some((m) => m.includes('src/compiler/')),
  );
  if (!lazyCompiler) problems.push('no lazy chunk holds a module of src/compiler/: it is blind');
  const hasRuntime = (g: EagerGraph): boolean =>
    [...g.modules.keys()].some((m) => m.endsWith('src/runtime/program.ts'));
  if (!hasRuntime(alone) || !hasRuntime(shared))
    problems.push('an eager chunk lacks src/runtime/program.ts: it is blind');
  return problems;
}

interface ViteBuild {
  build(config: object): Promise<unknown>;
}

interface Built {
  readonly output: readonly Emitted[];
}

interface Emitted {
  readonly type: string;
  readonly fileName: string;
  readonly code?: string;
  readonly isEntry?: boolean;
  readonly imports?: readonly string[];
  readonly modules?: Readonly<Record<string, { readonly renderedLength: number }>>;
}

async function buildChunks(root: string, dir: string, source: string): Promise<Chunk[]> {
  const entry = join(dir, 'entry.ts');
  writeFileSync(entry, source);
  const vite = (await import('vite')) as unknown as ViteBuild;
  const result = (await vite.build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: 'esbuild',
      target: 'es2022',
      rollupOptions: {
        input: entry,
        external: [/^node:/],
        output: { format: 'es' },
      },
    },
  })) as Built | readonly Built[];
  const builds: readonly Built[] = Array.isArray(result)
    ? (result as readonly Built[])
    : [result as Built];
  return builds
    .flatMap((b) => b.output)
    .filter((o) => o.type === 'chunk')
    .map((o) => ({
      name: o.fileName,
      code: o.code ?? '',
      isEntry: o.isEntry === true,
      imports: o.imports ?? [],
      modules: Object.fromEntries(
        Object.entries(o.modules ?? {}).map(([id, m]) => [
          id.startsWith('\0') || !id.startsWith('/')
            ? id
            : relative(root, id).replaceAll('\\', '/'),
          m.renderedLength,
        ]),
      ),
    }));
}

export interface EagerMeasure {
  readonly alone: EagerGraph;
  readonly shared: EagerGraph;
  readonly problems: string[];
}

/** Build the runtime alone and with the compiler behind dynamic imports, and compare. */
export async function measureEagerRuntime(root: string): Promise<EagerMeasure> {
  const dir = join(root, 'dist', '.bundle-boundary-eager');
  mkdirSync(dir, { recursive: true });
  try {
    const runtime = `import { createDevice } from ${JSON.stringify(resolve(root, RUNTIME_ENTRY))};\nconsole.log(createDevice);\n`;
    const lazy = LAZY_COMPILER_ENTRIES.map(
      (file, i) =>
        `(globalThis as Record<string, unknown>).lazy${i} = () => import(${JSON.stringify(resolve(root, file))});\n`,
    ).join('');
    const aloneChunks = await buildChunks(root, dir, runtime);
    const sharedChunks = await buildChunks(root, dir, runtime + lazy);
    const alone = eagerGraph(aloneChunks);
    const shared = eagerGraph(sharedChunks);
    const wrapper = relative(root, join(dir, 'entry.ts')).replaceAll('\\', '/');
    const ignored = (module: string): boolean => module === wrapper || module.startsWith('..');
    return {
      alone,
      shared,
      problems: [
        ...eagerBlindness(alone, shared, sharedChunks),
        ...eagerProblems(alone, shared, ignored),
      ],
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
