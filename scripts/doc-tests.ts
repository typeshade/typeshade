// ═══ The unit tests a documents-only pull request runs: the ones that can read a document ═══
//
// A documents-only pull request (`change scope` in ci.yml) keeps the `unit-pinned` workers.
// They run the tests that read the rules, surface sections, proposals, changelog and
// documentation snippets. A test that cannot touch the file system or another process reads no
// document, so a document change cannot change its result and a documents-only run skips it.
//
// A file is listed when it, or a module it imports, transitively:
//
//   - imports `node:fs`, `fs`, `node:fs/promises` or `node:child_process` (or their bare names);
//   - imports a module by a `?raw` or `?url` query, or a `.md`, `.json` or `.txt` file;
//   - imports a module whose name is not a string literal, which this reader cannot follow.
//
// The reader errs toward listing a file: a file listed that did not need it costs time, and a file
// left out that read a document would pass a documents-only change it should have failed.
// `scripts/doc-tests.test.ts` holds the known members on each side.
//
// Code-change selection can opt into `conservative`: package internals, indirect module
// loaders and evaluated code may read files outside the static import graph. Keep their callers too.
// The documents-only command retains the original classification.
//
// Usage: `bun scripts/doc-tests.ts` prints one path per line, relative to the root; `--summary`
// prints the count of each side to stderr as well.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isCallExpression,
  isElementAccessExpression,
  isExportDeclaration,
  isExternalModuleReference,
  isIdentifier,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isStringLiteral,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import { parseSourceFile } from '../src/compiler/ts/program/source-file.js';
import { testFiles } from './test-inventory.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// The test API module that Bun's runtime provides to `bun test`; it is no package on disk.
const BUN_PROVIDED_TEST_MODULE = 'bun:test';
const IO = /^(?:node:)?(?:fs(?:\/promises)?|child_process)$/;
const DOCUMENT_IMPORT = /(?:\?(?:raw|url)$|\.(?:md|json|txt)$)/;
const LOADERS = new Set(['require', 'createRequire', 'getBuiltinModule', 'Function', 'eval']);
const INDIRECT_RUNTIME = /^(?:node:)?(?:module|worker_threads|cluster|vm)$/;

export type Reason =
  | { kind: 'io'; name: string }
  | { kind: 'document'; specifier: string }
  | { kind: 'dynamic' }
  | { kind: 'package'; specifier: string }
  | { kind: 'unresolved'; specifier: string };

export interface ReaderOptions {
  /** Keep inputs whose reads the static import graph cannot inspect. */
  conservative?: boolean;
  /** Modules a file reaches with no import of them: the files its own imports cannot name. */
  implicit?: (file: string, specifiers: readonly string[]) => readonly string[];
}

