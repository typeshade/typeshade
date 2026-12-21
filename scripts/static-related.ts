// The test files that a change can reach through the static import graph of src/, scripts/ and examples/.
// The graph counts `import type` and literal `import()` and `require()` too, so it errs toward
// keeping a test. A setup file runs before every test file: a change to a setup file, or to a
// module it imports, reaches every test. A setup file whose own source reads files, loads modules
// by a name that is no string literal, or imports a package also reaches every test: its inputs
// are unknown (the conservative reader of `scripts/doc-tests.ts`). The modules that a setup file
// imports are tracked by the import graph, so the first rule covers them.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { importsOf, Reader, resolveRelative } from './doc-tests.js';
import { testGroups } from './test-groups.js';
import { testFiles } from './typescript-tests.js';

const slash = (path: string): string => path.replaceAll('\\', '/');

interface Module {
  imports: string[];
}

/** The setup files of bunfig.toml [test] and of each group of scripts/test-groups.ts, as absolute paths. */
export function preloadFiles(root: string): string[] {
  const listed: string[] = [];
  const bunfig = join(root, 'bunfig.toml');
  if (existsSync(bunfig)) {
    const preload = (
      Bun.TOML.parse(readFileSync(bunfig, 'utf8')) as { test?: { preload?: unknown } }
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

/** The import graph reachable from a set of roots, each module read once. */
export class ImportGraph {
  private readonly modules = new Map<string, Module>();

  /** Read `file` and every module it reaches. */
  add(file: string): void {
    const pending = [file];
    while (pending.length > 0) {
      const at = pending.pop()!;
      if (this.modules.has(at)) continue;
      const { specifiers } = importsOf(at, false);
      const imports: string[] = [];
      for (const specifier of specifiers) {
        if (!specifier.startsWith('.')) continue;
        const to = resolveRelative(at, specifier.split('?')[0]!);
        if (to !== undefined) imports.push(to);
      }
      this.modules.set(at, { imports });
      pending.push(...imports);
    }
  }

  /** Every module that reaches `file`, or `file` itself, through imports. */
  closure(file: string): Set<string> {
    const found = new Set<string>();
    const queue = [file];
    while (queue.length > 0) {
      const at = queue.pop()!;
      if (found.has(at)) continue;
      found.add(at);
      for (const to of this.modules.get(at)?.imports ?? []) queue.push(to);
    }
    return found;
  }

  /** The modules that reach any of `targets`, the targets included. */
  reverse(targets: Iterable<string>): Set<string> {
    const importers = new Map<string, string[]>();
    for (const [file, { imports }] of this.modules)
      for (const to of imports) importers.set(to, [...(importers.get(to) ?? []), file]);
    const found = new Set<string>();
    const queue = [...targets];
    while (queue.length > 0) {
      const at = queue.pop()!;
      if (found.has(at)) continue;
      found.add(at);
      queue.push(...(importers.get(at) ?? []));
    }
    return found;
  }
}

/** The test files whose static imports reach a changed file, or every test file for a setup change. */
export function staticRelated(root: string, changed: string[]): string[] {
  root = resolve(root);
  const tests = testFiles(root);
  const graph = new ImportGraph();
  const setup = preloadFiles(root);
  for (const file of [...setup, ...tests.map((test) => join(root, test))]) graph.add(file);
  const changedPaths = changed.map((file) => resolve(root, file));
  const setupReach = new Set(setup.flatMap((file) => [...graph.closure(file)]));
  const reader = new Reader({ conservative: true });
  if (
    setup.some((file) => reader.own(file) !== undefined) ||
    changedPaths.some((file) => setupReach.has(file))
  )
    return tests;
  const affected = graph.reverse(changedPaths);
  return tests.filter((test) => affected.has(join(root, test))).map((test) => slash(test));
}
