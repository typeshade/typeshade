import { expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FIRST = [
  './attribute-types.ts',
  './invariant-value.ts',
  './lower/statement.ts',
  './type-map.ts',
  './compile.ts',
];

it.each(FIRST)('%s loads as the first module of a process', (path) => {
  const url = JSON.stringify(fileURLToPath(new URL(path, import.meta.url)));
  const { status, stderr } = spawnSync(process.execPath, ['-e', `await import(${url});`], {
    encoding: 'utf8',
    env: { ...process.env, BUN_OPTIONS: '', NODE_OPTIONS: '' },
  });
  expect(stderr).toBe('');
  expect(status).toBe(0);
});
