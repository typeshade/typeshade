// === The `typeshade` command, over an injected host ===
//
// Argument parsing, file discovery and output, with every filesystem and process call behind
// `CliHost`. `command.ts` supplies the Node host; a test supplies an in-memory one. Keeping the
// command host-free is what keeps `src/` free of host types (tsconfig.json `types: []`), which
// the library has never needed and the command should not be the reason it starts to.

import { checkDocuments, type CheckDocument } from '../language-service/check.js';
import { CHECK_FORMATS, formatCheckReport, type CheckFormat } from './format.js';
import { resolvePath, relativeTo } from './paths.js';
import { inheritedRules, isIgnored, parseIgnoreFile, type IgnoreRule } from './ignore.js';
import { initializeProject } from './init.js';
import { migrateSource } from './migrate.js';
import { unwrittenView } from './unwritten-view.js';
import {
  formatBuildErrors,
  hostFace,
  hostViewPath,
  isShaderModulePath,
} from '../compiler/ts/host-face.js';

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
  /** The names directly inside the directory at `path`. */
  list(path: string): readonly string[];
  stdout(text: string): void;
  stderr(text: string): void;
}

/** The package version the command reports for `--version`. */
export interface CliInfo {
  readonly version: string;
}

/** Directories a walk never enters: installed packages, build output and version control. */
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', '.git']);

/** The file suffix a directory walk collects, the same default filter the Vite plugin uses. */
const SHADE_SUFFIX = '.shade.ts';

export const USAGE = `Usage: typeshade check [options] [paths...]
       typeshade sync [--check] [--allow-empty] [paths...]
       typeshade init [--project <host-tsconfig.json>] [directory]
       typeshade migrate [--check] [paths...]

Checks "use typeshade" files the way the editor does, and runs the WGSL and GLSL
backends the way compile() does. A directory is searched for *.shade.ts files
(node_modules, dist and .git are skipped, and so is a path a .gitignore excludes);
a file is checked whatever its name. With no path, the working directory is searched.

The .gitignore files are read as Git reads them: from the root of the repository (the
nearest directory with a .git) down to each directory searched. A path named on the
command line is searched even when a .gitignore excludes it. .git/info/exclude and the
global ignore file are not read. A symbolic link to a directory that no .gitignore
excludes is followed.

sync writes the host view of each *.shade.ts beside it, name.shade.typeshade.ts,
which a host tsconfig with moduleSuffixes [".typeshade", ""] reads for an import of
the module (the Vite plugin rewrites them as modules change). Run it before tsc on
a clean checkout; its home is the "prepare" script. With --check it writes
nothing and fails when a view is missing or stale.

migrate rewrites each *.shade.ts to the language's own forms (changes 0130,
0135 and 0137): a stage attribute for each stage call ("@vertex export function
vs" for "export const vs = vertex(function vs"), a named entry for an "export
default" one, an attribute type for each @builtin or @location, builtin<N> for
a built-in value's written type that WGSL fixes ("builtin<"vertex_index">" for
"builtin<"vertex_index", u32>"), "v: T" for "v: inout<T>", and no "!" on
a field or a local. It keeps every other byte and
names, by line, a form it leaves as written. With --check it writes nothing and
fails when a file would
change.

init configures a Vite project explicitly, preserves unrelated settings and comments,
and refuses conflicts before writing. Repeating it makes no changes.

Options:
  --allow-empty               check/sync: succeed when no shader file exists yet
  --project <path>            init: select the host tsconfig within the project
  --check                     sync: check the views instead of writing them
                              migrate: report the files instead of rewriting them
  --format <text|short|json>  text (default): each diagnostic with its source line
                              short: one line per diagnostic
                              json: the report as data (one-based lines and columns)
  --deprecations              also report deprecation warnings (none today)
  -h, --help                  show this help
  -v, --version               show the version

Exit status: 0 when no error was found, 1 when at least one was, 2 when the
command itself could not run (a bad option, a missing path, no files to check).
`;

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
  inherited: readonly IgnoreRule[] = inheritedRules(host, dir),
): void {
  const own = host.readFile(`${dir}/.gitignore`);
  const rules = own === undefined ? inherited : [...inherited, ...parseIgnoreFile(own, dir)];
  for (const name of [...host.list(dir)].sort()) {
    const path = `${dir}/${name}`;
    const kind = host.kind(path);
    if (kind === 'directory') {
      if (!SKIPPED_DIRECTORIES.has(name) && !isIgnored(rules, path, true))
        walk(host, path, out, rules);
    } else if (kind === 'file' && name.endsWith(SHADE_SUFFIX) && !isIgnored(rules, path, false))
      out.push(path);
  }
}

