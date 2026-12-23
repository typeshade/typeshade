import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };
const command = new URL('./command.ts', import.meta.url).href;

function run(code: string, args: readonly string[]) {
  const argv = JSON.stringify(['bun', 'typeshade', ...args]);
  return spawnSync(
    'bun',
    ['-e', `process.argv.splice(0, process.argv.length, ...${argv}); ${code}`],
    {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      encoding: 'utf8',
    },
  );
}
const call = (launcher: string) =>
  `await (await import(${JSON.stringify(command)})).runCommand(${launcher});`;

describe('the function of typeshade/cli (change 0204)', () => {
  it('runs nothing on import', () => {
    const result = run(`await import(${JSON.stringify(command)});`, ['--version']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout + result.stderr).toBe('');
  });

  it.each([
    ['no launcher version', ''],
    ['the same launcher version', JSON.stringify(version)],
  ])('runs the command with %s', (_, launcher) => {
    const result = run(call(launcher), ['--version']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(`${version}\n`);
  });

  it('stops before the command when the launcher has another version', () => {
    const result = run(call("'9.9.9'"), ['--version']);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      `typeshade: this project has typeshade ${version}, and @typeshade/cli is 9.9.9. The two must have one version.\n` +
        `Install it: npm install -D typeshade@${version} @typeshade/cli@${version}\n` +
        `Or run the command of the project's version: npx @typeshade/cli@${version}\n`,
    );
  });
});
