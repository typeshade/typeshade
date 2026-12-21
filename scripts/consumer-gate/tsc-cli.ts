import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CLASS_CONFIG } from './entries.js';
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

export function measureWithTsc(root: string, tscBin: string): Record<Setting, FailingFiles> {
  const result = Object.fromEntries(
    SETTINGS.map((setting) => [setting, {} as FailingFiles]),
  ) as Record<Setting, FailingFiles>;
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-consumer-gate-'));
  try {
    for (const [entryClass, entries] of entriesByClass(root)) {
      for (const setting of SETTINGS) {
        const config = join(dir, `${entryClass}-${setting}.json`);
        writeFileSync(
          config,
          JSON.stringify({
            extends: join(root, CLASS_CONFIG[entryClass]),
            compilerOptions: Object.fromEntries(
              RATCHETED_OPTIONS.map((option) => [option, option === setting]),
            ),
            files: entries.map((entry) => resolve(root, entry.file)),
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
        for (const [file, count] of Object.entries(counts)) {
          const target = result[setting];
          target[file] = Math.max(target[file] ?? 0, count);
        }
      }
    }
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
