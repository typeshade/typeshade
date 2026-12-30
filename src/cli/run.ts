// === The `typeshade` command, over an injected host ===
//
// Argument parsing, file discovery and output, with every filesystem and process call behind
// `CliHost`. `command.ts` supplies the Node host; a test supplies an in-memory one. Keeping the
// command host-free is what keeps `src/` free of host types (tsconfig.json `types: []`), which
// the library has never needed and the command should not be the reason it starts to.

import { checkDocuments, type CheckDocument } from '../language-service/check.js';
import { formatCheckReport } from './format.js';
import { resolvePath, relativeTo } from './paths.js';
import { inheritedRules, isIgnored, parseIgnoreFile, type IgnoreRule } from './ignore.js';
import { openDriver } from './explain/driver.js';
import { explain } from './explain/explain.js';
import type { SystemHost } from './explain/system.js';
import { USAGE } from './usage.js';
import { readEarlierReport } from './explain/earlier-report.js';
import { initializeProject } from './init.js';
import { migrateSource } from './migrate.js';
import { unwrittenView } from './unwritten-view.js';
import {
  formatBuildErrors,
  formatBuildNotes,
  hostFace,
  type HostFace,
  hostViewPath,
  isShaderModulePath,
} from '../compiler/ts/host-face.js';
import { parseArgs } from './parse-args.js';
import { refusedResultsCall, resultsFiles } from './results/call.js';
import { results } from './results/results.js';
import { refusedHostCall } from './host/call.js';
import { openHost } from './host/host-file.js';

/** What the command needs from its host. Paths are absolute, joined with `/`. */
export interface CliHost {
  /** The working directory, absolute. */
  readonly cwd: string;
  readFile(path: string): string | undefined;
  /** Write `text` to the file at `path`, replacing it; `typeshade sync` writes host views. */
  writeFile(path: string, text: string): void;
  /** `'file'`, `'directory'`, or `undefined` when nothing is at `path`. */
  kind(path: string): 'file' | 'directory' | undefined;
  isSymbolicLink(path: string): boolean;
  realPath(path: string): string | undefined;
  readonly home?: string | undefined;
  /** The names directly inside the directory at `path`. */
  list(path: string): readonly string[];
  stdout(text: string): void;
  stderr(text: string): void;
  readonly system?: SystemHost | undefined;
}

/** The package version the command reports for `--version`. */
export interface CliInfo {
  readonly version: string;
}

/** Directories a walk never enters: installed packages, build output and version control. */
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', '.git']);

/** The file suffix a directory walk collects, the same default filter the Vite plugin uses. */
const SHADE_SUFFIX = '.shade.ts';

/**
 * Collects the `*.shade.ts` files below `dir` into `out`. `inherited` holds the rules of the
 * `.gitignore` files above `dir`; the one in `dir` and in each directory below it is read as the
 * walk enters it, and an entry a rule ignores is left out, a directory with all that is inside
 * (#1001). A path a command names is where the walk starts, and no rule ignores that.
 */
function walk(
  host: CliHost,
  dir: string,
  out: string[],
  skip: string | undefined,
  inherited: readonly IgnoreRule[] = inheritedRules(host, dir),
): void {
  const own = host.readFile(`${dir}/.gitignore`);
  const rules = own === undefined ? inherited : [...inherited, ...parseIgnoreFile(own, dir)];
  for (const name of [...host.list(dir)].sort()) {
    const path = `${dir}/${name}`;
    const kind = host.kind(path);
    if (kind === 'directory') {
      if (!SKIPPED_DIRECTORIES.has(name) && !isIgnored(rules, path, true))
        walk(host, path, out, skip, rules);
    } else if (
      kind === 'file' &&
      name.endsWith(SHADE_SUFFIX) &&
      !isIgnored(rules, path, false) &&
      (skip === undefined || (host.realPath(path) ?? path) !== skip)
    )
      out.push(path);
  }
}

/**
 * Runs the command line `argv` (the arguments after the program name) against `host` and
 * returns the exit status: 0 when no error diagnostic was found, 1 when one was, and 2 when
 * the command could not run at all.
 */
