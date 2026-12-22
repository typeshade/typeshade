// ═══ The published entry points are DERIVED from `exports`, and the build really makes them ═══
//
// Four failures, one arm each: a derived map that drifts from `exports` (D1), a `sideEffects`
// list quietly dropped or falsified on the way out (D2), an entry point the build never emits
// (D3), and an emitted examples set that is no longer the published entry's closure (D4).
//
// D1/D2 are about the DERIVATION and read nothing from disk: every subpath in `exports` must
// come out of `scripts/publish-manifest.ts` with a dist target, `types` must come first in the
// condition order (TypeScript takes the FIRST matching condition, so a `types` written after
// `import` is never read and the consumer silently falls back to `any`), and a target shape the
// one rewrite rule does not cover must throw rather than be guessed at. This is what keeps the
// published map from becoming the second authority `self-contained.test.ts` S5 rejected: there
// is no list of entry points here or in the script, only `exports` and one transform.
//
// D3 is about the BUILD, and is the arm that would have caught the layout bug this work
// started from: `tsc` copies import specifiers verbatim, so emitting src/ to dist/ root left
// every `from '../src/index.js'` in dist/examples/*.js pointing at a dist/src/ that did not
// exist. A file named in the published exports map that the emit does not produce is a package
// whose entry point 404s on first import, and npm cannot un-publish a version.
//
// D3 needs `bun run build` to have run. `bun run test` is documented and wired to follow it
// (ci-unit.yml runs the two in that order in each worker), but a developer running `bun test` alone on a
// fresh clone has no dist/, and failing there would be a gate reporting on something the run
// never claimed to do — so it skips, visibly, rather than reddening.

import { afterEach, describe, it, expect } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import {
  derivePublishManifest,
  distStem,
  isTypesOnly,
  verifyTargets,
  type Manifest,
} from './publish-manifest.js';
import { withOpenProject } from '../src/compiler/ts/program/open-project.js';
import { SHADE_DTS_PATH } from './emit-shade-dts.js';
import { SHADE_DTS } from '../src/language-service/ambient.js';

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(readFileSync(join(PKG_DIR, 'package.json'), 'utf8')) as Manifest;
const DIST = join(PKG_DIR, 'dist');
const BUILT = existsSync(DIST);

describe('packaging scripts as commands and imports', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function fixture(): string {
    // Encoded file URLs differ from native paths on every OS. All outputs remain outside
    // the checkout's dist/, including the current manifest's build provenance stamping.
    const dir = mkdtempSync(join(tmpdir(), 'typeshade scripts #한글 '));
    dirs.push(dir);
    mkdirSync(join(dir, 'scripts'));
    mkdirSync(join(dir, 'src', 'language-service'), { recursive: true });
    for (const script of ['emit-shade-dts.ts', 'publish-manifest.ts', 'build-info.ts'])
      writeFileSync(join(dir, 'scripts', script), readFileSync(join(PKG_DIR, 'scripts', script)));
    writeFileSync(
      join(dir, 'src', 'language-service', 'ambient.ts'),
      `export const SHADE_DTS = ${JSON.stringify(SHADE_DTS)};\n`,
    );
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'script-cli-fixture',
        version: '0.0.0',
        type: 'module',
        exports: { '.': './src/index.ts', './shade': './dist/shade.d.ts' },
      }),
    );
    return dir;
  }

  it.each(['absolute', 'relative'] as const)(
    'the %s generator command writes the canonical ambient library',
    (kind) => {
      const dir = fixture();
      const entry =
        kind === 'absolute'
          ? join(dir, 'scripts', 'emit-shade-dts.ts')
          : './scripts/emit-shade-dts.ts';
      const result = spawnSync('bun', [entry], { cwd: dir, encoding: 'utf8' });
      expect(result.error).toBeUndefined();
      expect(result.status, result.stderr).toBe(0);
      const out = join(dir, SHADE_DTS_PATH);
      expect(existsSync(out), 'a successful exit must actually generate dist/shade.d.ts').toBe(
        true,
      );
      expect(readFileSync(out, 'utf8')).toBe(SHADE_DTS);
      expect(result.stderr).toContain(`wrote ${SHADE_DTS_PATH}`);
    },
  );

  it('the manifest command writes the derived map in its fixture package', () => {
    const dir = fixture();
    mkdirSync(join(dir, 'dist', 'src', 'core'), { recursive: true });
    writeFileSync(join(dir, 'dist', 'src', 'index.js'), 'export {};\n');
    writeFileSync(join(dir, 'dist', 'src', 'index.d.ts'), 'export {};\n');
    writeFileSync(
      join(dir, 'dist', 'src', 'core', 'build-info.js'),
      'export const buildInfo = { revision: null };\n',
    );
    writeFileSync(join(dir, SHADE_DTS_PATH), SHADE_DTS);
    const manifest = join(dir, 'package.json');
    const source = JSON.parse(readFileSync(manifest, 'utf8')) as Manifest;
    const result = spawnSync('bun', ['./scripts/publish-manifest.ts', '--write'], {
      cwd: dir,
      encoding: 'utf8',
    });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(readFileSync(manifest, 'utf8'))).toEqual(derivePublishManifest(source));
    expect(result.stderr).toContain('package.json is now PUBLISH-SHAPED');
  });

  it.each(['emit-shade-dts.ts', 'publish-manifest.ts'])(
    'importing %s without an entry argument does not run its command',
    (script) => {
      const dir = fixture();
      const manifest = join(dir, 'package.json');
      const before = readFileSync(manifest, 'utf8');
      const url = pathToFileURL(join(dir, 'scripts', script)).href;
      const result = spawnSync(
        'bun',
        [
          '--eval',
          `process.argv = [process.execPath]; await import(${JSON.stringify(url)}); console.log('imported');`,
        ],
        { cwd: dir, encoding: 'utf8' },
      );
      expect(result.error).toBeUndefined();
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout.trim()).toBe('imported');
      expect(result.stderr).toBe('');
      expect(existsSync(join(dir, 'dist'))).toBe(false);
      expect(readFileSync(manifest, 'utf8')).toBe(before);
    },
  );
});

