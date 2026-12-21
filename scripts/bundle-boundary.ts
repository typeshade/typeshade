// The runtime and deferred executor carry no compiler and build no JavaScript from strings.
// Rule 11.11 and Rule 11.13; changes 0025 and 0085.
//
// Check each public subpath with every export retained:
// 1. Walk all source imports, including type-only and literal deferred imports. Refuse the
//    front end and external packages. A root-entry canary must find both.
// 2. Measure the single-file bundle and every split asset. Bound initial static downloads and
//    aggregate gzip bytes separately. CHANGELOG.md records each measured budget change.
// 3. Parse every asset. Refuse new Function, calls of Function or eval, and imports unless a
//    split import names an included local JavaScript asset literally. Remote, computed and
//    missing targets fail. Strings, comments and names such as lowerFunction are not calls.
//    The scan recognizes direct/property/comma-call spellings, not arbitrary aliases.
// 4. Build the runtime the way the website does, with the compiler behind dynamic imports, and
//    compare its eager chunk with the runtime alone (scripts/bundle-boundary/eager-runtime.ts).
//
// Planted faults prove the scanner reads every artifact to its end. Browser/worker journeys
// separately exercise strict CSP, missing chunks and complete offline artifact maps.
// The runtime can defer its fuse executor and WebGL2 tier, or inline them in a single file.
//
// bun run gate:boundary            check and print sizes
// bun run gate:boundary --update   write scripts/bundle-budget.json: for a single file,
//                                           bytes = measured gzip size plus 10 percent (up to 100),
//                                           floor = half of it; for a split, initial and total =
//                                           measured, floor = half of initial

import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { ScriptKind, SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isExportDeclaration,
  isIdentifier,
  isImportDeclaration,
  isNewExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import { EAGER_SLACK_BYTES, measureEagerRuntime } from './bundle-boundary/eager-runtime.js';
import { closeParser, parseText } from './bundle-boundary/parse.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** The package manifest: its name and its `exports`, for the subpaths the package names itself. */
const PKG = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
  readonly name: string;
  readonly exports: Readonly<Record<string, string | { readonly default: string }>>;
};
const BUDGET = join(ROOT, 'scripts', 'bundle-budget.json');

/** Each checked subpath: its entry, and the directories its closure may reach. */
const SUBPATHS: readonly {
  readonly name: string;
  readonly entry: string;
  readonly allowed: readonly string[];
  /** The fewest modules a real closure of the entry holds. */
  readonly minModules: number;
}[] = [
  {
    name: 'typeshade/runtime',
    entry: 'src/runtime.ts',
    allowed: ['src/runtime.ts', 'src/runtime/', 'src/rhi/', 'src/core/'],
    minModules: 15,
  },
  // The load-time emitter: the IR, the backends and the manifest builder, and no front end.
  {
    name: 'typeshade/emit',
    entry: 'src/emit.ts',
    allowed: ['src/emit.ts', 'src/core/'],
    minModules: 40,
  },
  // The fuse scope (change 0058): the recorder, the planner, the builder of the fused entry with
  // the WGSL writer it emits with, and the call layer they run through, and no front end.
  {
    name: 'typeshade/fuse',
    entry: 'src/fuse.ts',
    allowed: ['src/fuse.ts', 'src/core/'],
    minModules: 40,
  },
  // The common modules (change 0072, Rule 11.20): each host face is the baked module over the
  // runtime it imports as a consumer's generated module does, and nothing of the compiler.
  {
    name: 'typeshade/algorithms',
    entry: 'src/algorithms/index.ts',
    allowed: [
      'src/algorithms/',
      'src/runtime-internal.ts',
      'src/runtime/',
      'src/rhi/',
      'src/core/',
    ],
    minModules: 15,
  },
  {
    name: 'typeshade/random',
    entry: 'src/random/index.ts',
    allowed: ['src/random/', 'src/runtime-internal.ts', 'src/runtime/', 'src/rhi/', 'src/core/'],
    minModules: 15,
  },
];

