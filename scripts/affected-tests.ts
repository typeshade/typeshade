// Select code-PR tests from the current static import graph, or audited document readers.
// Opaque inputs and uncertain changes retain the applicable suite.
// Usage: bun scripts/affected-tests.ts [--base REF] [--typescript | --documents] [--run [--shard I/N]]
// Without --run, print a JSON plan. Without --base, keep the full applicable suite.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectDocuments } from './doc-test-selection.js';
import { classify as documentTests } from './doc-tests.js';
import { allTestFiles } from './run-tests.js';
import { staticRelated } from './static-related.js';
import { classify as typescriptTests, testFiles } from './typescript-tests.js';

export interface Selection {
  mode: 'full' | 'affected';
  reason: string;
  files: string[];
  total: number;
  changed: string[];
  base?: string;
}

export interface SelectionOptions {
  root: string;
  base?: string;
  typescript?: boolean;
  documents?: boolean;
}

const unique = (files: string[]): string[] => [...new Set(files)].sort();
const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Compute a plan without executing tests. Uncertain inputs broaden the plan, never empty it. */
export async function selectTests(options: SelectionOptions): Promise<Selection> {
  if (options.typescript && options.documents)
    throw new Error('--typescript and --documents cannot be combined.');
  const root = resolve(options.root);
  const all = unique(testFiles(root));
  if (!all.length) throw new Error('No test files found; refusing to infer a passing empty suite.');
  let candidates = all;
  const changed: string[] = [];
  let base: string | undefined;
  const full = (reason: string): Selection => ({
    mode: 'full',
    reason,
    files: candidates,
    total: candidates.length,
    changed,
    base,
  });
  if (options.typescript) {
    try {
      const classified = typescriptTests(root);
      const listed = classified
        .filter((test) => test.reason !== undefined)
        .map((test) => test.file);
      if (!listed.length) return full('No TypeScript candidates identified; keep every test.');
      candidates = unique(listed);
    } catch (error) {
      return full(`TypeScript classification failed: ${message(error)}`);
    }
  }
  if (options.documents && !options.base) {
    try {
      const listed = documentTests(root)
        .filter((test) => test.reason !== undefined)
        .map((test) => test.file);
      if (listed.length) candidates = unique(listed);
    } catch (error) {
      return full(`Document classification failed: ${message(error)}`);
    }
  }
  if (!options.base) return full('No PR base supplied.');
  const git = (...args: string[]): string =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const ref = git('rev-parse', '--verify', '--end-of-options', `${options.base}^{commit}`).trim();
    base = git('merge-base', ref, 'HEAD').trim();
    const rows = git('diff', '--name-status', '-z', '--find-renames', base, 'HEAD').split('\0');
    let structural = false;
    for (let i = 0; i < rows.length && rows[i];) {
      const status = rows[i++]!;
      const count = /^[RC]/.test(status) ? 2 : 1;
      for (let n = 0; n < count; n++) {
        const file = rows[i++];
        if (!file) throw new Error('Incomplete Git change record.');
        changed.push(file);
      }
      if (status !== 'A' && status !== 'M') structural = true;
    }
    if (git('status', '--porcelain', '-z', '--untracked-files=normal'))
      return full('Working tree differs from HEAD.');
    if (structural && !options.documents)
      return full('Deleted, renamed, copied or type-changed input.');
  } catch (error) {
    return full(`Cannot establish the committed PR diff: ${message(error)}`);
  }
  if (!changed.length)
    return {
      mode: 'affected',
      reason: 'No committed changes.',
      files: [],
      total: candidates.length,
      changed,
      base,
    };
  if (options.documents) {
    // Match the existing CI document boundary, including Doorstop records. Check both
    // sides of a rename so a source moved into a document cannot narrow a code change.
    const outside = changed.find(
      (file) => file.startsWith('src/') || (!file.startsWith('reqs/') && !file.endsWith('.md')),
    );
    if (outside) return full(`Input outside the document selection boundary: ${outside}`);
    try {
      const selected = selectDocuments(root, changed);
      if (!selected.total || selected.files.some((file) => !all.includes(file)))
        throw new Error('Document classification does not cover the test inventory.');
      return {
        mode: selected.files.length === selected.total ? 'full' : 'affected',
        reason: `${selected.scoped.length} audited document readers; ${selected.fallback.length} unscoped readers retained.`,
        files: selected.files,
        total: selected.total,
        changed,
        base,
      };
    } catch (error) {
      return full(`Document selection failed: ${message(error)}`);
    }
  }
  // Config, dependencies, fixtures, snapshots, shaders and non-source inputs remain full.
  // The source allowlist deliberately excludes scripts and generated shader host views.
  const uncertain = changed.find(
    (file) =>
      !/^(?:src|examples)\/.*\.(?:[cm]?[jt]s)$/.test(file) ||
      /\.shade(?:\.|$)|(?:^|\/)(?:__fixtures__|fixtures|__snapshots__)(?:\/|$)/.test(file),
  );
  if (uncertain) return full(`Input outside the source selection boundary: ${uncertain}`);
  try {
    const opaque = documentTests(root, { conservative: true });
    if (opaque.length !== all.length || opaque.some((test) => !all.includes(test.file)))
      throw new Error('Input classification does not cover the test inventory.');
    const related = staticRelated(root, changed);
    if (related.some((file) => isAbsolute(file) || !all.includes(file)))
      throw new Error('The static resolver returned a test outside the known inventory.');
    const keep = new Set([
      ...related,
      ...opaque.filter((test) => test.reason !== undefined).map((test) => test.file),
      ...changed.filter((file) => all.includes(file)),
    ]);
    const files = candidates.filter((file) => keep.has(file));
    return {
      mode: files.length === candidates.length ? 'full' : 'affected',
      reason:
        files.length === candidates.length
          ? 'Static dependencies and opaque inputs retain every candidate.'
          : 'Static dependencies plus opaque filesystem, process and package inputs.',
      files,
      total: candidates.length,
      changed,
      base,
    };
  } catch (error) {
    return full(`Static selection failed: ${message(error)}`);
  }
}