describe('the manifest npm publishes', () => {
  it('D1 — every `exports` subpath is derived, with `types` first', () => {
    const derived = derivePublishManifest(PKG);
    const exports = derived['exports'] as Record<string, Record<string, string>>;
    const subpaths = Object.keys(PKG.exports);

    expect(
      subpaths.length,
      'read no `exports` subpaths — the manifest reader is broken and D1/D2 are vacuous',
    ).toBeGreaterThanOrEqual(5);
    expect(
      Object.keys(exports).sort(),
      'the derived map and `exports` describe different subpaths. They cannot: the derivation ' +
        'iterates `exports` itself. If this fails the script grew a list of its own.',
    ).toEqual(subpaths.sort());

    for (const [subpath, conditions] of Object.entries(exports)) {
      // A types-only subpath (`./shade`) carries `types` alone. Handing it an `import` would
      // advertise `import 'typeshade/shade'` as writable, and there is no runtime half to
      // import — the consumer names it in `types`, never in a specifier.
      const source = PKG.exports[subpath]!;
      const typesOnly = typeof source === 'string' && isTypesOnly(source);
      // A shader package subpath (change 0072) carries the shader module under `typeshade`
      // FIRST: a shader project with `customConditions: ["typeshade"]` must read the shader
      // module and not the host face's `.d.ts`, which `types` would give it before `typeshade`
      // in any later position; a host project has no such condition and reads `types` next. Node
      // never matches `typeshade` or `types`.
      const shaderPackage = typeof source !== 'string';
      expect(
        Object.keys(conditions),
        `${subpath}: condition ORDER is load-bearing — TypeScript and Node both take the first ` +
          'match, so `types` after `import` is never read and the consumer silently gets `any`',
      ).toEqual(
        typesOnly
          ? ['types']
          : shaderPackage
            ? ['typeshade', 'types', 'import', 'default']
            : ['types', 'import', 'default'],
      );
      if (shaderPackage) expect(conditions['typeshade']).toBe(source.typeshade);
      expect(conditions['types']).toMatch(/^\.\/dist\/.*\.d\.ts$/);
      if (typesOnly) continue;
      expect(conditions['import']).toMatch(/^\.\/dist\/.*\.js$/);
      expect(conditions['default']).toBe(conditions['import']);
    }

    expect(derived['main']).toBe(`${distStem(PKG.exports['.'] as string)}.js`);
    expect(derived['types']).toBe(`${distStem(PKG.exports['.'] as string)}.d.ts`);
  });

  it('D2 — `sideEffects` is carried over, never dropped or falsified', () => {
    const derived = derivePublishManifest(PKG);
    const sideEffects = derived['sideEffects'] as readonly string[];
    expect(
      sideEffects.length,
      'the published manifest lost `sideEffects`. src/core/ir/builder.ts calls ' +
        'installStmtSink() at module scope; a bundler told the package is side-effect-free ' +
        'tree-shakes that module away and every builder call throws SD0012 at run time.',
    ).toBeGreaterThanOrEqual(2);
    expect(
      sideEffects,
      'the dist spelling of each source entry must be present — a consumer resolving through ' +
        'the published `exports` map only ever sees dist paths',
    ).toContain('./dist/src/core/ir/builder.js');
    expect(sideEffects).toContain('./src/core/ir/builder.ts');
    // `src/fuse.ts` fills the planner's slot at module scope (change 0071, Amendment 1): a bundler
    // told it is side-effect-free drops a bare `import 'typeshade/fuse'`, and `device.fuse()`
    // then rejects as unplanned. TypeNN's Vite build did, at 6f28913.
    expect(sideEffects).toContain('./src/fuse.ts');
    expect(sideEffects).toContain('./dist/src/fuse.js');
  });

  it('D2 — a target the one rewrite rule does not cover throws instead of being guessed', () => {
    expect(() => distStem('./dist/src/index.js')).toThrow(/not a "\.\/<path>\.ts" source path/);
    expect(() => distStem('src/index.ts')).toThrow(/not a "\.\/<path>\.ts" source path/);
    // A generated .d.ts is a shape of its own, not a source path the stem rule may chew on:
    // `./dist/shade.d.ts` would otherwise come out as `./dist/dist/shade.d.js`.
    expect(() => distStem('./dist/shade.d.ts')).toThrow(/not a "\.\/<path>\.ts" source path/);
    expect(isTypesOnly('./dist/shade.d.ts')).toBe(true);
    expect(isTypesOnly('./src/index.ts')).toBe(false);
  });

  it.runIf(BUILT)('D3 — the build produces every file the published map promises', () => {
    const checked = verifyTargets(derivePublishManifest(PKG), PKG_DIR);
    // Exact, not a floor: two files per ordinary subpath (.js and .d.ts) and one per
    // types-only subpath, with `main`/`types` deduplicating against "."'s pair. A count that
    // does not add up means the reader dropped a subpath, and an arm reporting on a set it
    // silently shrank is the vacuous-pass failure this repository keeps writing arms against.
    const expected =
      // A shader package subpath (change 0072) names three: the host face's .js and .d.ts and
      // the shader module, shipped as source under `typeshade`.
      Object.values(PKG.exports).reduce(
        (n, t) => n + (typeof t !== 'string' ? 3 : isTypesOnly(t) ? 1 : 2),
        0,
      ) + Object.keys(PKG.bin ?? {}).length;
    expect(checked.length, 'verified the wrong number of paths — the check is not complete').toBe(
      expected,
    );
    expect(
      checked.filter((c) => !c.ok).map((c) => c.path),
      'file(s) the published `exports` map names that `tsc --build` did not emit. A consumer ' +
        'importing that subpath gets a resolution failure on the first hop, and npm forbids ' +
        'republishing a version, so the bad tarball is permanent. Either the emit layout ' +
        '(tsconfig.json `rootDir`/`outDir`) or the derivation rule is wrong — they are the ' +
        'only two inputs.',
    ).toEqual([]);
  });

  it.skipIf(BUILT)('D3 — SKIPPED: no dist/ in this tree; run `bun run build` first', () => {});

  // D6 — the `tshc` command is published as the emitted JavaScript, by the same one rule
  // as `exports`. In this tree the `bin` names the TypeScript source (`bun src/cli/bin.ts`
  // runs it); a tarball whose `bin` still named a `.ts` file would hand `npx tshc` to Node,
  // which cannot load it. The shebang is checked on the SOURCE because `tsc` copies a
  // first-line `#!` into the emit verbatim, and on the emit when there is one. The command is
  // `tshc`, and the package that installs it stays `typeshade` (change 0023).
  it('D6 — `bin` is derived to dist/ and the entry carries a Node shebang', () => {
    const bin = PKG.bin ?? {};
    expect(Object.keys(bin), 'package.json declares one command, `tshc`, and no other').toEqual([
      'tshc',
    ]);
    const derived = derivePublishManifest(PKG)['bin'] as Record<string, string>;
    expect(derived).toEqual({ tshc: `${distStem(bin['tshc']!)}.js` });
    const source = readFileSync(join(PKG_DIR, bin['tshc']!.slice(2)), 'utf8');
    expect(source.split('\n')[0]).toBe('#!/usr/bin/env node');
    const emitted = join(PKG_DIR, derived['tshc']!.slice(2));
    if (existsSync(emitted))
      expect(readFileSync(emitted, 'utf8').split('\n')[0]).toBe('#!/usr/bin/env node');
  });

  // D5 — the ambient lib on disk is what `SHADE_DTS` says, byte for byte. `ambient.ts` derives
  // its vocabulary from the compiler's own tables so the editor's view and the compiler's
  // cannot drift; a dist/shade.d.ts that has fallen behind that string — hand-edited, or left
  // over from an older build — reintroduces the same drift one level further out, and does it
  // silently, because nothing a consumer runs compares the two.
  it.runIf(BUILT)('D5 — dist/shade.d.ts is exactly SHADE_DTS', () => {
    const onDisk = join(PKG_DIR, SHADE_DTS_PATH);
    expect(
      existsSync(onDisk),
      `${SHADE_DTS_PATH} is missing after a build. \`bun run build\` chains ` +
        '`bun scripts/emit-shade-dts.ts`; if that step was dropped, the `./shade` subpath ' +
        "resolves to nothing and a consumer's `types` array silently contributes no " +
        'declarations at all — every TypeShade name becomes an unresolved identifier.',
    ).toBe(true);
    expect(
      readFileSync(onDisk, 'utf8'),
      `${SHADE_DTS_PATH} and SHADE_DTS disagree. The string in ` +
        'src/language-service/ambient.ts is the only authority — re-run `bun run build` ' +
        'rather than editing the generated file.',
    ).toBe(SHADE_DTS);
    expect(SHADE_DTS.length, 'SHADE_DTS is empty — the import is broken').toBeGreaterThan(1000);
  });

  // D4 — tsconfig.json's examples exclusions are "everything unreachable from the entry",
  // recomputed rather than trusted. Without this the list is a hand-curated allowlist: adding
  // an example to the registry would silently not be emitted (its dist path 404s for anyone
  // importing `typeshade/examples` and reading `.module` off that entry), and deleting a
  // helper would leave a stale name behind that nothing notices. Composite projects cannot
  // express "this entry and its closure" — `files` on its own raises TS6307 — so the pattern
  // has to be stated as an exclusion list and then CHECKED against the closure.
  it('D4 — the emitted examples are exactly `examples/index.ts` and its closure', () => {
    const ENTRY = 'examples/index.ts';
    const fileNames = withOpenProject(
      {
        files: [],
        rootFiles: [join(PKG_DIR, ENTRY)],
        compilerOptions: {
          target: ScriptTarget.ES2022,
          module: ModuleKind.ESNext,
          moduleResolution: ModuleResolutionKind.Bundler,
          noEmit: true,
          skipLibCheck: true,
          types: [],
        },
        disk: 'read',
      },
      ({ program }) => program.getSourceFileNames(),
    );
    const examplesDir = join(PKG_DIR, 'examples').replace(/\\/g, '/');
    const reachable = new Set(
      fileNames
        .map((f) => f.replace(/\\/g, '/'))
        .filter((f) => f.startsWith(`${examplesDir}/`))
        .map((f) => `examples/${f.slice(examplesDir.length + 1)}`),
    );
    expect(
      reachable.size,
      `resolved nothing from ${ENTRY} — the reader is broken, not the tsconfig`,
    ).toBeGreaterThanOrEqual(20);
    expect(reachable, 'the entry itself must be in its own closure').toContain(ENTRY);

    const candidates = readdirSync(join(PKG_DIR, 'examples'))
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('.shade.ts'))
      .map((f) => `examples/${f}`);
    const shouldExclude = candidates.filter((f) => !reachable.has(f)).sort();

    const tsconfig = JSON.parse(
      // tsconfig.json carries `//` line comments only; a block comment added to it makes this
      // parse THROW, which is the right failure — it is not a silent empty read.
      readFileSync(join(PKG_DIR, 'tsconfig.json'), 'utf8').replace(/^\s*\/\/.*$/gm, ''),
    ) as { exclude: string[] };
    const excluded = tsconfig.exclude
      .filter((e) => e.startsWith('examples/') && !e.includes('*'))
      .sort();

    expect(
      excluded,
      'tsconfig.json\'s per-file examples exclusions and "unreachable from ' +
        `${ENTRY}\" disagree. Left is what the config excludes, right is what it should: an ` +
        'example ADDED to the registry must be emitted (delete its line), and a helper added ' +
        'beside it must not (add its line). Nothing here is a matter of taste — the ' +
        '`./examples` subpath resolves to the entry, so its closure is exactly the published ' +
        'graph.',
    ).toEqual(shouldExclude);
  });
});