/** A subpath's budget: the most it may weigh, and the least a real bundle of it weighs. */
interface Budget {
  readonly bytes: number;
  readonly floor: number;
  readonly split?: { readonly initial: number; readonly floor: number; readonly total: number };
}

/** The source file the package's own `exports` maps `spec` to (`typeshade/runtime/internal` to
 *  `src/runtime-internal.ts`), or undefined for a specifier that is not the package's own. A
 *  shader package subpath (change 0072) maps to its host face, the `default` condition. */
function ownSubpath(spec: string): string | undefined {
  if (spec !== PKG.name && !spec.startsWith(`${PKG.name}/`)) return undefined;
  const subpath = spec === PKG.name ? '.' : `.${spec.slice(PKG.name.length)}`;
  const target = PKG.exports[subpath];
  if (target === undefined) return undefined;
  const file = typeof target === 'string' ? target : target.default;
  return file.replace(/^\.\//, '');
}

/** The specifiers that the file's imports, re-exports and `import()` calls name, as the parser
 *  collects them: a specifier that a comment shows as an example is no import. */
export async function importSpecifiersOf(file: string): Promise<string[]> {
  return (await parseText(file, readFileSync(file, 'utf8'))).imports
    .filter(isStringLiteralLikeNode)
    .map((specifier) => specifier.text);
}

/** Directory-prefix checks use canonical source paths on every host. */
const sourcePath = (file: string): string => relative(ROOT, file).replace(/\\/g, '/');

/** Every module `entry` reaches, relative to the root with `/` separators, and every bare
 *  specifier it names. Keep native filesystem paths inside the walk. */
export async function closureOf(entry: string): Promise<{
  files: string[];
  bare: { from: string; spec: string }[];
}> {
  const seen = new Set<string>();
  const bare: { from: string; spec: string }[] = [];
  const todo = [resolve(ROOT, entry)];
  while (todo.length > 0) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of await importSpecifiersOf(file)) {
      if (!spec.startsWith('.')) {
        // The package's own subpath, named as a consumer's generated module names it (the baked
        // host face of a common module imports `typeshade/runtime/internal`, change 0072): the
        // file `exports` maps it to, walked as a relative import is.
        const own = ownSubpath(spec);
        if (own !== undefined) {
          todo.push(resolve(ROOT, own));
          continue;
        }
        bare.push({ from: sourcePath(file), spec });
        continue;
      }
      const target = resolve(dirname(file), spec.replace(/\.js$/, '.ts'));
      if (!existsSync(target))
        throw new Error(`${sourcePath(file)} imports ${spec}, which does not exist`);
      todo.push(target);
    }
  }
  return { files: [...seen].map(sourcePath).sort(), bare };
}

/** The part of Bun's bundler this uses; the repository's type check has no Bun types. */
interface Bundler {
  build(o: {
    entrypoints: string[];
    target: 'browser';
    format: 'esm';
    minify: boolean;
    splitting: boolean;
    outdir: string;
  }): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { readonly path: string; readonly kind: string; text(): Promise<string> }[];
  }>;
}

