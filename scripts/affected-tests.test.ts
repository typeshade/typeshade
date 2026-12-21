// Prove that selecting a smaller suite still catches defects outside the static import graph.
// Document plans use the local API; CLI probes still execute their real child processes.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CONTROL_FILES, fingerprint } from './doc-test-selection.js';
import { planShard, preflight, selectTests } from './affected-tests.js';

const repository = resolve(import.meta.dirname, '..');
const selector = join(repository, 'scripts/affected-tests.ts');
const bun = process.execPath;
const roots: string[] = [];
const gitContext = ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE'] as const;
const env = { ...process.env };
for (const key of gitContext) delete env[key];

interface Selection {
  mode: 'full' | 'affected';
  reason: string;
  files: string[];
  total: number;
  changed: string[];
}

interface FixtureSelectionOptions {
  base?: string;
  typescript?: boolean;
  documents?: boolean;
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'typeshade affected tests '));
  roots.push(root);
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: 'pipe' }).trim();
  git('init', '--quiet', '--initial-branch=main');
  git('config', 'user.name', 'Affected test fixture');
  git('config', 'user.email', 'affected@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.hooksPath', join(root, 'no-hooks'));
  symlinkSync(join(repository, 'node_modules'), join(root, 'node_modules'), 'junction');
  write('.gitignore', '/node_modules\n.cache\n*.receipt\n');
  write('package.json', '{"type":"module","private":true}\n');
  for (const [file, text] of Object.entries(files)) write(file, text);
  const commit = () => {
    git('add', '.');
    git('commit', '--quiet', '-m', 'fixture revision');
    return git('rev-parse', 'HEAD');
  };
  const base = commit();
  const run = (command: string, args: string[], overrides: NodeJS.ProcessEnv = {}) =>
    spawnSync(command, args, {
      cwd: root,
      env: { ...env, ...overrides },
      encoding: 'utf8',
      timeout: 60_000,
      maxBuffer: 4 << 20,
    });
  const request = (options: FixtureSelectionOptions = { base }) =>
    run(bun, [
      '-e',
      `import { selectTests } from ${JSON.stringify(pathToFileURL(selector).href)};
const result = await selectTests(${JSON.stringify({ root, ...options })});
console.log('SELECTION ' + JSON.stringify(result));`,
    ]);
  const select = (options: FixtureSelectionOptions = { base }) => {
    const result = request(options);
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    const line = result.stdout.split('\n').find((value) => value.startsWith('SELECTION '));
    expect(line, result.stdout).toBeDefined();
    return JSON.parse(line!.slice('SELECTION '.length)) as Selection;
  };
  const runSelected = (overrides: NodeJS.ProcessEnv = {}) =>
    run(bun, [selector, '--root', root, '--base', base, '--run'], overrides);
  return { root, base, write, git, commit, request, select, run, runSelected };
}

function runShard(
  f: Pick<ReturnType<typeof fixture>, 'root' | 'run'>,
  shard: string,
  args: string[] = [],
  overrides: NodeJS.ProcessEnv = {},
) {
  return f.run(bun, [selector, '--root', f.root, '--run', '--shard', shard, ...args], overrides);
}

const receipts = (output: string) =>
  [...output.matchAll(/^SHARD_RECEIPT ([a-z0-9-]+)$/gm)].map((match) => match[1]!);

const unrelated = `import { expect, it } from 'bun:test';
it('unrelated', () => expect(1).toBe(1));\n`;

const receiptTest = (name: string) => `import { it } from 'bun:test';
it('receipt', () => console.log('SHARD_RECEIPT ${name}'));\n`;

const documentReader = 'src/document reader with spaces.test.ts';
const unregisteredReader = 'src/unregistered.test.ts';
const documentFiles = [documentReader, unregisteredReader];
const allDocumentFixtureFiles = [
  documentReader,
  'src/unrelated.test.ts',
  unregisteredReader,
].sort();

