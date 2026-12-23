// Verifies: Rule 3.8 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 3.9 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 8.24 (docs/language-design.md; traced in reqs/).
//
// The Vite plugin (`typeshade/vite`, change 0009) and `typeshade sync`, the two writers of a
// shader module's host face. `bun test` loads the plugin through
// `src/testing/bun-typeshade-plugin.ts` (a preload of `bunfig.toml`), so the first case imports a `.shade.ts` the way a host file does and
// calls what it exports; the rest drive the plugin's hook and the command directly.

import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { typeshade } from './vite.js';
import { hostFace } from './compiler/ts/host-face.js';
import { compile } from './compiler/ts/compile.js';
import { compileModule } from './core/oracle.js';
import { runCli, type CliHost } from './cli/run.js';
import { bothRefuse } from './testing/both-halves.js';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
// Each module is written inside this package, under the gitignored `.bun-test/`. A
// module imported at run time resolves a bare specifier from its own directory, as Node and a
// consumer's project do; the generated module imports `typeshade/runtime/internal`, which a
// directory under the system's temporary folder cannot resolve, and one inside the package
// resolves by the package's own name.
const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const tempDir = (): string => {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const d = mkdtempSync(join(TEMP_ROOT, 'typeshade-vite-'));
  dirs.push(d);
  return d;
};

const TERRAIN = `"use typeshade";

export const K: f32 = 0.5;

export function height(p: vec2, k: vec4): f32 {
  return k.x * sin(p.x * k.y) + k.z * cos(p.y * k.w);
}

@fragment export function fs(): vec4 {
  return vec4(height(vec2(0.5, 0.5), vec4(1., K, 2., 0.25)));
}
`;

const PORTABLE_KERNEL = `"use typeshade";
function act(x: f32): f32 { return x * 2.; }
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = act(xs[i]); }
}
`;
const bundleCode = (out: unknown): string =>
  ((Array.isArray(out) ? out[0] : out) as { output: readonly { code?: string }[] }).output
    .map((chunk) => chunk.code ?? '')
    .join('\n');