export function runCli(argv: readonly string[], host: CliHost, info: CliInfo): number {
  const args = parseArgs(argv);
  if (args.error !== undefined) {
    host.stderr(`typeshade: ${args.error}\n\n${USAGE}`);
    return 2;
  }
  if (args.version) {
    host.stdout(`${info.version}\n`);
    return 0;
  }
  if (args.help || args.command === undefined) {
    (args.help ? host.stdout : host.stderr)(USAGE);
    return args.help ? 0 : 2;
  }
  if (args.driver !== undefined && args.command !== 'explain') {
    host.stderr('typeshade: --driver belongs to typeshade explain.\n');
    return 2;
  }
  if (args.browser !== undefined && args.driver === undefined) {
    host.stderr('typeshade: --browser belongs to typeshade explain --driver fxc.\n');
    return 2;
  }
  if (args.against !== undefined && args.command !== 'explain' && args.command !== 'results') {
    host.stderr('typeshade: --against belongs to typeshade explain and typeshade results.\n');
    return 2;
  }
  const refusedHost = refusedHostCall(args);
  if (refusedHost !== undefined) {
    host.stderr(`${refusedHost}\n`);
    return 2;
  }
  if (args.inputs !== undefined && args.command !== 'results') {
    host.stderr('typeshade: --inputs belongs to typeshade results.\n');
    return 2;
  }
  if (args.command === 'init') {
    if (
      args.paths.length > 1 ||
      args.check ||
      args.allowEmpty ||
      args.deprecations ||
      args.format !== 'text'
    ) {
      host.stderr(
        'typeshade init: use one project directory and optional --project <host-tsconfig.json>, --agents or --no-agents.\n',
      );
      return 2;
    }
    const root = resolvePath(host.cwd, args.paths[0] ?? '.');
    return initializeProject(root, host, info.version, args.project, args.agents);
  }
  if (args.project !== undefined) {
    host.stderr('typeshade: --project belongs to typeshade init.\n');
    return 2;
  }
  if (args.agents !== undefined) {
    host.stderr('typeshade: --agents and --no-agents belong to typeshade init.\n');
    return 2;
  }
  if (args.command === 'explain') {
    if (args.paths.length === 0) {
      host.stderr('typeshade explain: name at least one file or directory.\n');
      return 2;
    }
    if (args.check || args.allowEmpty || args.deprecations || args.format === 'short') {
      host.stderr('typeshade explain: use paths and optional --format <text|json>.\n');
      return 2;
    }
    if (args.against !== undefined && (args.format === 'json' || args.driver !== undefined)) {
      host.stderr(
        'typeshade explain: --against prints text, with no --format json and no --driver.\n',
      );
      return 2;
    }
  }
  if (args.command === 'results') {
    const refused = refusedResultsCall(args);
    if (refused !== undefined) {
      host.stderr(`typeshade results: ${refused}\n`);
      return 2;
    }
  }
  if (!['check', 'explain', 'results', 'sync', 'migrate'].includes(args.command)) {
    host.stderr(`typeshade: unknown command ${JSON.stringify(args.command)}.\n\n${USAGE}`);
    return 2;
  }

  const earlier =
    args.against === undefined || args.command !== 'explain'
      ? undefined
      : readEarlierReport(host, args.against);
  if (typeof earlier === 'string') {
    host.stderr(`typeshade explain: --against: ${earlier}\n`);
    return 2;
  }
  const request: ReturnType<typeof resultsFiles> =
    args.command === 'results' ? resultsFiles(args, host) : {};
  if (typeof request === 'string') {
    host.stderr(`typeshade results: ${request}\n`);
    return 2;
  }
  const driver =
    args.driver === undefined ? undefined : openDriver(host, host.system, args.browser);
  if (typeof driver === 'string') {
    host.stderr(`typeshade explain: ${driver}\n`);
    return 2;
  }

  const given = request.saved?.host ?? args.host;
  const hostFile = given === undefined ? undefined : openHost(host, given, request.saved?.name);
  if (typeof hostFile === 'string') {
    host.stderr(`typeshade ${args.command}: ${hostFile}\n`);
    return 2;
  }
  const skip = hostFile && (host.realPath(hostFile.path) ?? hostFile.path);

  const files: string[] = [];
  for (const given of args.paths.length > 0 ? args.paths : ['.']) {
    const path = resolvePath(host.cwd, given);
    const kind = host.kind(path);
    if (kind === undefined) {
      host.stderr(`typeshade: no file or directory at ${given}.\n`);
      return 2;
    }
    if (kind === 'file') files.push(path);
    else walk(host, path, files, skip);
  }
  const unique = [...new Set(files)];
  if (unique.length === 0) {
    if (args.allowEmpty) {
      if (args.command === 'sync') return sync([], host, args.check);
      if (args.command === 'migrate') return migrate([], host, args.check);
      host.stdout(formatCheckReport(checkDocuments([]), args.format, new Map()));
      return 0;
    }
    host.stderr(
      `typeshade: no ${SHADE_SUFFIX} files under ${args.paths.length > 0 ? args.paths.join(', ') : 'the working directory'}.\n`,
    );
    return 2;
  }

  if (args.command === 'explain')
    return explain(unique, host, {
      format: args.format === 'json' ? 'json' : 'text',
      typeshade: info.version,
      driver,
      earlier,
      host: hostFile,
    });
  if (args.command === 'results')
    return results(unique, host, {
      format: args.format === 'json' ? 'json' : 'text',
      typeshade: info.version,
      ...request,
      host: hostFile,
    });
  if (args.command === 'sync') return sync(unique, host, args.check);
  if (args.command === 'migrate') return migrate(unique, host, args.check);

  const docs: CheckDocument[] = [];
  for (const path of unique) {
    const text = host.readFile(path);
    if (text === undefined) {
      host.stderr(`typeshade: cannot read ${relativeTo(host.cwd, path)}.\n`);
      return 2;
    }
    docs.push({ path: relativeTo(host.cwd, path), uri: path, text });
  }
  const report = checkDocuments(docs, {
    readDocument: (uri) => (host.kind(uri) === 'file' ? host.readFile(uri) : undefined),
    deprecations: args.deprecations,
  });
  // A module a document imports is checked under its own path too (Rule 3.9); its text is
  // read for the report's code frames like the rest.
  const texts = new Map(docs.map((d) => [d.path, d.text]));
  for (const path of report.files) {
    if (texts.has(path)) continue;
    const text = host.readFile(resolvePath(host.cwd, path));
    if (text !== undefined) texts.set(path, text);
  }
  host.stdout(formatCheckReport(report, args.format, texts));
  return report.errors > 0 ? 1 : 0;
}