interface Shard {
  index: number;
  count: number;
}

function parseShard(value: string): Shard {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index > count)
    throw new Error(`Invalid shard "${value}"; expected safe positive integers I/N with I <= N.`);
  return { index, count };
}

export interface ShardPlan {
  effective: number;
  execute: boolean;
  report: string;
}

/** Partition the selected files, not specifications: a shard above the file count runs nothing. */
export function planShard(shard: Shard, files: number): ShardPlan {
  const effective = Math.min(shard.count, files);
  const execute = shard.index <= effective;
  return {
    effective,
    execute,
    report:
      `affected-tests: requested shard ${shard.index}/${shard.count}, ` +
      `${files} files, ${effective} effective shards; ` +
      (execute ? `running ${shard.index}/${effective}.` : 'no assigned files.'),
  };
}

/** Refuse a selection that `run-tests.ts` would not find, instead of passing without tests. */
export function preflight(root: string, files: string[]): void {
  const found = new Set(allTestFiles(root));
  const missing = files.filter((file) => !found.has(file));
  if (missing.length)
    throw new Error(
      `Selected tests resolved to no test file of run-tests: ${missing.join(', ')}; refusing a partial run.`,
    );
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const options: SelectionOptions = { root: fileURLToPath(new URL('..', import.meta.url)) };
    let run = false;
    let shard: Shard | undefined;
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--run') run = true;
      else if (arg === '--typescript') options.typescript = true;
      else if (arg === '--documents') options.documents = true;
      else if (
        ['--root', '--base', '--shard'].includes(arg!) &&
        args[i + 1] &&
        !args[i + 1]!.startsWith('--')
      ) {
        const value = args[++i]!;
        if (arg === '--base') options.base = value;
        else if (arg === '--root') options.root = resolve(value);
        else shard = parseShard(value);
      } else throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
    if (shard && !run) throw new Error('--shard requires --run; a JSON plan is not partitioned.');
    const start = performance.now();
    const selection = await selectTests(options);
    const summary =
      `affected-tests: ${selection.files.length}/${selection.total} files (${selection.mode}), ` +
      `${((performance.now() - start) / 1000).toFixed(2)}s selection; ${selection.reason}`;
    console.error(summary);
    if (!run) console.log(JSON.stringify(selection, null, 2));
    else {
      if (process.env.GITHUB_STEP_SUMMARY)
        appendFileSync(
          process.env.GITHUB_STEP_SUMMARY,
          `\n### Unit test selection\n\n${summary}\n`,
        );
      // An empty explicit set is a no-op; run-tests.ts with no file names runs everything.
      if (selection.files.length) {
        const unfiltered = selection.mode === 'full' && !options.typescript && !options.documents;
        const tests = unfiltered ? [] : selection.files;
        let execute = true;
        let effectiveShard: string | undefined;
        if (shard) {
          preflight(options.root, selection.files);
          const plan = planShard(shard, selection.files.length);
          console.error(plan.report);
          if (process.env.GITHUB_STEP_SUMMARY)
            appendFileSync(
              process.env.GITHUB_STEP_SUMMARY,
              `\n### Unit test shard\n\n${plan.report}\n`,
            );
          execute = plan.execute;
          if (execute) effectiveShard = `${shard.index}/${plan.effective}`;
        }
        if (execute) {
          const result = spawnSync(
            process.execPath,
            [
              fileURLToPath(new URL('./run-tests.ts', import.meta.url)),
              ...(effectiveShard ? ['--shard', effectiveShard] : []),
              ...tests,
            ],
            { cwd: options.root, stdio: 'inherit' },
          );
          if (result.error) throw result.error;
          process.exitCode = result.status ?? 1;
        }
      } else if (shard)
        console.error(
          `affected-tests: requested shard ${shard.index}/${shard.count}; no selected tests.`,
        );
    }
  } catch (error) {
    console.error(message(error));
    process.exitCode = 1;
  }
}