const fusionOrigins = (code: string): string[] =>
  [...code.matchAll(/"fuse":\{"origin":("(?:\\.|[^"\\])*")/g)].map(
    (match) => JSON.parse(match[1]!) as string,
  );

describe('opt-in portable fusion origins (0122)', () => {
  it('preserves default hook calls and uses the exact namespace with a root', async () => {
    const root = tempDir();
    const file = join(root, 'ops.shade.ts');
    const original = await typeshade().transform(PORTABLE_KERNEL, file);
    expect(fusionOrigins(original!.code)).toEqual([file.replace(/\\/g, '/')]);
    for (const command of ['serve', 'build']) {
      const p = typeshade({ originNamespace: ' @acme/effects ' });
      p.configResolved({ command, root });
      const result = await p.transform(PORTABLE_KERNEL, `${file}?import`);
      expect(fusionOrigins(result!.code)).toEqual([
        JSON.stringify([' @acme/effects ', 'ops.shade.ts']),
      ]);
    }
    const off = typeshade({ originNamespace: 'pkg', fuse: false });
    off.configResolved({ command: 'build', root });
    expect(fusionOrigins((await off.transform(PORTABLE_KERNEL, file))!.code)).toEqual([]);
  });

  it('rejects invalid portable configuration through the plugin before writing a view', async () => {
    expect(() => typeshade({ originNamespace: '' })).toThrow(
      'originNamespace must be a nonempty string',
    );
    const file = join(tempDir(), 'ops.shade.ts');
    for (const root of [undefined, '', 'relative/project']) {
      const p = typeshade({ originNamespace: 'pkg' });
      p.configResolved({ command: 'build', ...(root === undefined ? {} : { root }) });
      await expect(p.transform(PORTABLE_KERNEL, file)).rejects.toThrow('originNamespace requires');
    }
    await expect(
      typeshade({ originNamespace: 'pkg' }).transform(PORTABLE_KERNEL, file),
    ).rejects.toThrow('an absolute Vite root from configResolved');
    const p = typeshade({ originNamespace: 'pkg' });
    p.configResolved({ command: 'build', root: tempDir() });
    await expect(p.transform(PORTABLE_KERNEL, 'ops.shade.ts')).rejects.toThrow(
      'an absolute shader path',
    );
    expect(existsSync(file.replace(/\.ts$/, '.typeshade.ts'))).toBe(false);
  });

  it('distinguishes nested modules and packages while two checkouts produce the same code', async () => {
    const outputs: string[] = [];
    for (const root of [tempDir(), tempDir()]) {
      const p = typeshade({ originNamespace: '@acme/effects' });
      p.configResolved({ command: 'build', root });
      mkdirSync(join(root, 'src'), { recursive: true });
      outputs.push((await p.transform(PORTABLE_KERNEL, join(root, 'src/ops.shade.ts')))!.code);
    }
    expect(outputs[0]).toBe(outputs[1]);
    expect(fusionOrigins(outputs[0]!)).toEqual(['["@acme/effects","src/ops.shade.ts"]']);
    const root = tempDir();
    const origins: string[] = [];
    for (const [namespace, directory] of [
      ['pkg-a', 'src/first'],
      ['pkg-a', 'src/second'],
      ['pkg-b', 'src/first'],
      ['pkg-a', 'node_modules/one/src'],
      ['pkg-a', 'node_modules/two/src'],
    ] as const) {
      mkdirSync(join(root, directory), { recursive: true });
      const p = typeshade({ originNamespace: namespace });
      p.configResolved({ command: 'build', root });
      origins.push(
        ...fusionOrigins(
          (await p.transform(PORTABLE_KERNEL, join(root, directory, 'ops.shade.ts')))!.code,
        ),
      );
    }
    expect(new Set(origins).size).toBe(5);
  });

  it('receives the project root from a real Vite build in two checkouts', async () => {
    const { build } = await import('vite');
    const outputs: string[] = [];
    for (const root of [tempDir(), tempDir()]) {
      mkdirSync(join(root, 'src'), { recursive: true });
      writeFileSync(join(root, 'src/ops.shade.ts'), PORTABLE_KERNEL);
      writeFileSync(join(root, 'main.ts'), "export { scale } from './src/ops.shade.ts';\n");
      const origins: string[] = [];
      const out = await build({
        root,
        configFile: false,
        logLevel: 'silent',
        plugins: [
          typeshade({ originNamespace: '@acme/effects' }),
          {
            name: 'capture-generated-fusion-identity',
            enforce: 'pre',
            transform(code, id) {
              if (id.endsWith('/src/ops.shade.ts')) origins.push(...fusionOrigins(code));
              return null;
            },
          },
        ],
        resolve: {
          alias: { 'typeshade/runtime/internal': join(import.meta.dirname, 'runtime-internal.ts') },
        },
        build: {
          write: false,
          minify: false,
          lib: { entry: join(root, 'main.ts'), formats: ['es'], fileName: 'main' },
        },
      });
      expect(origins).toEqual(['["@acme/effects","src/ops.shade.ts"]']);
      const code = bundleCode(out);
      expect(code).toContain('@acme/effects');
      expect(code).not.toContain(root.replace(/\\/g, '/'));
      expect(existsSync(join(root, 'src/ops.shade.typeshade.ts'))).toBe(true);
      outputs.push(code);
    }
    expect(outputs[0]).toBe(outputs[1]);
  });
});

describe('a host file imports a .shade.ts through the plugin', () => {
  it('calls the export, which runs at f32 on the CPU tier, and the view is written beside it', async () => {
    const dir = tempDir();
    const file = join(dir, 'terrain.shade.ts');
    writeFileSync(file, TERRAIN);
    // A computed specifier, so `tsc -p tsconfig.tests.json` does not resolve it to the source.
    const m = (await import(/* @vite-ignore */ file)) as {
      height: (p: readonly number[], k: readonly number[]) => number;
      K: number;
      fs: (...a: unknown[]) => Promise<void>;
    };
    const args = [
      [0.5, 0.5],
      [1, 0.5, 2, 0.25],
    ] as const;
    const oracle = compileModule(compile(TERRAIN).module, { precision: 'f32' });
    expect<unknown>(m.height(...args)).toBe(oracle.fns.height!(...(args as unknown as never[])));
    expect(m.K).toBe(0.5);
    // A draw needs a canvas: without one it is refused, as a rejected promise.
    await expect(m.fs()).rejects.toThrow(TypeError);
    expect<unknown>(readFileSync(join(dir, 'terrain.shade.typeshade.ts'), 'utf8')).toBe(
      hostFace(TERRAIN, { fileName: file }).view,
    );
    // The default export is the program's manifest (Rule 11.10).
    const program = (m as unknown as { default: { schema: number; entries: { name: string }[] } })
      .default;
    expect(program.schema).toBe(5);
    expect(program.entries.map((e) => e.name)).toEqual(['fs']);
  });

  it('a bundle that imports only the default export carries the manifest and no CPU tier', async () => {
    const { build } = await import('vite');
    const dir = tempDir();
    writeFileSync(join(dir, 'terrain.shade.ts'), TERRAIN);
    writeFileSync(
      join(dir, 'main.ts'),
      "import program from './terrain.shade.ts';\nexport const wgsl = program.wgsl;\n",
    );
    const out = await build({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [typeshade()],
      resolve: {
        alias: { 'typeshade/runtime/internal': join(import.meta.dirname, 'runtime-internal.ts') },
      },
      build: {
        write: false,
        minify: false,
        lib: { entry: join(dir, 'main.ts'), formats: ['es'], fileName: 'main' },
      },
    });
    const code = bundleCode(out);
    expect(code).toContain('@fragment');
    expect(code).not.toContain('createCodegenRuntime');
    expect(code).not.toContain('callDraw');
  });
});

/** A module that imports a helper and a struct from another shader file (Rule 3.9). */
const LIB = `"use typeshade";

export class Tint {
  gain: f32;
}

export function tinted(x: f32, t: Tint): f32 {
  return x * t.gain;
}
`;
const APP = `"use typeshade";
import { tinted, Tint } from "./lib.shade.ts";

export function brighten(x: f32): f32 {
  const t: Tint = { gain: 3. };
  return tinted(x, t) + 1.;
}
`;

describe('a .shade.ts that imports another, through the plugin (Rule 3.9)', () => {
  it('calls the export, which runs the imported function, and writes the view', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'lib.shade.ts'), LIB);
    const file = join(dir, 'app.shade.ts');
    writeFileSync(file, APP);
    const m = (await import(/* @vite-ignore */ file)) as { brighten: (x: number) => number };
    expect(m.brighten(2)).toBe(7);
    expect<unknown>(readFileSync(join(dir, 'app.shade.typeshade.ts'), 'utf8')).toBe(
      hostFace(APP, { fileName: file, readDocument: (f) => readFileSync(f, 'utf8') }).view,
    );
  });

  it.each([undefined, '@acme/effects'])(
    'keeps imported watch paths with namespace %s',
    async (originNamespace) => {
      const dir = tempDir();
      const lib = join(dir, 'lib.shade.ts');
      writeFileSync(lib, LIB);
      const watched: string[] = [];
      const plugin = typeshade(originNamespace === undefined ? {} : { originNamespace });
      plugin.configResolved({ command: 'build', root: dir });
      const out = await plugin.transform.call(
        { addWatchFile: (id: string) => void watched.push(id) } as never,
        APP,
        join(dir, 'app.shade.ts'),
      );
      expect(out?.code).toContain(' as brighten };');
      expect(watched).toEqual([lib.replace(/\\/g, '/')]);
      expect<unknown>(readFileSync(join(dir, 'app.shade.typeshade.ts'), 'utf8')).toBe(
        hostFace(APP, {
          fileName: join(dir, 'app.shade.ts'),
          readDocument: (f) => readFileSync(f, 'utf8'),
        }).view,
      );
    },
  );

  it.each([undefined, '@acme/effects'])(
    'keeps imported error paths with namespace %s',
    async (originNamespace) => {
      const dir = tempDir();
      const lib = join(dir, 'lib.shade.ts');
      const badLib = LIB.replace('x * t.gain', 'x * t.gian');
      bothRefuse(badLib, 'TS8022', 'Unknown field "gian" on Tint. Did you mean "gain"?');
      writeFileSync(lib, badLib);
      const plugin = typeshade(originNamespace === undefined ? {} : { originNamespace });
      plugin.configResolved({ command: 'build', root: dir });
      await expect(plugin.transform(APP, join(dir, 'app.shade.ts'))).rejects.toThrow(
        `${join(dir, 'app.shade.ts').replace(/\\/g, '/')} does not compile:\n${lib.replace(/\\/g, '/')}:8:16 TS8022 `,
      );
    },
  );
});

