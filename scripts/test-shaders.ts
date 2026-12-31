// The test shader gate: every shader that the test suite makes `compile()` emit, given to Tint and
// to a WebGL2 driver (Rule 13.3).
//
// Usage: bun run gate:test-shaders [--from DIR] [--json FILE] [test files...]
//
// With no `--from` it first runs the test files (the whole suite, or the ones named) with
// `TYPESHADE_TEST_SHADERS` set to a new folder, and judges what they recorded. CI records in the unit
// shards and gives the folder with `--from`.
//
// WHAT IT PROVES. `scripts/compile-gate.ts` judges the examples and programs chosen by hand. A unit
// test compares the emitted text with a text that a person wrote, so an invalid text passes when the
// person wrote the same mistake (`@location(0) n: i32` with no `flat`, #3571). Here Chromium reads
// each distinct text: `createShaderModule` for the WGSL, `compileShader` of each authored stage for
// the GLSL and `linkProgram` when a module has both. A module with no entry is judged as the
// `glsl.library` text inside a host program (change 0176).
//
// WHAT IT DOES NOT PROVE. A shape that no test compiles, a value, a rule that WebGPU reads at
// pipeline creation, the passes of a compute entry on WebGL2, a driver of a GPU. A program whose host
// supplies a symbol is left out, and so is a text that enables a feature this adapter does not have.
// Both are counted in the log.
//
// WHY IT CANNOT BE VACUOUSLY GREEN (AGENTS.md#gate-discipline). A planted text of each kind goes
// through the same page, and each must be refused. The recorder's records must hold a program for
// `FLOOR.share` of the test files that ran and call `compile()`, and a run of the whole suite must
// hold `FLOOR.wgsl` and `FLOOR.glsl` distinct texts. A refusal that is known is listed in
// `scripts/test-shaders/known.ts`, and an entry that covers no refusal fails.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { gateBrowserSettings, withGateBrowser } from './gate-browser.js';
import {
  callsCompile,
  readRecords,
  RECORD_DIR,
  type Shader,
  shadersOf,
} from './test-shaders/corpus.js';
import { expectedOf, type Floor, judge, quiet, type ShaderVerdict } from './test-shaders/judge.js';
import { KNOWN } from './test-shaders/known.js';
import { judgeInPage, openJudgeInPage } from './test-shaders/page.js';
import { NODE } from './test-groups.js';
import { testFiles } from './test-inventory.js';

const ROOT = process.cwd();
const BATCH = 200;
/** A run that holds this share of the test files is a run of the whole suite. */
const WHOLE = 0.95;
/** Measured on 2026-12-31: 22,694 WGSL and 18,430 GLSL texts from the whole suite. */
const FLOOR: Floor = { share: 0.9, wgsl: 20_000, glsl: 16_000 };

const PLANTED: readonly Omit<Shader, 'from'>[] = [
  {
    kind: 'wgsl',
    code: '@fragment\nfn fs(@location(0) n: i32) -> @location(0) vec4<f32> {\n  return vec4<f32>(f32(n));\n}\n',
  },
  {
    kind: 'glsl',
    fragment:
      '#version 300 es\nprecision highp float;\nin int n;\nout vec4 c;\nvoid main() { c = vec4(n); }\n',
  },
  {
    kind: 'glsl',
    vertex:
      '#version 300 es\nout vec2 v;\nvoid main() { v = vec2(0.0); gl_Position = vec4(0.0); }\n',
    fragment:
      '#version 300 es\nprecision highp float;\nin vec3 v;\nout vec4 c;\nvoid main() { c = vec4(v, 1.0); }\n',
  },
];

async function judgeAll(shaders: readonly Omit<Shader, 'from'>[]): Promise<ShaderVerdict[]> {
  const server = createServer((_, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end('<!doctype html><title>typeshade test shader gate</title>');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const settings = gateBrowserSettings(process.env);
  const browser = await chromium.launch(settings.launch).catch((error: unknown) => {
    server.close();
    throw error;
  });
  return withGateBrowser(
    browser,
    () => void server.close(),
    async () => {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      console.log(`test shader gate: ${await page.evaluate(openJudgeInPage)}`);
      const verdicts: ShaderVerdict[] = [];
      for (let at = 0; at < shaders.length; at += BATCH)
        verdicts.push(
          ...(await page.evaluate(
            judgeInPage,
            shaders
              .slice(at, at + BATCH)
              .map(({ code, vertex, fragment }) => ({ code, vertex, fragment })),
          )),
        );
      return verdicts;
    },
  );
}

function collect(files: readonly string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'test-shaders-'));
  const run = spawnSync('bun', ['scripts/run-tests.ts', ...files], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, [RECORD_DIR]: dir },
  });
  if (run.status !== 0) throw new Error(`the tests failed, so their shaders are not judged`);
  return dir;
}

const total = (counts: ReadonlyMap<string, number>): number =>
  [...counts.values()].reduce((sum, n) => sum + n, 0);

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { from: { type: 'string' }, json: { type: 'string' } },
  });
  const corpus = readRecords(values.from ?? collect(positionals));
  const { shaders, hostSymbols } = shadersOf(corpus.programs);
  const inventory = testFiles(ROOT).filter((f) => !NODE.includes(f));
  const whole = corpus.ran.size >= WHOLE * inventory.length;
  const expected = expectedOf(
    corpus,
    [...corpus.ran].filter(
      (f) => existsSync(join(ROOT, f)) && callsCompile(readFileSync(join(ROOT, f), 'utf8')),
    ),
  );
  const wgsl = shaders.filter((s) => s.kind === 'wgsl').length;
  console.log(
    `test shader gate: ${corpus.programs.length} programs of ${corpus.ran.size} test files ` +
      `(${whole ? 'the whole suite' : `a selection of ${inventory.length}`}), ` +
      `${wgsl} distinct WGSL and ${shaders.length - wgsl} distinct GLSL texts. ` +
      `${expected.files - expected.silent.length} of ${expected.files} files that call compile() gave a program`,
  );
  const start = performance.now();
  const answers = await judgeAll([...PLANTED, ...shaders]);
  const seconds = ((performance.now() - start) / 1000).toFixed(0);
  const planted = answers.slice(0, PLANTED.length);
  const verdicts = answers.slice(PLANTED.length);
  const result = judge(corpus, shaders, verdicts, KNOWN);
  const failures = [
    ...planted.flatMap((v, at) =>
      v.errors.length > 0 ? [] : [`FAIL instrument: planted text ${at + 1} was accepted`],
    ),
    ...quiet(corpus, shaders, expected, whole, FLOOR),
    ...result.failures,
  ];
  if (values.json !== undefined)
    writeFileSync(
      values.json,
      JSON.stringify(
        shaders.flatMap((s, at) =>
          verdicts[at]!.errors.length === 0 ? [] : [{ ...s, errors: verdicts[at]!.errors }],
        ),
      ),
    );
  for (const failure of failures) console.error(failure);
  for (const [reason, n] of result.known) console.log(`known: ${n} for ${reason}`);
  console.log(
    `test shader gate: ${result.accepted} accepted in ${seconds} s, ${total(result.known)} known refusals, ` +
      `${hostSymbols} programs left out for a symbol of the host, ` +
      `${[...result.unsupported].map(([what, n]) => `${n} for "${what}"`).join(', ') || 'none'} ` +
      `left out for a feature this adapter does not have · failures: ${failures.length}`,
  );
  return failures.length === 0 ? 0 : 1;
}

process.exitCode = await main();
