import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CLASS_CONFIG, type EntryClass } from './entries.js';
import {
  entriesByClass,
  fileKey,
  RATCHETED_OPTIONS,
  SETTINGS,
  type FailingFiles,
  type Setting,
} from './run.js';

const ERROR_LINE = /^(.+?)\(\d+,\d+\): error TS\d+/;
const BARE_ERROR_LINE = /^error TS\d+/;
const OUTPUT_LIMIT_BYTES = 256 * 1024 * 1024;

export function countErrorLines(root: string, output: string): FailingFiles {
  const counts: FailingFiles = {};
  for (const line of output.split(/\r?\n/)) {
    const located = ERROR_LINE.exec(line);
    const key = located
      ? fileKey(root, resolve(root, located[1]!))
      : BARE_ERROR_LINE.test(line)
        ? '(no file)'
        : undefined;
    if (key !== undefined) counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function errorsOf(
  root: string,
  tscBin: string,
  entryClass: EntryClass,
  setting: Setting,
  files: readonly string[],
  configRoot: string = root,
): FailingFiles {
  const cache = join(root, 'node_modules', '.cache');
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, 'typeshade-consumer-gate-'));
  try {
    const config = join(dir, `${entryClass}-${setting}.json`);
    writeFileSync(
      config,
      JSON.stringify({
        extends: join(configRoot, CLASS_CONFIG[entryClass]),
        compilerOptions: Object.fromEntries(
          RATCHETED_OPTIONS.map((option) => [option, option === setting]),
        ),
        files: files.map((file) => resolve(root, file)),
      }),
    );
    const run = spawnSync(
      process.execPath,
      [tscBin, '-p', config, '--noEmit', '--pretty', 'false'],
      { cwd: root, encoding: 'utf8', maxBuffer: OUTPUT_LIMIT_BYTES },
    );
    if (run.error !== undefined) throw run.error;
    const counts = countErrorLines(root, run.stdout);
    if (run.status !== 0 && Object.keys(counts).length === 0)
      throw new Error(
        `${tscBin} exited ${run.status} with no error line:\n${run.stdout}${run.stderr}`,
      );
    return counts;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function measureWithTsc(root: string, tscBin: string): Record<Setting, FailingFiles> {
  const result = Object.fromEntries(
    SETTINGS.map((setting) => [setting, {} as FailingFiles]),
  ) as Record<Setting, FailingFiles>;
  for (const [entryClass, entries] of entriesByClass(root)) {
    for (const setting of SETTINGS) {
      const counts = errorsOf(
        root,
        tscBin,
        entryClass,
        setting,
        entries.map((e) => e.file),
      );
      for (const [file, count] of Object.entries(counts)) {
        const target = result[setting];
        target[file] = Math.max(target[file] ?? 0, count);
      }
    }
  }
  return result;
}