/** `shade-tint` installed in `dir`'s node_modules, publishing `LIB` under the `typeshade`
 *  condition beside the JavaScript it publishes for hosts (proposal 0024). */
const installTint = (dir: string): string => {
  const root = join(dir, 'node_modules', 'shade-tint');
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'shade-tint',
      version: '1.0.0',
      exports: { '.': { typeshade: './src/tint.shade.ts', default: './dist/index.js' } },
    }),
  );
  writeFileSync(join(root, 'src', 'tint.shade.ts'), LIB);
  return join(root, 'src', 'tint.shade.ts');
};
const APP_OF_PACKAGE = APP.replace('"./lib.shade.ts"', '"shade-tint"');

describe("a .shade.ts that imports a package's shader module, through the plugin (0024)", () => {
  it('calls the export, which runs the function the package publishes', async () => {
    const dir = tempDir();
    installTint(dir);
    const file = join(dir, 'app.shade.ts');
    writeFileSync(file, APP_OF_PACKAGE);
    const m = (await import(/* @vite-ignore */ file)) as { brighten: (x: number) => number };
    expect(m.brighten(2)).toBe(7);
  });

  it("hands the package's file the module read to the bundler to watch", async () => {
    const dir = tempDir();
    const tint = installTint(dir);
    const watched: string[] = [];
    await typeshade().transform.call(
      { addWatchFile: (id: string) => void watched.push(id) } as never,
      APP_OF_PACKAGE,
      join(dir, 'app.shade.ts'),
    );
    expect(watched).toEqual([tint.replace(/\\/g, '/')]);
  });
});

