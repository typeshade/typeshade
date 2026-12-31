// A preload of `bun test` that records every program that `compile()` accepts, with its shaders.
//
// `scripts/run-tests.ts` adds it to each `bun test` when `TYPESHADE_TEST_SHADERS` names a folder. It
// wraps the export `compile` of `src/compiler/ts/compile.ts` as the module loads, so the package has
// no hook of its own, and a test that calls `compile()` through any helper is recorded. Each worker
// appends to a file of its own. The groups that run under Node (`NODE` of `scripts/test-groups.ts`)
// are not recorded.
import { afterEach, expect } from 'bun:test';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { CompileOptions, CompileResult } from '../../src/compiler/ts/compile.js';
import { bun } from '../../src/testing/bun-runtime.js';
import { type ProgramRecord, RECORD_DIR, type RecordLine } from './corpus.js';
import { recordingModule } from './recording-module.js';

const dir = process.env[RECORD_DIR];
if (dir === undefined || dir === '') throw new Error(`test shaders: ${RECORD_DIR} names no folder`);
// A test of the test runner starts runs of its own. Their programs are not of this suite.
delete process.env[RECORD_DIR];
mkdirSync(dir, { recursive: true });
const file = join(dir, `${process.pid}-${Date.now().toString(36)}.jsonl`);
const write = (line: RecordLine): void => appendFileSync(file, `${JSON.stringify(line)}\n`);

const testPath = (): string | undefined =>
  (expect as unknown as { getState(): { testPath?: string } }).getState().testPath;
const slash = (path: string): string => path.replaceAll('\\', '/');
const fromRoot = (path: string): string => slash(relative(process.cwd(), path));

const TEST_FRAME = /\(?((?:[A-Za-z]:)?[^\s()]*\.(?:test|spec)\.ts):(\d+):\d+\)?/;

/** The nearest test file on the stack, else the file that runs: a helper may start the call. */
function caller(): { test: string; at: string } {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 60;
  const frame = TEST_FRAME.exec(new Error().stack ?? '');
  Error.stackTraceLimit = limit;
  if (frame !== null) {
    const test = fromRoot(frame[1]!.replace(/^file:\/\//, ''));
    return { test, at: `${test}:${frame[2]!}` };
  }
  const path = testPath();
  const test = path === undefined ? 'an unnamed test file' : fromRoot(path);
  return { test, at: test };
}

const seen = new Set<string>();

function record(source: string, _options: CompileOptions | undefined, r: CompileResult): void {
  if (r.wgsl === undefined || r.diagnostics.some((d) => d.category === 'error')) return;
  const { test, at } = caller();
  const stages = (['vertex', 'fragment'] as const).filter((s) =>
    r.module.funcs.some((f) => f.stage === s),
  );
  const program: ProgramRecord = {
    test,
    at,
    source,
    wgsl: r.wgsl,
    stages,
    ...(r.glsl === undefined ? {} : { vertex: r.glsl.vertex, fragment: r.glsl.fragment }),
    ...(r.glsl?.library === undefined ? {} : { library: r.glsl.library }),
    ...(r.module.externs === undefined ? {} : { hostSymbols: true }),
  };
  const key = createHash('sha1')
    .update([test, program.wgsl, program.vertex, program.fragment, program.library].join('\0'))
    .digest('base64');
  if (seen.has(key)) return;
  seen.add(key);
  write(program);
}

(globalThis as { __recordCompile?: typeof record }).__recordCompile = record;

const ran = new Set<string>();
afterEach(() => {
  const path = testPath();
  if (path === undefined || ran.has(path)) return;
  ran.add(path);
  write({ ran: fromRoot(path) });
});

bun.plugin({
  name: 'typeshade-record-compile',
  setup(build) {
    build.onLoad({ filter: /[\\/]src[\\/]compiler[\\/]ts[\\/]compile\.ts$/ }, async ({ path }) => ({
      contents: recordingModule(await bun.file(path).text()),
      loader: 'ts',
    }));
  },
});