/** The entry bundled for the browser, minified, with every export kept: its text. */
async function bundleOf(
  entry: string,
  splitting = false,
): Promise<{ readonly entry: string; readonly chunks: ReadonlyMap<string, string> }> {
  const bun = (globalThis as { Bun?: Bundler }).Bun;
  if (bun === undefined) throw new Error('the size check needs Bun: run it with bun');
  // A random wrapper path changes Bun's generated names and moves gzip by a few bytes.
  // Keep the fixture's repository-relative path fixed; builds run sequentially and remove it.
  const dir = join(ROOT, 'dist', '.bundle-boundary');
  mkdirSync(dir, { recursive: true });
  try {
    const keep = join(dir, 'keep.ts');
    writeFileSync(
      keep,
      `import * as all from ${JSON.stringify(resolve(ROOT, entry))};\n(globalThis as Record<string, unknown>).all = all;\n`,
    );
    const built = await bun.build({
      entrypoints: [keep],
      target: 'browser',
      format: 'esm',
      minify: true,
      splitting,
      outdir: join(dir, 'out'),
    });
    if (!built.success)
      throw new Error(`${entry} did not bundle: ${built.logs.map(String).join('\n')}`);
    const chunks = new Map<string, string>();
    let main: string | undefined;
    for (const output of built.outputs) {
      const path = relative(join(dir, 'out'), output.path).replaceAll('\\', '/');
      chunks.set(path, await output.text());
      if (output.kind === 'entry-point') main = path;
    }
    if (main === undefined) throw new Error(`${entry} produced no entry artifact`);
    return { entry: main, chunks };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ─── the CSP scan ────────────────────────────────────────────────────────────────────────────

/** A way to build code at run time, which a strict content security policy refuses. */
export type Builder = 'new Function' | 'Function(' | 'eval(' | 'import(';

/** One place where a script builds code at run time. */
export interface CodeBuilder {
  readonly what: Builder;
  /** Where in the text it starts. */
  readonly at: number;
  /** A fixed path, present only for an import with a literal argument. */
  readonly specifier?: string;
}

/**
 * Every place where `text`, a script, builds code at run time: a `new Function`, a call of
 * `Function` or `eval` (bare, as a property such as `globalThis.eval`, or as `(0,eval)`) and a
 * dynamic `import(`. TypeScript parses the text, so only code counts. A name that ends in
 * `Function`, a string and a comment are no hit.
 */
export async function codeBuilders(text: string): Promise<CodeBuilder[]> {
  const file = await parseText('bundle.js', text, ScriptKind.JS);
  const found: CodeBuilder[] = [];
  // What is called, past the parentheses and the comma: `(0,eval)(x)` is how a bundler writes an
  // indirect call of `eval`.
  const callee = (e: Expression): Expression => {
    while (true) {
      if (isParenthesizedExpression(e)) e = e.expression;
      else if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.CommaToken) e = e.right;
      else return e;
    }
  };
  const names = (called: Expression, name: string): boolean => {
    const e = callee(called);
    return (
      (isIdentifier(e) && e.text === name) ||
      (isPropertyAccessExpression(e) && e.name.text === name) ||
      (isElementAccessExpression(e) &&
        isStringLiteralLikeNode(e.argumentExpression) &&
        e.argumentExpression.text === name)
    );
  };
  const visit = (node: Node): void => {
    let what: Builder | undefined;
    if (isNewExpression(node)) {
      if (names(node.expression, 'Function')) what = 'new Function';
    } else if (isCallExpression(node)) {
      if (node.expression.kind === SyntaxKind.ImportKeyword) what = 'import(';
      else if (names(node.expression, 'Function')) what = 'Function(';
      else if (names(node.expression, 'eval')) what = 'eval(';
    }
    if (what !== undefined) {
      const argument = isCallExpression(node) ? node.arguments[0] : undefined;
      found.push({
        what,
        at: node.getStart(file),
        ...(what === 'import(' && argument !== undefined && isStringLiteralLikeNode(argument)
          ? { specifier: argument.text }
          : {}),
      });
    }
    node.forEachChild(visit);
  };
  visit(file);
  return found;
}

/** Static module edges of an emitted chunk. Dynamic edges are read by the CSP scan. */
async function staticImports(text: string): Promise<string[]> {
  const file = await parseText('chunk.js', text, ScriptKind.JS);
  return file.statements.flatMap((s) =>
    (isImportDeclaration(s) || isExportDeclaration(s)) &&
    s.moduleSpecifier !== undefined &&
    isStringLiteralLikeNode(s.moduleSpecifier)
      ? [s.moduleSpecifier.text]
      : [],
  );
}

/** A package-owned local JavaScript asset. Missing, remote and computed imports are refused. */
function localAsset(
  from: string,
  specifier: string | undefined,
  chunks: ReadonlyMap<string, string>,
): string | undefined {
  if (specifier === undefined || !specifier.startsWith('./') || !/^[\w./-]+\.js$/.test(specifier))
    return undefined;
  const path = posix.normalize(posix.join(posix.dirname(from), specifier));
  return path.startsWith('../') || !chunks.has(path) ? undefined : path;
}

/** Check every emitted chunk, including deferred assets. Only literal imports of included local assets may load code. */
export async function splitProblems(chunks: ReadonlyMap<string, string>): Promise<string[]> {
  const problems: string[] = [];
  for (const [from, text] of chunks) {
    for (const specifier of await staticImports(text))
      if (localAsset(from, specifier, chunks) === undefined)
        problems.push(
          `${from}: static import ${JSON.stringify(specifier)} is not an included local asset`,
        );
    for (const found of await codeBuilders(text)) {
      if (found.what === 'import(' && localAsset(from, found.specifier, chunks) !== undefined)
        continue;
      problems.push(`${from}: ${found.what} at ${found.at} is not permitted`);
    }
  }
  return problems;
}

/** The bytes downloaded before any dynamic import: the entry and its static shared chunks. */
async function initialChunks(
  entry: string,
  chunks: ReadonlyMap<string, string>,
): Promise<Set<string>> {
  const initial = new Set<string>();
  const visit = async (file: string): Promise<void> => {
    if (initial.has(file)) return;
    initial.add(file);
    for (const specifier of await staticImports(chunks.get(file)!)) {
      const target = localAsset(file, specifier, chunks);
      if (target !== undefined) await visit(target);
    }
  };
  await visit(entry);
  return initial;
}

/** Each way, as a bundler would write it, and an indirect `eval` with them. Planted in a string, to
 *  show that the scan sees each one. */
const PLANTED: readonly (readonly [Builder, string])[] = [
  ['new Function', 'new Function("a","return a")'],
  ['Function(', 'Function("return 1")()'],
  ['eval(', 'eval("1+1")'],
  ['eval(', '(0,eval)("1+1")'],
  ['import(', 'import("./planted.js")'],
];
const PLANTED_TEXT = PLANTED.map(([, code]) => `;${code};`).join('\n');

/** Code that only looks like one of the four: a longer name, a string, a comment, a regular
 *  expression, a template, `import.meta`, a name that is no call and a method named `import`. */
const LOOK_ALIKES = [
  'const lowerFunction=(x)=>x;lowerFunction(1);',
  'const note="new Function(eval(import(";',
  '// new Function("x")\n/* eval("y") */',
  'const re=/Function\\(/;',
  'const t=`eval(${1})`;',
  'const m=import.meta.url;',
  'const f=(x)=>x instanceof Function;',
  'const e=obj.evaluate(1),g=obj.import;x.import(2);',
].join('\n');

/** The text around `at`, on one line: what a failure prints of a hit. */
const around = (text: string, at: number): string =>
  text.slice(Math.max(0, at - 30), Math.min(text.length, at + 70)).replace(/\s+/g, ' ');

/** The ways the scan reports at or after `from`, in the order they stand. */
const waysFrom = (found: readonly CodeBuilder[], from: number): Builder[] =>
  found.filter((f) => f.at >= from).map((f) => f.what);

/** The ways `PLANTED_TEXT` plants, in order, and the four kinds as a sentence lists them. */
const PLANTED_WAYS = PLANTED.map(([what]) => what);
const KINDS = [...new Set(PLANTED_WAYS)];
const WAYS = `${KINDS.slice(0, -1).join(', ')} and ${KINDS.at(-1)}`;

async function main(): Promise<number> {
  const update = process.argv.includes('--update');
  const budgets = JSON.parse(readFileSync(BUDGET, 'utf8')) as Record<string, Budget>;
  // The instrument, first: a walk that cannot see the compiler from the root passes anything.
  const root = await closureOf('src/index.ts');
  if (
    !root.files.some((f) => f.startsWith('src/compiler/')) ||
    !root.bare.some((b) => /^typescript(?:\/|$)/.test(b.spec))
  ) {
    console.log(
      'FAIL  the walk finds no src/compiler/ or typescript from src/index.ts: it is blind',
    );
    return 1;
  }
  console.log('instrument: the walk finds src/compiler/ and typescript from src/index.ts');
  // The scan's instrument: a scan that reports nothing in a string with all four planted in it
  // passes a bundle that builds code, and one that reports the look-alikes fails a clean one.
  const planted = waysFrom(await codeBuilders(PLANTED_TEXT), 0);
  if (planted.join() !== PLANTED_WAYS.join()) {
    console.log(
      `FAIL  the scan reports [${planted.join(', ')}] of [${PLANTED_WAYS.join(', ')}] planted in a string: it is blind`,
    );
    return 1;
  }
  const alike = await codeBuilders(LOOK_ALIKES);
  if (alike.length > 0) {
    console.log(
      `FAIL  the scan reports [${alike.map((a) => a.what).join(', ')}] in code that only looks like one: it fails a clean bundle`,
    );
    return 1;
  }
  console.log(
    `instrument: the scan reports ${WAYS} planted in a string, and nothing in their look-alikes`,
  );
  let failures = 0;
  for (const s of SUBPATHS) {
    const { files, bare } = await closureOf(s.entry);
    const outside = files.filter(
      (f) => !s.allowed.some((a) => (a.endsWith('/') ? f.startsWith(a) : f === a)),
    );
    for (const f of outside) {
      console.log(`FAIL  ${s.name} reaches ${f}, outside ${s.allowed.join(', ')}`);
      failures++;
    }
    for (const b of bare) {
      console.log(`FAIL  ${s.name} imports "${b.spec}" (${b.from}): the runtime names no package`);
      failures++;
    }
    if (files.length < s.minModules) {
      console.log(
        `FAIL  ${s.name} reaches ${files.length} modules, under its floor of ${s.minModules}: the walk is not reading it`,
      );
      failures++;
    }
    const single = await bundleOf(s.entry);
    if (single.chunks.size !== 1) {
      console.log(`FAIL  ${s.name}: the single-file build emitted extra assets`);
      failures++;
    }
    const text = single.chunks.get(single.entry)!;
    const size = gzipSync(text, { level: 9 }).length;
    const budget = budgets[s.name];
    if (update)
      budgets[s.name] = {
        bytes: Math.ceil((size * 1.1) / 100) * 100,
        floor: Math.floor(size / 2 / 100) * 100,
      };
    else if (budget === undefined) {
      console.log(`FAIL  ${s.name} has no budget in scripts/bundle-budget.json; run with --update`);
      failures++;
    } else if (size > budget.bytes) {
      console.log(
        `FAIL  ${s.name} is ${size} bytes gzipped, over its budget of ${budget.bytes}: CLAUDE.md (Merging) says who may raise a budget; a Move: pure range follows docs/structure-slice-playbook.md, The bundle budget`,
      );
      failures++;
    } else if (size < budget.floor) {
      console.log(
        `FAIL  ${s.name} is ${size} bytes gzipped, under its floor of ${budget.floor}: the bundle measured nothing`,
      );
      failures++;
    }
    // The scan reads the bundle with the four planted after it. All four must come back, or the
    // scan did not read the bundle to its end.
    const scanned = await codeBuilders(`${text}\n${PLANTED_TEXT}`);
    const seen = waysFrom(scanned, text.length);
    const readAll = seen.join() === PLANTED_WAYS.join();
    if (!readAll) {
      console.log(
        `FAIL  the scan of ${s.name} reports [${seen.join(', ')}] of [${PLANTED_WAYS.join(', ')}] planted after its text: it does not read the bundle to its end`,
      );
      failures++;
    }
    const builds = scanned.filter((c) => c.at < text.length);
    for (const c of builds) {
      console.log(
        `FAIL  ${s.name} builds code at run time with ${c.what} (Rules 11.7 and 11.13): …${around(text, c.at)}…`,
      );
      failures++;
    }
    const verdict = !readAll
      ? 'not read to its end'
      : builds.length === 0
        ? `none of ${WAYS}`
        : `${builds.length} found, listed above`;
    const b = budgets[s.name];
    console.log(
      `${s.name}: ${files.length} modules, none of the compiler; ${size} bytes minified and gzipped (floor ${b?.floor ?? '?'}, budget ${b?.bytes ?? '?'}); scan: ${Buffer.byteLength(text)} bytes read, ${verdict}`,
    );
    const split = await bundleOf(s.entry, true);
    const initial = await initialChunks(split.entry, split.chunks);
    let initialSize = 0,
      totalSize = 0;
    const violations = await splitProblems(split.chunks);
    for (const problem of violations) {
      console.log(`FAIL  ${s.name}: ${problem}`);
      failures++;
    }
    const splitNames = [...split.chunks.keys()];
    for (const name of splitNames) {
      const code = split.chunks.get(name)!;
      const bytes = gzipSync(code, { level: 9 }).length;
      totalSize += bytes;
      if (initial.has(name)) initialSize += bytes;
      console.log(
        `${s.name} split ${name}: ${bytes} gzip bytes (${name === split.entry ? 'entry' : initial.has(name) ? 'initial shared' : 'deferred/shared'})`,
      );
      // Each individual asset must be read to its end, including a deferred executor.
      if (
        waysFrom(await codeBuilders(`${code}\n${PLANTED_TEXT}`), code.length).join() !==
        PLANTED_WAYS.join()
      ) {
        console.log(`FAIL  ${s.name}: the scan did not read ${name} to its end`);
        failures++;
      }
    }
    if (update)
      budgets[s.name] = {
        ...budgets[s.name]!,
        split: {
          initial: initialSize,
          floor: Math.floor(initialSize / 2 / 100) * 100,
          total: totalSize,
        },
      };
    else {
      const rule =
        'CLAUDE.md (Merging) says who may raise a budget; a Move: pure range follows docs/structure-slice-playbook.md, The bundle budget';
      const sb = b?.split;
      const problems =
        sb === undefined
          ? [`${s.name}: split has no budget in scripts/bundle-budget.json; run with --update`]
          : [
              initialSize > sb.initial &&
                `${s.name}: split initial is ${initialSize} bytes gzipped, over its budget of ${sb.initial}`,
              totalSize > sb.total &&
                `${s.name}: split total is ${totalSize} bytes gzipped, over its budget of ${sb.total}`,
              initialSize < sb.floor &&
                `${s.name}: split initial is ${initialSize} bytes gzipped, under its floor of ${sb.floor}: the bundle measured nothing`,
            ].filter((p): p is string => p !== false);
      for (const p of problems) {
        console.log(`FAIL  ${p}: ${rule}`);
        failures++;
      }
    }
    console.log(
      `${s.name} split: initial ${initialSize}, deferred ${totalSize - initialSize}, aggregate ${totalSize} gzip bytes; ${split.chunks.size} assets scanned`,
    );
  }
  const eager = await measureEagerRuntime(ROOT);
  for (const problem of eager.problems) {
    console.log(`FAIL  ${problem}`);
    failures++;
  }
  console.log(
    `eager runtime: ${eager.shared.raw} bytes raw, ${eager.shared.gzip} gzipped in ${eager.shared.chunks} chunk(s) with a lazy compiler; ${eager.alone.raw} raw, ${eager.alone.gzip} gzipped alone; ${eager.shared.raw - eager.alone.raw} over, of ${EAGER_SLACK_BYTES} allowed`,
  );
  if (update) writeFileSync(BUDGET, `${JSON.stringify(budgets, null, 2)}\n`);
  return failures;
}

/** The exit code of a run of the gate: its failure count, and 1 for a run that throws. */
export async function exitCodeOf(run: () => Promise<number>): Promise<number> {
  try {
    return (await run()) === 0 ? 0 : 1;
  } catch (error) {
    console.error(error);
    return 1;
  } finally {
    await closeParser();
  }
}

if (import.meta.main === true || process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = await exitCodeOf(main);