function documentFixture(
  files: Record<string, string> = {},
  inputs = ['docs/input with spaces.md'],
  includeUnregistered = true,
) {
  const controls = Object.fromEntries(
    CONTROL_FILES.filter((file) => file !== 'package.json').map((file) => [
      file,
      file.endsWith('.ts') ? 'export {};\n' : file.endsWith('.toml') ? '' : '{}\n',
    ]),
  );
  const reader = (path: string) => `import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
it('document input', () => expect(readFileSync(${JSON.stringify(path)}, 'utf8').trim()).toBe('valid'));\n`;
  const f = fixture({
    ...controls,
    [documentReader]: reader('docs/input with spaces.md'),
    ...(includeUnregistered ? { [unregisteredReader]: reader('notes/other.md') } : {}),
    'src/unrelated.test.ts': unrelated,
    'docs/input with spaces.md': 'valid\n',
    'notes/other.md': 'valid\n',
    ...files,
  });
  f.write(
    'scripts/doc-test-inputs.json',
    JSON.stringify([
      { test: documentReader, inputs, fingerprint: fingerprint(f.root, documentReader, inputs) },
    ]),
  );
  const base = f.commit();
  const select = async (
    options: Omit<FixtureSelectionOptions, 'documents' | 'typescript'> = {},
  ) => {
    // The child helper strips the Git context, which the caller may have, without changing this worker.
    if (gitContext.some((key) => process.env[key] !== undefined))
      return f.select({ base, documents: true, ...options });
    return selectTests({ root: f.root, base, documents: true, ...options });
  };
  const runDocuments = (withBase = true) =>
    f.run(bun, [
      selector,
      '--root',
      f.root,
      '--documents',
      ...(withBase ? ['--base', base] : []),
      '--run',
    ]);
  return { ...f, base, select, runDocuments };
}

