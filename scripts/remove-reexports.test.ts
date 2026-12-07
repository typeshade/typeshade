import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runCli } from './remove-reexports.js';

let root = '';
let output: string[] = [];

const write = (path: string, text: string): void => {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
};

const read = (path: string): string => readFileSync(join(root, path), 'utf8');

const tag = `// ${['Implements', 'Rule 1.1'].join(': ')}\n`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'remove-reexports-'));
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
  write('.prettierrc', JSON.stringify({ singleQuote: true }));
  write('package.json', JSON.stringify({ type: 'module', exports: { '.': './src/a/entry.ts' } }));
  write('tsconfig.json', JSON.stringify({ compilerOptions: { module: 'nodenext', strict: true } }));
  write('src/a/target.ts', 'export const x = 1;\nexport type T = number;\n');
  write('src/a/shim.ts', "export { x, type T } from './target.js';\nexport const own = 2;\n");
  write('src/a/facade.ts', "export { x } from './target.js';\n");
  write('src/a/entry.ts', "export { x } from './target.js';\nexport const e = 3;\n");
  write(
    'src/b/user.ts',
    "import { own, x, type T } from '../a/shim.js';\nexport const y: T = x + own;\n",
  );
  write('src/b/other.ts', "import { x } from '../a/facade.js';\nexport const z = x;\n");
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '-A'], { cwd: root });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe('remove-reexports', () => {
  it('removes a re-export of an ordinary module and points its importer at the declaring module', async () => {
    expect(await runCli(['--dir', 'src/a'], root)).toBe(0);
    expect(read('src/a/shim.ts')).toBe('export const own = 2;\n');
    const user = read('src/b/user.ts');
    expect(user).toContain("import { own } from '../a/shim.js';");
    expect(user).toContain("import { x, type T } from '../a/target.js';");
    expect(user.match(/from '\.\.\/a\/target\.js'/g)).toHaveLength(1);
  });

  it('leaves a facade and a package entry, with the reason', async () => {
    expect(await runCli(['--dir', 'src/a'], root)).toBe(0);
    expect(read('src/a/facade.ts')).toBe("export { x } from './target.js';\n");
    expect(read('src/a/entry.ts')).toContain("export { x } from './target.js';");
    expect(read('src/b/other.ts')).toContain("from '../a/facade.js'");
    const said = output.join('\n');
    expect(said).toContain('left  src/a/facade.ts: a facade');
    expect(said).toContain('left  src/a/entry.ts: a package entry');
  });

  it('removes a facade with --facades and reports the file it leaves with only comments', async () => {
    write('src/a/facade.ts', `${tag}export { x } from './target.js';\n`);
    expect(await runCli(['--dir', 'src/a', '--facades'], root)).toBe(0);
    expect(read('src/a/facade.ts')).toBe(tag);
    expect(read('src/b/other.ts')).toContain("import { x } from '../a/target.js';");
    expect(output.join('\n')).toContain('empty src/a/facade.ts: only comments remain');
  });

  it('follows a chain of re-exports to the module that declares the name', async () => {
    write('src/a/outer.ts', "export { x } from './shim.js';\nexport const o = 4;\n");
    write('src/b/far.ts', "import { x } from '../a/outer.js';\nexport const w = x;\n");
    execFileSync('git', ['add', '-A'], { cwd: root });
    expect(await runCli(['--dir', 'src/a'], root)).toBe(0);
    expect(read('src/b/far.ts')).toContain("import { x } from '../a/target.js';");
    expect(read('src/a/outer.ts')).toBe('export const o = 4;\n');
  });

  it('leaves a module when an importer would grow past its line ceiling', async () => {
    const body = Array.from({ length: 401 }, (_, i) => `export const v${i} = y;`).join('\n');
    write(
      'src/b/long.ts',
      `import { someLongLocalName, x as anotherLongName } from '../a/shim.js';\nexport const y = anotherLongName + someLongLocalName;\n${body}\n`,
    );
    write(
      'src/a/shim.ts',
      "export { x, type T } from './target.js';\nexport const someLongLocalName = 2;\nexport const own = 2;\n",
    );
    write('scripts/file-size-baseline.json', JSON.stringify({ 'src/b/long.ts': 403 }));
    execFileSync('git', ['add', '-A'], { cwd: root });
    expect(await runCli(['--dir', 'src/a'], root)).toBe(0);
    expect(read('src/a/shim.ts')).toContain('export { x, type T }');
    expect(read('src/b/long.ts')).toContain("from '../a/shim.js';");
    expect(output.join('\n')).toContain(
      'left  src/a/shim.ts: src/b/long.ts would grow to 404 lines, past 403',
    );
  });

  it('writes nothing with --dry-run', async () => {
    expect(await runCli(['--dir', 'src/a', '--dry-run'], root)).toBe(0);
    expect(read('src/a/shim.ts')).toContain('export { x, type T }');
    expect(output.join('\n')).toContain('2 re-exports removed');
  });
});
