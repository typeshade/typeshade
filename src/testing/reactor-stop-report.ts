import { afterEach, expect } from 'bun:test';
import { relative } from 'node:path';

const files: string[] = [];
const reported = new WeakSet<object>();

function chainOf(error: unknown): string {
  const lines: string[] = [];
  for (let at = error; at !== undefined; at = at instanceof Error ? at.cause : undefined) {
    lines.push(at instanceof Error ? (at.stack ?? `${at.name}: ${at.message}`) : String(at));
  }
  return lines.join('\ncaused by ');
}

afterEach(async () => {
  const path = (expect as unknown as { getState(): { testPath?: string } }).getState().testPath;
  const file = path === undefined ? 'an unnamed test file' : relative(process.cwd(), path);
  if (files.at(-1) !== file) files.push(file);
  const { lastReactorStops } = await import('../compiler/ts/program/reactor-stop.js');
  for (const stop of lastReactorStops()) {
    if (reported.has(stop)) continue;
    reported.add(stop);
    console.error(
      [
        `The TypeScript wasm reactor stopped in ${file}.`,
        chainOf(stop.error),
        `The output of the reactor: ${stop.output === '' ? 'none' : `\n${stop.output}`}`,
        `The test files of this worker, in order:\n${files.join('\n')}`,
      ].join('\n'),
    );
  }
});