describe('affected test selection', () => {
  it('finds a conditional literal import that the last complete run never loaded', () => {
    const f = fixture({
      'src/optional.ts': 'export const value = 1;\n',
      'src/conditional path.test.ts': `import { expect, it } from 'bun:test';
it('optional branch', async () => {
  if (process.env.USE_OPTIONAL === '1') expect((await import('./optional.js')).value).toBe(1);
});\n`,
      'src/unrelated.test.ts': unrelated,
    });
    const baseline = f.run(bun, ['test'], { USE_OPTIONAL: '0' });
    expect(baseline.status, baseline.stderr).toBe(0);
    f.write('src/optional.ts', 'export const value = 2;\n');
    f.commit();
    const selected = f.select();
    expect(selected.mode).toBe('affected');
    expect(selected.files).toEqual(['src/conditional path.test.ts']);
    const result = f.runSelected({ USE_OPTIONAL: '1' });
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain('Received: 2');
  });

  it('selects a newly added test without requiring dependency records', () => {
    const f = fixture({
      'src/value.ts': 'export const value = 1;\n',
      'src/unrelated.test.ts': unrelated,
    });
    f.write(
      'src/new.test.ts',
      `import { expect, it } from 'bun:test'; import { value } from './value.js';
it('new', () => expect(value).toBe(1));\n`,
    );
    f.commit();
    expect(f.select().files).toEqual(['src/new.test.ts']);
  });

  it('keeps a filesystem reader when the changed input is not an imported module', () => {
    const f = fixture({
      'src/payload.ts': 'export const value = 1;\n',
      'src/reader.test.ts': `import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
it('file input', () => expect(readFileSync('src/payload.ts', 'utf8')).toContain('value = 1'));\n`,
      'src/unrelated.test.ts': unrelated,
    });
    f.write('src/payload.ts', 'export const value = 2;\n');
    f.commit();
    expect(f.select().files).toEqual(['src/reader.test.ts']);
    const result = f.runSelected();
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain('value = 1');
  });

  it.each(['delete', 'rename'])('runs the full scope for a %s', (operation) => {
    const f = fixture({
      'src/value.ts': 'export const value = 1;\n',
      'src/uses-value.test.ts': `import { value } from './value.js';
import { expect, it } from 'bun:test'; it('value', () => expect(value).toBe(1));\n`,
      'src/unrelated.test.ts': unrelated,
    });
    if (operation === 'delete') rmSync(join(f.root, 'src/value.ts'));
    else renameSync(join(f.root, 'src/value.ts'), join(f.root, 'src/renamed.ts'));
    f.commit();
    const selected = f.select();
    expect(selected.mode).toBe('full');
    expect(selected.files).toEqual(['src/unrelated.test.ts', 'src/uses-value.test.ts']);
  });

  it.each(['bun.lock', 'bunfig.toml', 'src/shader.shade.ts', 'unknown.txt'])(
    'runs the full scope for an unproven input: %s',
    (path) => {
      const f = fixture({ 'src/one.test.ts': unrelated, 'src/two.test.ts': unrelated });
      f.write(path, '# changed\n');
      f.commit();
      const selected = f.select();
      expect(selected.mode).toBe('full');
      expect(selected.files).toHaveLength(2);
    },
  );

  it('uses the full scope without a base, with a missing base, or with uncommitted edits', () => {
    const f = fixture({
      'src/value.ts': 'export const value = 1;\n',
      'src/one.test.ts': unrelated,
      'src/two.test.ts': unrelated,
    });
    expect(f.select({}).mode).toBe('full');
    expect(f.select({ base: 'refs/heads/missing-fixture-base' }).mode).toBe('full');
    f.write('src/value.ts', 'export const value = 2;\n');
    expect(f.select().mode).toBe('full');
  });

  it('does not turn an empty selection into an unfiltered run', () => {
    const f = fixture({
      'src/unobserved.ts': 'export const value = 1;\n',
      'src/must-not-run.test.ts': `throw new Error('unrelated test must not execute');\n`,
    });
    f.write('src/unobserved.ts', 'export const value = 2;\n');
    f.commit();
    const selected = f.select();
    expect(selected.mode).toBe('affected');
    expect(selected.files).toEqual([]);
    const result = f.runSelected();
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout + result.stderr).not.toContain('unrelated test must not execute');
    const shard = runShard(f, '1/3', ['--base', f.base]);
    expect(shard.error, shard.stderr).toBeUndefined();
    expect(shard.status, shard.stdout + shard.stderr).toBe(0);
    expect(shard.stderr).toContain('no selected tests');
    expect(shard.stdout + shard.stderr).not.toContain('unrelated test must not execute');
  });

  it('fails back to the full scope when the static selection cannot read the setup configuration', () => {
    const f = fixture({
      'src/value.ts': 'export const value = 1;\n',
      'src/one.test.ts': unrelated,
      'src/two.test.ts': unrelated,
      'bunfig.toml': '[test]\npreload = 5\n',
    });
    f.write('src/value.ts', 'export const value = 2;\n');
    f.commit();
    const selected = f.select();
    expect(selected.mode).toBe('full');
    expect(selected.files).toHaveLength(2);
    expect(selected.reason).toMatch(/config|selection|static|failed|error/i);
  });

  it('limits a TypeScript leg to its existing candidate scope', () => {
    const f = fixture({
      'src/value.ts': 'export const value = 1;\n',
      'src/compiler.test.ts': `import ts from 'typescript';
import { expect, it } from 'bun:test';
it('parser', () => expect(ts.ScriptTarget.Latest).toBeDefined());\n`,
      'src/ordinary.test.ts': "throw new Error('non-TypeScript test must not execute');\n",
    });
    f.write('src/value.ts', 'export const value = 2;\n');
    f.commit();
    const selected = f.select({ base: f.base, typescript: true });
    expect(selected.files).toEqual(['src/compiler.test.ts']);
    const result = f.run(bun, [selector, '--root', f.root, '--typescript', '--run']);
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout + result.stderr).not.toContain('non-TypeScript test must not execute');
  });

  it.each(['bunfig preload', 'preload dependency', 'group preload', 'preload that reads a file'])(
    'retains every test when a setup file changes: %s',
    (kind) => {
      const setupFile =
        kind === 'group preload' ? 'src/core/testing/no-inlining.ts' : 'src/setup.ts';
      const changedFile = kind === 'preload dependency' ? 'src/setup-input.ts' : setupFile;
      const setupSource =
        kind === 'preload dependency'
          ? "import { input } from './setup-input.js';\nglobalThis.fixtureInput = input;\n"
          : kind === 'preload that reads a file'
            ? "import { readFileSync } from 'node:fs';\nglobalThis.fixtureInput = readFileSync('src/payload.ts', 'utf8');\n"
            : 'export {};\n';
      const f = fixture({
        'bunfig.toml': '[test]\npreload = ["./src/setup.ts"]\n',
        'src/setup.ts': setupSource,
        'src/setup-input.ts': 'export const input = 1;\n',
        'src/core/testing/no-inlining.ts': 'export {};\n',
        'src/payload.ts': 'export const value = 1;\n',
        'src/one.test.ts': unrelated,
        'src/two.test.ts': unrelated,
      });
      f.write(
        kind === 'preload that reads a file' ? 'src/payload.ts' : changedFile,
        kind === 'preload that reads a file'
          ? 'export const value = 2;\n'
          : `${kind === 'preload dependency' ? 'export const input = 2;' : 'export {};\nexport const changed = 1;'}\n`,
      );
      f.commit();
      const selected = f.select();
      expect(selected.mode).toBe('full');
      expect(selected.files).toEqual(['src/one.test.ts', 'src/two.test.ts']);
    },
  );

  it('keeps narrowing when the changed module is outside every setup file', () => {
    const f = fixture({
      'bunfig.toml': '[test]\npreload = ["./src/setup.ts"]\n',
      'src/setup.ts': 'export {};\n',
      'src/value.ts': 'export const value = 1;\n',
      'src/uses-value.test.ts': `import { value } from './value.js';
import { expect, it } from 'bun:test'; it('value', () => expect(value).toBe(1));\n`,
      'src/unrelated.test.ts': unrelated,
    });
    f.write('src/value.ts', 'export const value = 1; export const extra = 2;\n');
    f.commit();
    expect(f.select().files).toEqual(['src/uses-value.test.ts']);
  });

  it('keeps every test when a setup file reads the changed input outside the import graph', () => {
    const reader = `import { expect, it } from 'bun:test';
it('setup input', () => expect(globalThis.fixtureInput).toContain('value = 1'));\n`;
    const f = fixture({
      'bunfig.toml': '[test]\npreload = ["./src/setup.ts"]\n',
      'src/payload.ts': 'export const value = 1;\n',
      'src/setup.ts': `import { readFileSync } from 'node:fs';
globalThis.fixtureInput = readFileSync('src/payload.ts', 'utf8');\n`,
      'src/one.test.ts': reader,
      'src/two.test.ts': reader,
    });
    f.write('src/payload.ts', 'export const value = 2;\n');
    f.commit();
    const selected = f.select();
    expect(selected.mode).toBe('full');
    expect(selected.files).toEqual(['src/one.test.ts', 'src/two.test.ts']);
    const result = f.runSelected();
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toContain('value = 1');
  });
});

