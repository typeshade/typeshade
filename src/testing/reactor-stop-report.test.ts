import { afterAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const program = (name: string): string =>
  JSON.stringify(join(ROOT, 'src/compiler/ts/program', name));
const scratch: string[] = [];

afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

const clean = `import { expect, it } from 'bun:test';
it('is clean', () => { expect(1).toBe(1); });
`;

const stops = `import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { instantiateWasmSync } from ${JSON.stringify(createRequire(import.meta.url).resolve('typescript/wasm'))};
import { afterEach, expect, it } from 'bun:test';
import { compile } from ${program('../compile.ts')};
import { resetCompilerTransport } from ${program('init-compiler.ts')};
import { REACTOR_OUTPUT } from ${program('reactor-stop.ts')};
import { useReactor } from ${program('wasm-reactor.ts')};
afterEach(() => resetCompilerTransport());
it('stops the reactor', () => {
  const wasm = createRequire(${program('wasm-reactor.ts')}).resolve('@typescript/typescript-wasip1-wasm/lib/tsc.wasm');
  const module = new WebAssembly.Module(readFileSync(wasm));
  const { exports } = instantiateWasmSync(module, REACTOR_OUTPUT);
  let armed = false;
  resetCompilerTransport();
  useReactor(module, { exports: { ...exports, receive_message: () => {
    if (!armed) return exports.receive_message();
    REACTOR_OUTPUT.stderr('fatal error: a test stop');
    throw new Error('the call failed', { cause: new Error('exited with code 2') });
  } } });
  armed = true;
  expect(compile('"use typeshade";').diagnostics).toEqual([]);
});
it('goes on', () => { expect(compile('"use typeshade";').diagnostics).toEqual([]); });
`;

function runInOneWorker(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'reactor-stop-report-'));
  scratch.push(dir);
  const paths = Object.entries(files).map(([name, source]) => {
    const path = join(dir, name);
    writeFileSync(path, source);
    return path;
  });
  const list = join(dir, 'files.txt');
  writeFileSync(list, `${paths.join('\n')}\n`);
  const result = spawnSync(
    process.execPath,
    ['test', '--parallel=1', '--no-isolate', `--files-from=${list}`],
    { cwd: ROOT, encoding: 'utf8', env: { ...process.env, BUN_OPTIONS: '', NODE_OPTIONS: '' } },
  );
  return `${result.stdout}${result.stderr}`;
}

describe('the report of a TypeScript wasm reactor that stops in a test', () => {
  it('names the inner error, the output of the reactor and the files of the worker, once', () => {
    const output = runInOneWorker({ 'a-clean.test.ts': clean, 'b-stops.test.ts': stops });
    expect(output).toContain('(fail) stops the reactor');
    expect(output).toMatch(/\b2 pass\b[\s\S]*\b1 fail\b/);
    expect(
      output.match(/The TypeScript wasm reactor stopped in .*b-stops\.test\.ts/g),
    ).toHaveLength(1);
    expect(output).toMatch(/the call failed[\s\S]*caused by Error: exited with code 2/);
    expect(output).toContain('The output of the reactor: \nfatal error: a test stop');
    expect(output).toMatch(/in order:\n.*a-clean\.test\.ts\n.*b-stops\.test\.ts/);
  });

  it('says nothing where no reactor stops', () => {
    expect(runInOneWorker({ 'a-clean.test.ts': clean })).not.toContain('wasm reactor stopped');
  });
});