describe('the plugin hook', () => {
  it('keeps the TypeScript wasm package out of the dependency optimizer of vite dev', () => {
    expect(typeshade().config().optimizeDeps).toEqual({
      include: ['typeshade/runtime', 'typeshade/runtime/internal', 'typeshade/fuse'],
      exclude: ['@typescript/typescript-wasip1-wasm'],
    });
  });

  it('records console calls in vite dev, and none in a build', async () => {
    const src = `"use typeshade";
declare const ys: storage<array<f32>, "read_write">;
@compute([1]) export function note(gid: builtin<"global_invocation_id">) { console.log("n", gid.x); ys[0] = 1.; }
`;
    const dir = tempDir();
    const file = join(dir, 'note.shade.ts');
    const dev = typeshade();
    dev.configResolved({ command: 'serve' });
    const build = typeshade();
    build.configResolved({ command: 'build' });
    expect((await dev.transform(src, file))?.code).toContain('log: __ts_console');
    expect((await build.transform(src, file))?.code).not.toContain('__ts_console');
  });

  it('installs the fuse planner in the modules of vite dev and not in a build (0196)', async () => {
    const src = `"use typeshade";
export function id(out: array<f32>, x: array<f32>) { for (let i: u32 = 0; i < out.length; i++) { out[i] = x[i]; } }
`;
    const file = join(tempDir(), 'id.shade.ts');
    const dev = typeshade();
    dev.configResolved({ command: 'serve' });
    const build = typeshade();
    build.configResolved({ command: 'build' });
    expect((await dev.transform(src, file))?.code).toContain("import 'typeshade/fuse'");
    expect((await build.transform(src, file))?.code).not.toContain("import 'typeshade/fuse'");
  });

  it("records in a build with console: 'always', never with 'never', and says so once at the build's start", async () => {
    const src = `"use typeshade";
declare const ys: storage<array<f32>, "read_write">;
@compute([1]) export function note(gid: builtin<"global_invocation_id">) { console.log("n", gid.x); ys[0] = 1.; }
`;
    const file = join(tempDir(), 'note.shade.ts');
    const plugin = (console: 'dev' | 'always' | 'never', command: string) => {
      const p = typeshade({ console });
      p.configResolved({ command });
      return p;
    };
    const records = async (p: ReturnType<typeof typeshade>): Promise<boolean> =>
      ((await p.transform(src, file))?.code ?? '').includes('log: __ts_console');
    expect(await records(plugin('always', 'build'))).toBe(true);
    expect(await records(plugin('always', 'serve'))).toBe(true);
    expect(await records(plugin('never', 'serve'))).toBe(false);
    expect(await records(plugin('never', 'build'))).toBe(false);
    expect(await records(plugin('dev', 'serve'))).toBe(true);
    expect(await records(plugin('dev', 'build'))).toBe(false);
    // The one line: a build that records says so, and no other build or server does.
    const said: unknown[] = [];
    const info = console.info;
    console.info = (...a: unknown[]) => void said.push(a.join(' '));
    try {
      plugin('always', 'build').buildStart();
      plugin('always', 'serve').buildStart();
      plugin('dev', 'build').buildStart();
    } finally {
      console.info = info;
    }
    expect(said).toEqual([
      "typeshade: console: 'always' records each GPU entry's console.* calls in this build; a dispatch or draw of an entry that logs binds a console buffer and reads it back.",
    ]);
    expect(() => typeshade({ console: 'prod' as never })).toThrow(
      `typeshade(): console takes 'dev', 'always' or 'never', not "prod".`,
    );
  });

  it("puts the program's portable IR in the manifest with ir: true, and only then (change 0025)", async () => {
    const src = `"use typeshade";
declare const ys: storage<array<f32>, "read_write">;
@compute([1]) export function note(gid: builtin<"global_invocation_id">) { ys[gid.x] = 1.; }
`;
    const file = join(tempDir(), 'note.shade.ts');
    const code = async (options: Parameters<typeof typeshade>[0]): Promise<string> => {
      const p = typeshade(options);
      p.configResolved({ command: 'build' });
      return (await p.transform(src, file))?.code ?? '';
    };
    expect(await code({ ir: true })).toContain('"ir":{"version":');
    expect(await code({})).not.toContain('"ir":');
  });

  it('writes eligible facts by default and with fuse: true, and omits them with false, in dev and build (0085)', async () => {
    const src = `"use typeshade";
export function add(out: array<f32>, a: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + 1.;
  }
}
export function prefix(out: array<f32>) {
  for (let i: u32 = 1; i < out.length; i++) {
    out[i] = out[i] + out[i - 1];
  }
}
`;
    const file = join(tempDir(), 'ops.shade.ts').replace(/\\/g, '/');
    const code = async (
      options: Parameters<typeof typeshade>[0],
      command: string,
    ): Promise<string> => {
      const p = typeshade(options);
      p.configResolved({ command });
      return (await p.transform(src, file))?.code ?? '';
    };
    for (const command of ['serve', 'build']) {
      const on = await code({ fuse: true }, command);
      // One record, for the function that lowers; the one that runs on the CPU has none.
      expect(on.match(/"fuse":\{"origin":/g), command).toHaveLength(1);
      expect(on).toContain(
        `"fuse":{"origin":${JSON.stringify(file)},"facts":[{"entry":"add_loop0"`,
      );
      expect(await code({}, command), command).toBe(on);
      expect(await code({ fuse: false }, command), command).not.toContain('"fuse"');
      // The manifest's own `ir` is another option, and the two do not depend on each other.
      const manifestOf = (text: string): { ir?: unknown } =>
        JSON.parse(/^export default (\{.*\});$/m.exec(text)![1]!);
      expect(manifestOf(on).ir, command).toBeUndefined();
      const both = await code({ fuse: true, ir: true }, command);
      expect(manifestOf(both).ir, command).toBeDefined();
      expect(both, command).toContain('"fuse":{"origin":');
      expect(await code({ ir: true }, command), command).toBe(both);
      const irOnly = await code({ ir: true, fuse: false }, command);
      expect(manifestOf(irOnly).ir, command).toBeDefined();
      expect(irOnly, command).not.toContain('"fuse"');
    }
  });

  it("carries the module's rewritten sample, and no directive, in the manifest and in the recorded variant (§54)", async () => {
    // A sample under a non-uniform branch. The entry's directive allowed it until change 0132
    // removed the filter; the compiler now rewrites it to `textureSampleGrad`, with the
    // gradients before the branch. The manifest the program runtime creates the pipeline from,
    // and the WGSL a host call of the entry draws with, have to carry the rewritten module
    // compile()'s WGSL carries, or WebGPU refuses the module. The plugin's host face once dropped
    // the directive, which is why the three places are each read.
    const src = `"use typeshade";
declare const albedo: texture_2d<f32>;
declare const smp: sampler;
@fragment export function fs(p: builtin<"position">): vec4 {
  let c: vec4 = vec4(0., 0., 0., 1.);
  if (p.x > 8.) {
    c = textureSample(albedo, smp, p.xy / 16.);
  }
  console.log("x", p.x);
  return c;
}
`;
    const directive = 'diagnostic(';
    const rewritten = 'textureSampleGrad(albedo, smp,';
    const rewrittenBuilt = 'textureSampleGrad(albedo,smp,';
    expect(compile(src, { fileName: 'branch.shade.ts' }).wgsl).toContain(rewritten);
    expect(compile(src, { fileName: 'branch.shade.ts' }).wgsl).not.toContain(directive);
    const file = join(tempDir(), 'branch.shade.ts');
    const manifestOf = (code: string): { wgsl: string; console?: { wgsl: string } } =>
      JSON.parse(/^export default (\{.*\});$/m.exec(code)![1]!);
    const entryWgsl = (code: string): string =>
      JSON.parse(/^const __ts_wgsl = (".*");$/m.exec(code)![1]!) as string;
    const build = typeshade();
    build.configResolved({ command: 'build' });
    const built = (await build.transform(src, file))?.code ?? '';
    expect(manifestOf(built).wgsl).toContain(rewrittenBuilt);
    expect(manifestOf(built).wgsl).not.toContain(directive);
    expect(entryWgsl(built)).toContain(rewrittenBuilt);
    expect(entryWgsl(built)).not.toContain(directive);
    // `vite dev` records the console: the entry's WGSL and the manifest's variant are recorded.
    const dev = typeshade();
    dev.configResolved({ command: 'serve' });
    const served = (await dev.transform(src, file))?.code ?? '';
    expect(served).toContain('log: __ts_console');
    for (const wgsl of [
      manifestOf(served).wgsl,
      manifestOf(served).console?.wgsl,
      entryWgsl(served),
    ]) {
      expect(wgsl).toContain(rewritten);
      expect(wgsl).not.toContain(directive);
    }
  });

  it('passes a host file through untouched', async () => {
    expect(await typeshade().transform('export const x = 1;', '/app/main.ts')).toBeNull();
  });

  it('returns the generated module for a .shade.ts, importing the runtime subpath', async () => {
    const dir = tempDir();
    const out = await typeshade().transform(TERRAIN, join(dir, 'terrain.shade.ts'));
    expect(out?.code).toMatch(/^import \* as __ts_rt from "typeshade\/runtime\/internal";$/m);
    expect(out?.code).toMatch(/^export \{.* as height\b.*\};$/m);
  });

  it('refuses a shader module under another name, with the rename (Rule 3.8)', async () => {
    await expect(typeshade().transform(TERRAIN, '/app/src/terrain.ts')).rejects.toThrow(
      '/app/src/terrain.ts begins with "use typeshade", so it is a shader module, and a host ' +
        'imports a shader module by the name *.shade.ts (Rule 3.8). Rename it to ' +
        'terrain.shade.ts and import it by that name.',
    );
    // Its valid neighbours: a host file that only mentions the directive, and a package's file.
    expect(
      await typeshade().transform('export const s = "use typeshade";', '/app/src/a.ts'),
    ).toBeNull();
    expect(await typeshade().transform(TERRAIN, '/app/node_modules/x/terrain.ts')).toBeNull();
  });

  it('fails the build on a module with errors, each TS80xx diagnostic at its line and column', async () => {
    const dir = tempDir();
    const file = join(dir, 'bad.shade.ts');
    const bad = `"use typeshade";\nexport function f(x: f32): f32 {\n  return y;\n}\n`;
    const expected = bothRefuse(bad, 'TS8022', 'Unknown identifier "y".').result.diagnostics.find(
      (d) => d.category === 'error',
    )!;
    await expect(typeshade().transform(bad, file)).rejects.toThrow(
      `${file.replace(/\\/g, '/')} does not compile:\n${file.replace(/\\/g, '/')}:${expected.line}:${expected.character} ${expected.code} ${expected.message}`,
    );
    expect(existsSync(join(dir, 'bad.shade.typeshade.ts'))).toBe(false);
  });
});

describe('typeshade sync', () => {
  function memoryHost(files: Record<string, string>, cwd = '/p') {
    const out: string[] = [];
    const err: string[] = [];
    const host: CliHost = {
      cwd,
      readFile: (path) => files[path],
      writeFile: (path, text) => void (files[path] = text),
      isSymbolicLink: () => false,
      realPath: (path) => path,
      kind(path) {
        if (files[path] !== undefined) return 'file';
        return Object.keys(files).some((f) => f.startsWith(`${path}/`)) ? 'directory' : undefined;
      },
      list(path) {
        const names = new Set<string>();
        for (const f of Object.keys(files))
          if (f.startsWith(`${path}/`)) names.add(f.slice(path.length + 1).split('/')[0]!);
        return [...names];
      },
      stdout: (text) => void out.push(text),
      stderr: (text) => void err.push(text),
    };
    return { host, stdout: () => out.join(''), stderr: () => err.join('') };
  }
  const info = { version: 'test' };
  const VIEW = '/p/src/terrain.shade.typeshade.ts';

  it('writes every view, and --check then passes', () => {
    const files: Record<string, string> = { '/p/src/terrain.shade.ts': TERRAIN };
    const a = memoryHost(files);
    expect(runCli(['sync'], a.host, info)).toBe(0);
    expect(a.stdout()).toBe(
      'wrote src/terrain.shade.typeshade.ts\n1 host view written, 0 up to date.\n',
    );
    expect<unknown>(files[VIEW]).toBe(hostFace(TERRAIN, { fileName: 'src/terrain.shade.ts' }).view);
    const b = memoryHost(files);
    expect(runCli(['sync', '--check'], b.host, info)).toBe(0);
    expect(b.stdout()).toBe('1 host view up to date.\n');
  });

  it('--check fails on a missing or stale view, and writes nothing', () => {
    const files: Record<string, string> = { '/p/src/terrain.shade.ts': TERRAIN };
    const a = memoryHost(files);
    expect(runCli(['sync', '--check'], a.host, info)).toBe(1);
    expect(a.stderr()).toBe('src/terrain.shade.typeshade.ts is missing; run typeshade sync.\n');
    expect(files[VIEW]).toBeUndefined();
    files[VIEW] = '// old\n';
    const b = memoryHost(files);
    expect(runCli(['sync', '--check'], b.host, info)).toBe(1);
    expect(b.stderr()).toBe('src/terrain.shade.typeshade.ts is stale; run typeshade sync.\n');
    expect(files[VIEW]).toBe('// old\n');
  });

  it('prints the errors of a module that does not compile, and writes no view for it', () => {
    const files: Record<string, string> = {
      '/p/bad.shade.ts': `"use typeshade";\nexport function f(x: f32): f32 { return y; }\n`,
    };
    const a = memoryHost(files);
    expect(runCli(['sync'], a.host, info)).toBe(1);
    expect(a.stderr()).toMatch(/^bad\.shade\.ts:2:\d+ TS80\d\d /);
    expect(files['/p/bad.shade.typeshade.ts']).toBeUndefined();
  });

  it('writes the view of a module that imports another, reading it beside the module', () => {
    const files: Record<string, string> = {
      '/p/src/lib.shade.ts': LIB,
      '/p/src/app.shade.ts': APP,
    };
    const a = memoryHost(files);
    expect(runCli(['sync', 'src/app.shade.ts'], a.host, info)).toBe(0);
    expect(files['/p/src/app.shade.typeshade.ts']).toContain(
      'export declare function brighten(x: f32): f32;',
    );
  });

  it('writes the view of a module that imports a package installed above the working directory', () => {
    const files: Record<string, string> = {
      '/p/node_modules/shade-tint/package.json': JSON.stringify({
        name: 'shade-tint',
        version: '1.0.0',
        exports: { typeshade: './src/tint.shade.ts' },
      }),
      '/p/node_modules/shade-tint/src/tint.shade.ts': LIB,
      '/p/app/src/app.shade.ts': APP_OF_PACKAGE,
    };
    const a = memoryHost(files, '/p/app');
    expect(runCli(['sync', 'src/app.shade.ts'], a.host, info)).toBe(0);
    expect(files['/p/app/src/app.shade.typeshade.ts']).toContain(
      'export declare function brighten(x: f32): f32;',
    );
    // An error is printed at its file: relative to the working directory, or in full above it.
    files['/p/node_modules/shade-tint/src/tint.shade.ts'] = LIB.replace('x * t.gain', 'x * t.gian');
    files['/p/app/src/other.shade.ts'] =
      `"use typeshade";\nexport function f(x: f32): f32 { return y; }\n`;
    const b = memoryHost(files, '/p/app');
    expect(runCli(['sync', 'src/app.shade.ts', 'src/other.shade.ts'], b.host, info)).toBe(1);
    expect(b.stderr()).toMatch(
      /^\/p\/node_modules\/shade-tint\/src\/tint\.shade\.ts:8:16 TS8022 /m,
    );
    expect(b.stderr()).toMatch(/^src\/other\.shade\.ts:2:\d+ TS80\d\d /m);
  });

  it('refuses a file not named *.shade.ts (Rule 3.8)', () => {
    const a = memoryHost({ '/p/a.ts': TERRAIN });
    expect(runCli(['sync', 'a.ts'], a.host, info)).toBe(2);
    expect(a.stderr()).toContain('is not named *.shade.ts');
  });
});
