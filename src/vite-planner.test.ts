// Verifies: Rule 11.13 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { typeshade } from './vite.js';
import {
  dropFusePlanner,
  isOwnModule,
  mentionsFuse,
  packageDirectory,
  withPlannerExecutor,
  type BundleEntry,
} from './vite-planner.js';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const TEMP_ROOT = join(import.meta.dirname, '..', '.bun-test');
const tempDir = (): string => {
  mkdirSync(TEMP_ROOT, { recursive: true });
  const d = mkdtempSync(join(TEMP_ROOT, 'typeshade-vite-planner-'));
  dirs.push(d);
  return d;
};

interface Chunk extends BundleEntry {
  code: string;
  facadeModuleId: string | null;
  isEntry: boolean;
  imports: string[];
  dynamicImports: string[];
  moduleIds?: string[];
}

const chunk = (fileName: string, facade: string | null, more: Partial<Chunk> = {}): Chunk => ({
  type: 'chunk',
  fileName,
  code: '',
  facadeModuleId: facade,
  isEntry: false,
  imports: [],
  dynamicImports: [],
  ...more,
});

describe('a build in which no module outside the package mentions fuse', () => {
  it('reads a mention in the host and not in the package itself', () => {
    const own = packageDirectory(import.meta.url);
    expect(isOwnModule(own, `${own}core/fuse-plan.ts`)).toBe(true);
    expect(isOwnModule(own, '\0typeshade-part:1:w:fuse')).toBe(true);
    expect(isOwnModule(own, '/app/src/main.ts')).toBe(false);
    expect(mentionsFuse('await device.fuse((scope) => {})')).toBe(true);
    expect(mentionsFuse("import { fuse } from 'typeshade/fuse'")).toBe(true);
    expect(mentionsFuse('const fused = defuse(x)')).toBe(false);
  });

  it('gives the lazy executor module a second import, which only a build with a scope drops', () => {
    const source = readFileSync(join(import.meta.dirname, 'core/fuse-executors.ts'), 'utf8');
    const dual = withPlannerExecutor('/pkg/src/core/fuse-executors.ts', source)!;
    expect(dual).toContain("import('./fuse-inorder.js')");
    expect(dual).toContain("import('./fuse-plan.js')");
    expect(withPlannerExecutor('/pkg/src/core/fuse-record.ts', source)).toBeUndefined();
    expect(withPlannerExecutor('/pkg/src/core/fuse-executors.ts', 'export {}')).toBeUndefined();
  });

  it('points the import of the planner at the in-order executor and drops what only the planner reached', () => {
    const bundle: Record<string, BundleEntry> = {
      'main.js': chunk('main.js', '/app/main.ts', {
        isEntry: true,
        code: 'import("./fuse-plan-A.js"); import("./fuse-inorder-B.js"); import("./gl-C.js");',
        imports: ['shared-D.js'],
        dynamicImports: ['fuse-plan-A.js', 'fuse-inorder-B.js', 'gl-C.js'],
      }),
      'fuse-plan-A.js': chunk('fuse-plan-A.js', '/pkg/src/core/fuse-plan.ts', {
        imports: ['shared-D.js', 'emit-E.js'],
      }),
      'fuse-plan-A.js.map': { type: 'asset', fileName: 'fuse-plan-A.js.map' },
      'fuse-inorder-B.js': chunk('fuse-inorder-B.js', '/pkg/src/core/fuse-inorder.ts', {
        imports: ['shared-D.js'],
      }),
      'gl-C.js': chunk('gl-C.js', '/pkg/src/runtime/gl.ts'),
      'shared-D.js': chunk('shared-D.js', null),
      'emit-E.js': chunk('emit-E.js', null),
    };
    expect(dropFusePlanner(bundle)).toBe(true);
    expect(Object.keys(bundle).sort()).toEqual([
      'fuse-inorder-B.js',
      'gl-C.js',
      'main.js',
      'shared-D.js',
    ]);
    const main = bundle['main.js'] as Chunk;
    expect(main.code).not.toContain('fuse-plan');
    expect(main.dynamicImports).toEqual(['fuse-inorder-B.js', 'gl-C.js']);
  });

  it('finds a planner chunk that another chunk imports from, and keeps one the host also needs', () => {
    const shared = (mainImports: string[]): Record<string, Chunk> => ({
      'main.js': chunk('main.js', '/app/main.ts', {
        isEntry: true,
        code: 'import("./p-A.js"); import("./fuse-inorder-B.js");',
        imports: mainImports,
        dynamicImports: ['p-A.js', 'fuse-inorder-B.js'],
      }),
      'p-A.js': chunk('p-A.js', null, {
        moduleIds: ['/pkg/src/core/fuse-plan.ts'],
        dynamicImports: ['f64-C.js'],
      }),
      'f64-C.js': chunk('f64-C.js', null, { imports: ['p-A.js'] }),
      'fuse-inorder-B.js': chunk('fuse-inorder-B.js', '/pkg/src/core/fuse-inorder.ts'),
    });
    const alone = shared([]);
    expect(dropFusePlanner(alone)).toBe(true);
    expect(Object.keys(alone).sort()).toEqual(['fuse-inorder-B.js', 'main.js']);
    const needed = shared(['p-A.js']);
    expect(dropFusePlanner(needed)).toBe(false);
    expect(Object.keys(needed)).toContain('p-A.js');
  });

  it('keeps the bundle as it is when it holds no in-order executor or no planner', () => {
    const only: Record<string, Chunk> = {
      'main.js': chunk('main.js', '/app/main.ts', {
        isEntry: true,
        dynamicImports: ['fuse-plan-A.js'],
      }),
      'fuse-plan-A.js': chunk('fuse-plan-A.js', '/pkg/src/core/fuse-plan.ts'),
    };
    expect(dropFusePlanner(only)).toBe(false);
    expect(Object.keys(only)).toEqual(['main.js', 'fuse-plan-A.js']);
  });
});