export function resolveRelative(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  for (const candidate of [
    base.replace(/\.js$/, '.ts'),
    base.replace(/\.mjs$/, '.mts'),
    base,
    `${base}.ts`,
    join(base, 'index.ts'),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

export function importsOf(
  file: string,
  conservative: boolean,
): { specifiers: string[]; opaque: boolean } {
  const sf = parseSourceFile(file, readFileSync(file, 'utf8'));
  const specifiers: string[] = [];
  let opaque = false;
  const visit = (node: Node): void => {
    // References also catch aliases such as `const load = require` or `const run = eval`. The node:module
    // entry catches renamed createRequire imports; property names catch module.require.
    if (
      conservative &&
      ((isIdentifier(node) && LOADERS.has(node.text)) ||
        (isElementAccessExpression(node) &&
          isStringLiteralLikeNode(node.argumentExpression) &&
          LOADERS.has(node.argumentExpression.text)))
    )
      opaque = true;
    if (
      (isImportDeclaration(node) || isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      isStringLiteral(node.moduleSpecifier)
    )
      specifiers.push(node.moduleSpecifier.text);
    else if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword) {
      const arg = node.arguments[0];
      if (arg !== undefined && isStringLiteralLikeNode(arg)) specifiers.push(arg.text);
      else opaque = true;
    } else if (
      isCallExpression(node) &&
      isIdentifier(node.expression) &&
      node.expression.text === 'require'
    ) {
      const arg = node.arguments[0];
      if (arg !== undefined && isStringLiteralLikeNode(arg)) specifiers.push(arg.text);
      else opaque = true;
    } else if (
      conservative &&
      isImportEqualsDeclaration(node) &&
      isExternalModuleReference(node.moduleReference)
    ) {
      opaque = true;
    }
    node.forEachChild(visit);
  };
  visit(sf);
  return { specifiers, opaque };
}

/** The import graph of the test files, each module read once. */
export class Reader {
  private readonly direct = new Map<string, Reason | undefined>();
  private readonly edges = new Map<string, string[]>();

  constructor(private readonly options: ReaderOptions = {}) {}

  private read(file: string): void {
    if (this.edges.has(file)) return;
    const conservative = this.options.conservative === true;
    const { specifiers, opaque } = importsOf(file, conservative);
    let reason: Reason | undefined = opaque ? { kind: 'dynamic' } : undefined;
    const next: string[] = [];
    for (const s of specifiers) {
      if (IO.test(s)) reason ??= { kind: 'io', name: s };
      else if (DOCUMENT_IMPORT.test(s)) reason ??= { kind: 'document', specifier: s };
      else if (conservative && INDIRECT_RUNTIME.test(s)) reason ??= { kind: 'dynamic' };
      else if (s.startsWith('.')) {
        const to = resolveRelative(file, s.split('?')[0]!);
        if (to !== undefined) next.push(to);
        else if (conservative) reason ??= { kind: 'unresolved', specifier: s };
      } else if (conservative && !isBuiltin(s) && s !== BUN_PROVIDED_TEST_MODULE)
        reason ??= { kind: 'package', specifier: s };
    }
    for (const to of this.options.implicit?.(file, specifiers) ?? []) next.push(to);
    this.direct.set(file, reason);
    this.edges.set(file, next);
    for (const to of next) this.read(to);
  }

  /** `file` and every module it reaches through imports. */
  reach(file: string): Set<string> {
    this.read(file);
    const found = new Set<string>();
    const queue = [file];
    while (queue.length > 0) {
      const at = queue.pop()!;
      if (found.has(at)) continue;
      found.add(at);
      queue.push(...(this.edges.get(at) ?? []));
    }
    return found;
  }

  /** The modules read so far that reach any of `targets` through imports, the targets included. */
  reverse(targets: Iterable<string>): Set<string> {
    const importers = new Map<string, string[]>();
    for (const [file, imports] of this.edges)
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

  /** Why `file` itself, not a module it imports, can read an untracked input. */
  own(file: string): Reason | undefined {
    this.read(file);
    return this.direct.get(file);
  }

  /** Why `file` can read a document or, in conservative mode, another untracked input. */
  reason(file: string): Reason | undefined {
    this.read(file);
    const seen = new Set<string>([file]);
    const queue = [file];
    while (queue.length > 0) {
      const at = queue.shift()!;
      const r = this.direct.get(at);
      if (r !== undefined) return r;
      for (const to of this.edges.get(at)!) {
        if (!seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      }
    }
    return undefined;
  }
}

/** Each test file, and whether the requested input policy keeps it. */
export function classify(
  root = ROOT,
  options: ReaderOptions = {},
): { file: string; reason: Reason | undefined }[] {
  const reader = new Reader(options);
  return testFiles(root).map((file) => ({ file, reason: reader.reason(join(root, file)) }));
}

if (import.meta.main) {
  const all = classify();
  const listed = all.filter((t) => t.reason !== undefined);
  if (listed.length === 0) {
    console.error('doc-tests: no test file reads a document; the reader is broken');
    process.exit(1);
  }
  for (const t of listed) console.log(relative(ROOT, join(ROOT, t.file)));
  if (process.argv.includes('--summary'))
    console.error(
      `doc-tests: ${listed.length} of ${all.length} test files can read a document; ` +
        `${all.length - listed.length} cannot`,
    );
}