function printBuildErrors(host: CliHost, diagnostics: HostFace['diagnostics']): boolean {
  const errors = diagnostics.map((d) => ({
    ...d,
    fileName: relativeTo(host.cwd, d.fileName),
  }));
  for (const note of formatBuildNotes(errors)) host.stdout(`${note}\n`);
  if (!errors.some((d) => d.category === 'error')) return false;
  host.stderr(`${formatBuildErrors(errors)}\n`);
  return true;
}

/**
 * `typeshade sync`: write the host view of each shader module beside it (surface §64), or with
 * `check`, report each one that is missing or stale and write nothing. An error is printed and
 * gives status 1; a module that does not compile has no view (surface §64).
 */
function sync(files: readonly string[], host: CliHost, check: boolean): number {
  let status = 0;
  let written = 0;
  let current = 0;
  for (const path of files) {
    const shown = relativeTo(host.cwd, path);
    if (!isShaderModulePath(path)) {
      host.stderr(
        `typeshade: ${shown} is not named *.shade.ts; a host imports a shader module by that name (Rule 3.8).\n`,
      );
      return 2;
    }
    const text = host.readFile(path);
    if (text === undefined) {
      host.stderr(`typeshade: cannot read ${shown}.\n`);
      return 2;
    }
    // The shader files the module imports, read from disk (Rule 3.9): beside it, or a package's,
    // looked for in node_modules from its directory up, above the working directory too. Each
    // error is printed at its file relative to the working directory.
    const face = hostFace(text, {
      fileName: path,
      readDocument: (f) => (host.kind(f) === 'file' ? host.readFile(f) : undefined),
    });
    if (printBuildErrors(host, face.diagnostics)) status = 1;
    if (face.view === undefined) continue;
    const viewPath = hostViewPath(path);
    const viewShown = relativeTo(host.cwd, viewPath);
    if (host.kind(viewPath) === 'file' && host.readFile(viewPath) === face.view) {
      current++;
      continue;
    }
    const unwritten = unwrittenView(host, viewPath, viewShown, check);
    if (unwritten !== undefined) {
      host.stderr(unwritten);
      status = 1;
      continue;
    }
    host.writeFile(viewPath, face.view);
    host.stdout(`wrote ${viewShown}\n`);
    written++;
  }
  const s = (n: number): string => (n === 1 ? '' : 's');
  if (status === 0)
    host.stdout(
      check
        ? `${current} host view${s(current)} up to date.\n`
        : `${written} host view${s(written)} written, ${current} up to date.\n`,
    );
  return status;
}

/**
 * `typeshade migrate`: rewrite each file to the language's own forms, the stage attributes of change
 * 0130, the attribute types of change 0111 and the built-in value without its type of change
 * 0135, or with `check`, name each file that would change and write nothing.
 * A form the rewrite leaves as written is printed with its line; it does not fail the command.
 */
function migrate(files: readonly string[], host: CliHost, check: boolean): number {
  let changed = 0;
  for (const path of files) {
    const shown = relativeTo(host.cwd, path);
    const text = host.readFile(path);
    if (text === undefined) {
      host.stderr(`typeshade: cannot read ${shown}.\n`);
      return 2;
    }
    const result = migrateSource(text, path);
    for (const why of result.skipped) host.stderr(`${shown}: ${why}; left as written.\n`);
    if (result.text === text) continue;
    changed++;
    if (check)
      host.stderr(`${shown} writes a form typeshade migrate rewrites; run typeshade migrate.\n`);
    else {
      host.writeFile(path, result.text);
      host.stdout(`migrated ${shown}\n`);
    }
  }
  const s = (n: number): string => (n === 1 ? '' : 's');
  if (check) {
    if (changed > 0) return 1;
    host.stdout(`${files.length} file${s(files.length)} already in the language's form.\n`);
    return 0;
  }
  host.stdout(`${changed} file${s(changed)} migrated, ${files.length - changed} unchanged.\n`);
  return 0;
}