interface Output {
  readonly output: readonly {
    readonly type: string;
    readonly fileName: string;
    readonly code?: string;
    readonly dynamicImports?: readonly string[];
  }[];
}

async function builtWith(
  source: string,
  options: {
    readonly preload?: boolean;
    readonly minify?: false | undefined;
    readonly ssr?: boolean;
  } = {},
): Promise<Output['output']> {
  const { build } = await import('vite');
  const dir = tempDir();
  writeFileSync(join(dir, 'main.ts'), source);
  const out = (await build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    plugins: [typeshade()],
    resolve: {
      alias: {
        'typeshade/runtime/internal': join(import.meta.dirname, 'runtime-internal.ts'),
        'typeshade/runtime': join(import.meta.dirname, 'runtime.ts'),
        'typeshade/fuse': join(import.meta.dirname, 'fuse.ts'),
      },
    },
    build: {
      write: false,
      ssr: options.ssr === true,
      modulePreload: options.preload === false ? false : undefined,
      minify: options.minify ?? 'esbuild',
      rollupOptions: { input: join(dir, 'main.ts') },
    },
  })) as unknown as Output | Output[];
  return (Array.isArray(out) ? out[0]! : out).output;
}

const HOST_WITHOUT_SCOPE = `import { createDevice } from 'typeshade/runtime';
console.log(createDevice());
`;

const HOST_WITH_SCOPE = `import { createDevice } from 'typeshade/runtime';
const device = createDevice();
console.log(await device.fuse(() => undefined));
`;

const HOST_IMPORTING_FUSE = `import { createDevice } from 'typeshade/runtime';
import { fuse } from 'typeshade/fuse';
const device = createDevice();
console.log(await fuse(() => undefined), device);
`;

const DEFERRED = /import\(["']\.\/([^"']+\.js)["']\)/g;

const HOST_RUNNING_AN_UNMENTIONED_SCOPE = `import { createDevice } from 'typeshade/runtime';
const device = await createDevice();
(globalThis as Record<string, unknown>).scopeReport = device['fu' + 'se'](() => undefined);
`;

describe('a Vite build of a host that imports the runtime', () => {
  for (const [name, minify] of [
    ['as it builds', undefined],
    ['unminified', false],
  ] as const)
    it(`runs a scope in order in a build that dropped the planner, ${name}`, async () => {
      const files = await builtWith(HOST_RUNNING_AN_UNMENTIONED_SCOPE, { preload: false, minify });
      const dir = tempDir();
      for (const f of files) {
        const file = join(dir, f.fileName);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(
          file.replace(/\.js$/, '.mjs'),
          (f.code ?? '').replace(/\.js(["'`])/g, '.mjs$1'),
        );
      }
      const main = files.find((f) => /main-/.test(f.fileName))!;
      await import(pathToFileURL(join(dir, main.fileName.replace(/\.js$/, '.mjs'))).href);
      const report = (globalThis as Record<string, unknown>).scopeReport;
      expect(await (report as Promise<unknown>)).toMatchObject({ inOrder: true });
    });

  it('ships no executor of a scope to a page that never mentions fuse (change 0220)', async () => {
    const files = await builtWith(HOST_WITHOUT_SCOPE);
    const code = files.map((f) => `${f.fileName}\n${f.code ?? ''}`).join('\n');
    expect(code).not.toMatch(/fuse-plan|fuse-inorder/);
  });

  it('ships no planner chunk to a server that never mentions fuse, and every deferred import resolves', async () => {
    const files = await builtWith(HOST_WITHOUT_SCOPE, { ssr: true });
    const names = files.map((f) => f.fileName.split('/').pop()!);
    expect(names.some((n) => n.startsWith('fuse-plan'))).toBe(false);
    expect(names.some((n) => n.startsWith('fuse-inorder'))).toBe(true);
    for (const f of files)
      for (const m of (f.code ?? '').matchAll(DEFERRED))
        expect(files.map((o) => o.fileName)).toContain(join(dirname(f.fileName), m[1]!));
  });

  it('keeps the planner chunk when the host calls fuse', async () => {
    const files = await builtWith(HOST_WITH_SCOPE);
    const names = files.map((f) => f.fileName.split('/').pop()!);
    expect(names.some((n) => n.startsWith('fuse-plan'))).toBe(true);
    for (const f of files)
      for (const m of (f.code ?? '').matchAll(DEFERRED))
        expect(names, `${f.fileName} imports ${m[1]}`).toContain(m[1]);
  });

  it('keeps the planner chunk, with every deferred import resolved, when the host imports typeshade/fuse (change 0196)', async () => {
    const files = await builtWith(HOST_IMPORTING_FUSE);
    const names = files.map((f) => f.fileName.split('/').pop()!);
    expect(names.some((n) => n.startsWith('fuse-plan'))).toBe(true);
    for (const f of files)
      for (const m of (f.code ?? '').matchAll(DEFERRED))
        expect(names, `${f.fileName} imports ${m[1]}`).toContain(m[1]);
  });

  it('points every load of a scope of a server with no mention of fuse at the in-order runner alone (change 0196)', async () => {
    const files = await builtWith(HOST_WITHOUT_SCOPE, { ssr: true });
    const code = files.map((f) => f.code ?? '').join('\n');
    expect(code).not.toMatch(/fuse-plan/);
    expect(code).toMatch(/fuse-inorder/);
  });
});
