// The test files that a change can reach through the static import graph of src/, scripts/ and examples/.
// The graph counts `import type` and literal `import()` and `require()` too, so it errs toward
// keeping a test. A setup file runs before every test file: a change to a setup file, or to a
// module it imports, reaches every test. A setup file whose own source reads files, loads modules
// by a name that is no string literal, or imports a package also reaches every test: its inputs
// are unknown (the conservative reader of `scripts/doc-tests.ts`). The modules that a setup file
// imports are tracked by the import graph, so the first rule covers them.
// The shader plugin is no setup file for this rule: it imports the whole compiler, and it changes
// only the modules that it compiles. A `*.shade.ts` file, and a module that imports a specifier
// with `?typeshade-`, reach the plugin and `src/vite.ts` through the graph, so a change to the
// plugin's closure selects the tests that reach a shader module.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Reader } from './doc-tests.js';
import { testGroups } from './test-groups.js';
import { testFiles } from './test-inventory.js';
import { bun } from '../src/testing/bun-runtime.js';

const slash = (path: string): string => path.replaceAll('\\', '/');

/** The plugin that compiles a shader module for `bun test` (bunfig.toml [test] preload). */
export const SHADER_PLUGIN = 'src/testing/bun-typeshade-plugin.ts';
const SHADER_COMPILER = 'src/vite.ts';
const SHADE_FILE = /\.shade\.ts$/;
const TYPESHADE_QUERY = '?typeshade-';

/** The setup files of bunfig.toml [test] and of each group of scripts/test-groups.ts, as absolute paths. */
export function preloadFiles(root: string): string[] {
  const listed: string[] = [];
  const bunfig = join(root, 'bunfig.toml');
  if (existsSync(bunfig)) {
    const preload = (
      bun.TOML.parse(readFileSync(bunfig, 'utf8')) as { test?: { preload?: unknown } }
    ).test?.preload;
    if (preload !== undefined) {
      if (!Array.isArray(preload) || !preload.every((file) => typeof file === 'string'))
        throw new Error('bunfig.toml [test] preload is not a list of paths.');
      listed.push(...preload);
    }
  }
  for (const group of testGroups([])) listed.push(...group.preload);
  return [...new Set(listed.map((file) => resolve(root, file)))].filter((file) => existsSync(file));
}

/** The test files whose static imports reach a changed file, or every test file for a setup change. */
export function staticRelated(root: string, changed: string[]): string[] {
  root = resolve(root);
  const tests = testFiles(root);
  const plugin = resolve(root, SHADER_PLUGIN);
  const compiler = resolve(root, SHADER_COMPILER);
  const shaderEdges = [plugin, compiler].filter((file) => existsSync(file));
  const reader = new Reader({
    conservative: true,
    implicit: (file, specifiers) =>
      SHADE_FILE.test(file) || specifiers.some((specifier) => specifier.includes(TYPESHADE_QUERY))
        ? shaderEdges
        : [],
  });
  const setup = preloadFiles(root).filter((file) => file !== plugin);
  const setupReach = new Set(setup.flatMap((file) => [...reader.reach(file)]));
  for (const test of tests) reader.own(join(root, test));
  const changedPaths = changed.map((file) => resolve(root, file));
  if (
    setup.some((file) => reader.own(file) !== undefined) ||
    changedPaths.some((file) => setupReach.has(file))
  )
    return tests;
  const affected = reader.reverse(changedPaths);
  return tests.filter((test) => affected.has(join(root, test))).map((test) => slash(test));
}