interface ParsedArgs {
  readonly command?: string | undefined;
  readonly paths: readonly string[];
  readonly format: CheckFormat;
  readonly deprecations: boolean;
  readonly check: boolean;
  readonly allowEmpty: boolean;
  readonly project?: string | undefined;
  readonly help: boolean;
  readonly version: boolean;
  readonly error?: string;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  let command: string | undefined;
  const paths: string[] = [];
  let format: CheckFormat = 'text';
  let deprecations = false;
  let check = false;
  let allowEmpty = false;
  let project: string | undefined;
  let help = false;
  let version = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '-h' || arg === '--help') help = true;
    else if (arg === '-v' || arg === '--version') version = true;
    else if (arg === '--deprecations') deprecations = true;
    else if (arg === '--check') check = true;
    else if (arg === '--allow-empty') allowEmpty = true;
    else if (arg === '--project' || arg.startsWith('--project=')) {
      project = arg === '--project' ? argv[++i] : arg.slice('--project='.length);
      if (!project)
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          help,
          version,
          error: '--project needs a host tsconfig path.',
        };
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const value = arg === '--format' ? argv[++i] : arg.slice('--format='.length);
      if (!(CHECK_FORMATS as readonly string[]).includes(value ?? '')) {
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          project,
          help,
          version,
          error: `--format takes one of ${CHECK_FORMATS.join(', ')}; got ${value === undefined ? 'nothing' : JSON.stringify(value)}.`,
        };
      }
      format = value as CheckFormat;
    } else if (arg.startsWith('-')) {
      return {
        paths,
        format,
        deprecations,
        check,
        allowEmpty,
        project,
        help,
        version,
        error: `Unknown option ${arg}.`,
      };
    } else if (command === undefined) command = arg;
    else paths.push(arg);
  }
  return { command, paths, format, deprecations, check, allowEmpty, project, help, version };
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
  if (args.command === 'init') {
    if (
      args.paths.length > 1 ||
      args.check ||
      args.allowEmpty ||
      args.deprecations ||
      args.format !== 'text'
    ) {
      host.stderr(
        'typeshade init: use one project directory and optional --project <host-tsconfig.json>.\n',
      );
      return 2;
    }
    const root = resolvePath(host.cwd, args.paths[0] ?? '.');
    return initializeProject(root, host, info.version, args.project);
  }
  if (args.project !== undefined) {
    host.stderr('typeshade: --project belongs to typeshade init.\n');
    return 2;
  }
  if (args.command !== 'check' && args.command !== 'sync' && args.command !== 'migrate') {
    host.stderr(`typeshade: unknown command ${JSON.stringify(args.command)}.\n\n${USAGE}`);
    return 2;
  }

  const files: string[] = [];
  for (const given of args.paths.length > 0 ? args.paths : ['.']) {
    const path = resolvePath(host.cwd, given);
    const kind = host.kind(path);
    if (kind === undefined) {
      host.stderr(`typeshade: no file or directory at ${given}.\n`);
      return 2;
    }
    if (kind === 'file') files.push(path);
    else walk(host, path, files);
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

/**
 * `typeshade sync`: write the host view of each shader module beside it (surface §64), or with
 * `check`, report each one that is missing or stale and write nothing. A module that does not
 * compile has no view; its errors are printed, and the status is 1.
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
    if (face.view === undefined) {
      const errors = face.diagnostics.map((d) => ({
        ...d,
        fileName: relativeTo(host.cwd, d.fileName),
      }));
      host.stderr(`${formatBuildErrors(errors)}\n`);
      status = 1;
      continue;
    }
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