describe('affected test execution shards', () => {
  it.each(['full', 'affected'])(
    'executes every file in a %s selection exactly once across shards',
    (mode) => {
      const source = (name: string) => `import { expect, it } from 'bun:test';
import { value } from './value.js';
it('value', () => { expect(value).toBe(2); console.log('SHARD_RECEIPT ${name}'); });\n`;
      const f = fixture({
        'src/value.ts': `export const value = ${mode === 'full' ? 2 : 1};\n`,
        'src/left.test.ts': source('left'),
        'src/right path.test.ts': source('right'),
        'src/unrelated.test.ts': receiptTest('unrelated'),
      });
      if (mode === 'affected') {
        f.write('src/value.ts', 'export const value = 2;\n');
        f.commit();
      }
      const seen: string[] = [];
      for (const index of [1, 2]) {
        const result = runShard(f, `${index}/2`, mode === 'affected' ? ['--base', f.base] : []);
        expect(result.error, result.stderr).toBeUndefined();
        expect(result.status, result.stdout + result.stderr).toBe(0);
        expect(result.stderr).toContain(`running ${index}/2`);
        expect(
          receipts(result.stdout + result.stderr).length,
          result.stdout + result.stderr,
        ).toBeGreaterThan(0);
        seen.push(...receipts(result.stdout + result.stderr));
      }
      expect(seen.sort()).toEqual(
        mode === 'full' ? ['left', 'right', 'unrelated'] : ['left', 'right'],
      );
    },
  );

  it.each([
    { files: 2, shards: 3 },
    { files: 5, shards: 3 },
    { files: 1, shards: 4 },
    { files: 6, shards: 6 },
  ])(
    'covers each of $files files exactly once in $shards requested shards and leaves only surplus shards empty',
    ({ files, shards }) => {
      const names = Array.from({ length: files }, (_, index) => `case-${index}`);
      const f = fixture(
        Object.fromEntries(
          names.map((name, index) => [
            `src/${index % 2 ? 'nested dir/' : ''}${name}.test.ts`,
            receiptTest(name),
          ]),
        ),
      );
      const effective = Math.min(files, shards);
      const seen: string[] = [];
      for (let index = 1; index <= shards; index++) {
        const result = runShard(f, `${index}/${shards}`);
        const output = result.stdout + result.stderr;
        expect(result.error, result.stderr).toBeUndefined();
        expect(result.status, output).toBe(0);
        expect(result.stderr).toContain(`${files} files, ${effective} effective shards`);
        if (index > effective) {
          expect(result.stderr).toContain('no assigned files');
          expect(receipts(output)).toEqual([]);
        } else {
          expect(result.stderr).toContain(`running ${index}/${effective}`);
          expect(receipts(output).length, output).toBeGreaterThan(0);
        }
        seen.push(...receipts(output));
      }
      expect(seen.sort()).toEqual(names.sort());
    },
  );

  it('plans a shard from the file count with the same report for every case', () => {
    expect(planShard({ index: 1, count: 3 }, 2)).toMatchObject({ effective: 2, execute: true });
    expect(planShard({ index: 3, count: 3 }, 2)).toMatchObject({ effective: 2, execute: false });
    expect(planShard({ index: 2, count: 2 }, 9)).toMatchObject({ effective: 2, execute: true });
    expect(planShard({ index: 4, count: 4 }, 1).report).toBe(
      'affected-tests: requested shard 4/4, 1 files, 1 effective shards; no assigned files.',
    );
  });

  it.each(['typescript', 'documents'])(
    'partitions only the %s candidates when the requested count exceeds their size',
    (scope) => {
      const f = fixture({
        'docs/input.md': 'valid\n',
        'src/selected.test.ts': `import { expect, it } from 'bun:test';
${scope === 'typescript' ? "import ts from 'typescript';" : "import { readFileSync } from 'node:fs';"}
it('selected input', () => {
  ${scope === 'typescript' ? 'expect(ts.ScriptTarget.Latest).toBeDefined();' : "expect(readFileSync('docs/input.md', 'utf8').trim()).toBe('valid');"}
  console.log('SHARD_RECEIPT selected');
});\n`,
        'src/unrelated.test.ts': "throw new Error('unselected test must not execute');\n",
      });
      const seen: string[] = [];
      for (const index of [1, 2]) {
        const result = runShard(f, `${index}/2`, [`--${scope}`]);
        expect(result.error, result.stderr).toBeUndefined();
        expect(result.status, result.stdout + result.stderr).toBe(0);
        expect(result.stderr).toContain('1 files, 1 effective shards');
        expect(result.stdout + result.stderr).not.toContain('unselected test must not execute');
        seen.push(...receipts(result.stdout + result.stderr));
      }
      expect(seen).toEqual(['selected']);
    },
  );

  it('rejects invalid shard coordinates and requires execution rather than a JSON plan', () => {
    const f = fixture({ 'src/one.test.ts': unrelated });
    for (const shard of [
      '0/2',
      '1/0',
      '3/2',
      '-1/2',
      '1.5/2',
      '1/x',
      '1/2/3',
      '1/9007199254740992',
    ]) {
      const result = runShard(f, shard);
      expect(result.error, result.stderr).toBeUndefined();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Invalid shard');
    }
    const plan = f.run(bun, [selector, '--root', f.root, '--shard', '1/2']);
    expect(plan.error, plan.stderr).toBeUndefined();
    expect(plan.status).not.toBe(0);
    expect(plan.stderr).toContain('--shard requires --run');
  });

  it('rejects the removed --config option as an unknown argument', () => {
    const f = fixture({ 'src/one.test.ts': unrelated });
    const result = f.run(bun, [selector, '--root', f.root, '--config', 'vitest.config.ts']);
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Unknown or incomplete argument: --config');
  });

  it('propagates a test failure from the effective shard', () => {
    const f = fixture({
      'src/fault.test.ts': `import { expect, it } from 'bun:test';
it('planted shard fault', () => expect(1).toBe(2));\n`,
    });
    const result = runShard(f, '1/3');
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('running 1/1');
    expect(result.stdout + result.stderr).toContain('Expected: 2');
  });

  it.each([
    ['collection error', "throw new Error('planted collection fault');"],
    [
      'failing after-all hook',
      `import { afterAll, it } from 'bun:test';
it('passes', () => {});
afterAll(() => { throw new Error('planted hook fault'); });`,
    ],
    [
      'unhandled rejection',
      `import { it } from 'bun:test';
it('rejection', async () => {
  void Promise.reject(new Error('planted rejection fault'));
  await new Promise(resolve => setTimeout(resolve, 20));
});`,
    ],
  ])('fails the shard on a %s', (_failure, source) => {
    const f = fixture({ 'src/fault.test.ts': source });
    const result = runShard(f, '1/1');
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(1);
  });

  it('propagates a failure of the test runner itself after the preflight succeeds', () => {
    const f = fixture({ 'src/one.test.ts': unrelated });
    f.write('bunfig.toml', '[test]\npreload = ["./src/missing-setup.ts"]\n');
    const result = runShard(f, '1/1');
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(1);
    expect(result.stderr).toContain('running 1/1');
  });

  it.each([true, false])(
    'ends the run despite a leaked main-process handle and preserves success=%s',
    (passes) => {
      const f = fixture({
        'src/one.test.ts': `import { expect, it } from 'bun:test';
it('handle receipt', () => {
  setInterval(() => {}, 1000);
  console.log('SHARD_RECEIPT handle');
  expect(${passes}).toBe(true);
});\n`,
      });
      const result = runShard(f, '1/1');
      expect(result.error, result.stderr).toBeUndefined();
      expect(result.status, result.stdout + result.stderr).toBe(passes ? 0 : 1);
      expect(receipts(result.stdout + result.stderr)).toEqual(['handle']);
    },
  );

  it('refuses a tree whose only test file is under node_modules, as the one inventory skips it', () => {
    const f = fixture({ 'src/node_modules/one.test.ts': unrelated });
    const result = runShard(f, '2/3');
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No test files found');
    expect(result.stderr).not.toContain('no assigned files');
  });

  it('refuses a shard preflight with a selected file that the inventory does not hold', () => {
    const f = fixture({ 'src/one.test.ts': unrelated });
    expect(() => preflight(f.root, ['src/one.test.ts'])).not.toThrow();
    expect(() => preflight(f.root, ['src/one.test.ts', 'src/gone.test.ts'])).toThrow(
      'Selected tests resolved to no test file of run-tests: src/gone.test.ts',
    );
  });

  it('refuses a shard of a tree without test files instead of passing without tests', () => {
    const f = fixture({ 'src/value.ts': 'export const value = 1;\n' });
    const result = runShard(f, '1/2');
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No test files found');
  });
});

