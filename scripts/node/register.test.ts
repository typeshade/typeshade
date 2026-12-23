import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'bun:test';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const REGISTER = pathToFileURL(join(ROOT, 'scripts/node/register.mjs')).href;
const REMOVED_IN_NODE_26 = ['--experimental', 'transform', 'types'].join('-');

function runUnderNode(files: Record<string, string>, entry: string) {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-register-'));
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return spawnSync('node', ['--import', REGISTER, join(dir, entry)], {
      cwd: ROOT,
      encoding: 'utf8',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function commandFiles(): string[] {
  const under = (dir: string): string[] =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .filter((name) => !name.includes('node_modules'))
      .filter((name) => /\.(?:ts|mjs|yml)$/.test(name))
      .map((name) => join(dir, name));
  return ['package.json', ...under('scripts'), ...under('src'), ...under('.github')];
}

describe('a script runs under Node through scripts/node/register.mjs with no flag', () => {
  it('runs the syntax that Node cannot strip, and a .js specifier', () => {
    const run = runUnderNode(
      {
        'entry.ts': [
          "import { Box } from './box.js';",
          'enum Side { Left = 1 }',
          'console.log(new Box(Side.Left).size);',
        ].join('\n'),
        'box.ts': 'export class Box {\n  constructor(readonly size: number) {}\n}\n',
      },
      'entry.ts',
    );
    expect(run.stderr).toBe('');
    expect(run.stdout).toBe('1\n');
  });

  it('gives the line of the source in a stack trace', () => {
    const run = runUnderNode(
      { 'throws.ts': "interface A {\n  a: number;\n}\nthrow new Error('here');\n" },
      'throws.ts',
    );
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('throws.ts:4');
  });

  it('is what every command uses, with no flag that Node 26 refuses', () => {
    const spell = commandFiles().filter((file) =>
      readFileSync(join(ROOT, file), 'utf8').includes(REMOVED_IN_NODE_26),
    );
    expect(spell).toEqual([]);
  });
});
