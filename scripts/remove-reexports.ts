// `bun run reexports:remove -- --dir <dir> [--facades] [--dry-run] [--json]`: series S13 of
// docs/structure-refactoring-plan.md. Removes the named re-exports of the ordinary modules of one
// directory and points every importer at the module the re-export named (plan in
// scripts/remove-reexports/plan.ts). Package entries, index.ts files, modules re-exported with
// `export *` and modules whose path a string names are left, with the reason. A facade (a file of
// re-exports only) is left too unless `--facades` is given; a file that keeps only comments is
// reported, so that a tag in it (`Implements:`) is moved before the file is deleted. A module stays
// when removing it would make a file that imports through it grow past its line ceiling (the
// baseline of scripts/file-size-policy.ts, or the limit; a test file has none): that file's slice
// comes first.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as prettier from 'prettier';
import { ts } from '../src/compiler/ts/api/index.js';
import {
  SIZE_BASELINE_PATH,
  lineCount,
  lineLimitOf,
  readSizeBaseline,
} from './file-size-policy.js';
import { planReexportRemoval, type ReexportPlan } from './remove-reexports/plan.js';

const USAGE =
  'Usage: bun scripts/remove-reexports.ts --dir <dir> [--facades] [--dry-run] [--json] [--repo <path>]';

export async function runCli(args: readonly string[], cwd: string): Promise<number> {
  const at = (flag: string): string | undefined => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const dir = at('--dir');
  if (dir === undefined) {
    console.error(USAGE);
    return 2;
  }
  const root = at('--repo') ?? cwd;
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.ts'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((f) => f !== '' && !f.endsWith('.d.ts') && !f.startsWith('dist/'));
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { exports: unknown };
  const entries = new Set(
    (JSON.stringify(pkg.exports).match(/\.\/src\/[^"]+\.ts/g) ?? []).map((s) => s.slice(2)),
  );
  const config = ts.getParsedCommandLineOfConfigFile(
    join(root, 'tsconfig.json'),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  );
  const ceilings = existsSync(join(root, SIZE_BASELINE_PATH)) ? readSizeBaseline(root) : {};
  const keep = new Map<string, string>();
  let plan: ReexportPlan;
  const formatted = new Map<string, string>();
  for (;;) {
    plan = planReexportRemoval({
      root,
      files,
      dir,
      entries,
      options: config?.options ?? {},
      facades: args.includes('--facades'),
      keep,
    });
    formatted.clear();
    for (const [f, text] of plan.writes) {
      const full = join(root, f);
      const before = readFileSync(full, 'utf8');
      const options = (await prettier.resolveConfig(full)) ?? {};
      const out = await prettier.format(text, { ...options, filepath: full });
      formatted.set(f, before.includes('\r\n') ? out.replace(/\r?\n/g, '\r\n') : out);
    }
    const kept = keep.size;
    for (const [f, text] of formatted) {
      const ceiling = ceilings[f] ?? lineLimitOf(f);
      const lines = lineCount(text);
      if (lines <= ceiling || lines <= lineCount(readFileSync(join(root, f), 'utf8'))) continue;
      for (const r of plan.removed)
        if (r.importers.includes(f) && !keep.has(r.file))
          keep.set(
            r.file,
            `${f} would grow to ${lines} lines, past ${ceiling}; its slice comes first`,
          );
    }
    if (keep.size === kept) break;
  }
  if (args.includes('--json'))
    console.log(JSON.stringify({ ...plan, writes: [...plan.writes.keys()] }, null, 2));
  else {
    for (const s of plan.skipped) console.log(`left  ${s.file}: ${s.reason}`);
    for (const r of plan.removed)
      console.log(
        `gone  ${r.file} ${r.name} (${r.importers.length === 0 ? 'no importer' : r.importers.join(', ')})`,
      );
    for (const f of plan.emptied)
      console.log(`empty ${f}: only comments remain; move them, then delete the file`);
    console.log(
      `${plan.removed.length} re-exports removed, ${plan.writes.size} files changed, ${plan.skipped.length} modules left`,
    );
  }
  if (args.includes('--dry-run')) return 0;
  for (const [f, text] of formatted) writeFileSync(join(root, f), text);
  return 0;
}

if (import.meta.main) process.exit(await runCli(process.argv.slice(2), process.cwd()));