describe('document selection through the affected-test entry point', () => {
  it('keeps the no-base document scope and propagates a selected document failure through the CLI', async () => {
    const f = documentFixture({
      'src/unrelated.test.ts': "throw new Error('non-document test must not execute');\n",
    });
    const baseline = await f.select({ base: undefined });
    expect(baseline.mode).toBe('full');
    expect(baseline.files).toEqual(documentFiles);
    const initialRun = f.runDocuments(false);
    expect(initialRun.error, initialRun.stderr).toBeUndefined();
    expect(initialRun.status, initialRun.stdout + initialRun.stderr).toBe(0);
    f.write('docs/input with spaces.md', 'planted document fault\n');
    f.commit();
    expect((await f.select()).files).toEqual(documentFiles);
    const failingRun = f.runDocuments();
    expect(failingRun.error, failingRun.stderr).toBeUndefined();
    expect(failingRun.status).not.toBe(0);
    expect(failingRun.stdout + failingRun.stderr).toContain('planted document fault');
    expect(failingRun.stdout + failingRun.stderr).not.toContain(
      'non-document test must not execute',
    );
    const shardedRun = runShard(f, '1/1', ['--documents', '--base', f.base]);
    expect(shardedRun.error, shardedRun.stderr).toBeUndefined();
    expect(shardedRun.status).not.toBe(0);
    expect(shardedRun.stdout + shardedRun.stderr).toContain('planted document fault');
    expect(shardedRun.stdout + shardedRun.stderr).not.toContain(
      'non-document test must not execute',
    );
  });

  it.each(['README.md', 'docs/nested/page.md', 'reqs/RULE001.yml', 'reqs/nested/.doorstop.yml'])(
    'uses the reviewed document scope for a CI document input: %s',
    async (file) => {
      const f = documentFixture();
      f.write(file, 'changed document input\n');
      f.commit();
      const selected = await f.select();
      expect(selected.mode, selected.reason).toBe('affected');
      expect(selected.total).toBe(2);
      expect(selected.files).toEqual([unregisteredReader]);
      expect(selected.changed).toContain(file);
    },
  );

  it.each(['src/notes.md', 'docs/config.yml', 'README.MD', '.github/workflows/check.yml'])(
    'retains the full unit scope when a document diff also includes %s',
    async (file) => {
      const f = documentFixture();
      f.write('README.md', 'changed documentation\n');
      f.write(file, 'changed non-document input\n');
      f.commit();
      const selected = await f.select();
      expect(selected.mode).toBe('full');
      expect(selected.files).toEqual(allDocumentFixtureFiles);
    },
  );

  it.each(['dirty', 'missing base'])(
    'retains every unit test when a document selection has a %s boundary',
    async (boundary) => {
      const f = documentFixture();
      f.write('README.md', 'changed documentation\n');
      if (boundary === 'missing base') f.commit();
      const selected = await f.select(
        boundary === 'missing base' ? { base: 'refs/heads/missing-document-base' } : {},
      );
      expect(selected.mode).toBe('full');
      expect(selected.files).toEqual(allDocumentFixtureFiles);
    },
  );

  it.each([false, true])(
    'rejects a custom configuration for document selection (base: %s)',
    (withBase) => {
      const f = documentFixture();
      f.write('README.md', 'changed documentation\n');
      f.commit();
      const result = f.run(bun, [
        selector,
        '--root',
        f.root,
        '--documents',
        '--config',
        join(f.root, 'bunfig.toml'),
        ...(withBase ? ['--base', f.base] : []),
      ]);
      expect(result.error, result.stderr).toBeUndefined();
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Unknown or incomplete argument: --config');
    },
  );

  it.each(['add', 'delete', 'rename'])(
    'retains a directory reader for a document %s without broadening to unrelated unit tests',
    async (operation) => {
      const f = documentFixture({}, ['docs/*.md']);
      const original = 'docs/input with spaces.md';
      if (operation === 'add') f.write('docs/new page.md', 'new document\n');
      else if (operation === 'delete') rmSync(join(f.root, original));
      else renameSync(join(f.root, original), join(f.root, 'notes/moved page.md'));
      f.commit();
      const selected = await f.select();
      expect(selected.total).toBe(2);
      expect(selected.files).toEqual(documentFiles);
      if (operation === 'rename') {
        expect(selected.changed).toContain(original);
        expect(selected.changed).toContain('notes/moved page.md');
      }
    },
  );

  it.each(['into documents', 'out of documents'])(
    'checks both sides of a rename %s before narrowing the unit scope',
    async (direction) => {
      const f = documentFixture({ 'src/value.ts': 'export const value = 1;\n' });
      const [from, to] =
        direction === 'into documents'
          ? ['src/value.ts', 'docs/value.md']
          : ['docs/input with spaces.md', 'src/moved.md'];
      renameSync(join(f.root, from!), join(f.root, to!));
      f.commit();
      const selected = await f.select();
      expect(selected.mode).toBe('full');
      expect(selected.files).toEqual(allDocumentFixtureFiles);
      expect(selected.changed).toContain(from);
      expect(selected.changed).toContain(to);
    },
  );

  it('rejects combined document and TypeScript selection in both the API and CLI', () => {
    const f = documentFixture();
    const api = f.request({ documents: true, typescript: true });
    const cli = f.run(bun, [selector, '--root', f.root, '--documents', '--typescript']);
    for (const result of [api, cli]) {
      expect(result.error, result.stderr).toBeUndefined();
      expect(result.status).not.toBe(0);
      expect(result.stdout + result.stderr).toMatch(/cannot be combined/);
    }
  });

  it('does not execute an unfiltered suite when every audited document reader is unrelated', async () => {
    const f = documentFixture(
      { 'src/unrelated.test.ts': "throw new Error('unrelated unit test must not execute');\n" },
      ['docs/input with spaces.md'],
      false,
    );
    f.write('README.md', 'an unrelated document\n');
    f.commit();
    const selected = await f.select();
    expect(selected.files).toEqual([]);
    expect(selected.total).toBe(1);
    const result = f.runDocuments();
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stderr).toContain('0/1 files (affected)');
    expect(result.stdout + result.stderr).not.toContain('unrelated unit test must not execute');
  });
});
