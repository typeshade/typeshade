import { afterEach, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const ROOT = join(PACKAGE, '../..');
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const cli = read(join(PACKAGE, 'package.json'));
const compiler = read(join(ROOT, 'package.json'));
const V = cli.version as string;
const COMMAND = join(ROOT, 'dist/src/cli/command.js');

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade cli #한글 '));
  dirs.push(dir);
  return dir;
}

function stub(root: string, version: string, command: string | undefined): void {
  const dir = join(root, 'node_modules', 'typeshade');
  mkdirSync(dir, { recursive: true });
  const exports: Record<string, unknown> = { '.': './index.js' };
  if (command !== undefined) {
    exports['./cli'] = { types: './cli.d.ts', import: './cli.js', default: './cli.js' };
    writeFileSync(join(dir, 'cli.js'), command);
  }
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'typeshade', version, type: 'module', exports }),
  );
}

const answers = (who: string): string =>
  `export async function runCommand(launcher) { process.stdout.write('${who} ' + launcher + ' ' + process.argv.slice(2).join(' ')); }\n`;

function launcher(root: string): string {
  const dir = join(root, 'node_modules', '@typeshade', 'cli');
  mkdirSync(join(dir, 'src'), { recursive: true });
  for (const file of ['package.json', 'src/bin.js']) cpSync(join(PACKAGE, file), join(dir, file));
  return join(dir, 'src', 'bin.js');
}

const run = (bin: string, cwd: string) =>
  spawnSync('node', [bin, 'check', 'src'], { cwd, encoding: 'utf8' });

const unusable = (version: string, reason: string): string =>
  `typeshade: the typeshade ${version} found here has no "typeshade/cli" that @typeshade/cli ${V} can run (${reason}).\n` +
  `Install one version of both: npm install -D typeshade@${V} @typeshade/cli@${V}\n` +
  `Or run the command of the project's version: npx @typeshade/cli@${version}\n`;

describe('the manifest of @typeshade/cli (change 0204)', () => {
  it('has the version of typeshade, and asks for exactly that version as its peer', () => {
    expect(cli.version).toBe(compiler.version);
    expect(cli.peerDependencies).toEqual({ typeshade: compiler.version });
  });

  it('declares one command, typeshade, with a Node shebang', () => {
    expect(cli.bin).toEqual({ typeshade: 'src/bin.js' });
    expect(readFileSync(join(PACKAGE, 'src/bin.js'), 'utf8').split('\n')[0]).toBe(
      '#!/usr/bin/env node',
    );
    expect(cli.engines).toEqual(compiler.engines);
    expect(cli.license).toBe(compiler.license);
  });

  it.each(['LICENSE', 'NOTICE'])('ships the %s of the repository', (file) => {
    expect(readFileSync(join(PACKAGE, file), 'utf8')).toBe(readFileSync(join(ROOT, file), 'utf8'));
  });
});

describe('the compiler the command runs (change 0204, D4)', () => {
  it('runs the typeshade of the working directory, not its own peer', () => {
    const tool = temp();
    stub(tool, V, answers('peer'));
    const project = temp();
    stub(project, V, answers('project'));
    mkdirSync(join(project, 'nested'));
    const result = run(launcher(tool), join(project, 'nested'));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(`project ${V} check src`);
  });

  it('runs its peer where the working directory has no typeshade', () => {
    const tool = temp();
    stub(tool, V, answers('peer'));
    const result = run(launcher(tool), temp());
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(`peer ${V} check src`);
  });

  it('stops where the typeshade of the project has no typeshade/cli', () => {
    const tool = temp();
    stub(tool, V, answers('peer'));
    const project = temp();
    stub(project, '0.0.9', undefined);
    const result = run(launcher(tool), project);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(unusable('0.0.9', 'the package has none'));
  });

  it('stops in the same way where typeshade/cli does not load', () => {
    const project = temp();
    stub(project, '0.0.9', 'throw new Error("not for Node");\n');
    const result = run(launcher(temp()), project);
    expect(result.status).toBe(2);
    expect(result.stderr).toBe(unusable('0.0.9', 'not for Node'));
  });

  it('stops and names the install command where there is no typeshade at all', () => {
    const result = run(launcher(temp()), temp());
    expect(result.status).toBe(2);
    expect(result.stderr).toBe(
      `typeshade: no package "typeshade" is installed here. Install both: npm install -D typeshade@${V} @typeshade/cli@${V}\n`,
    );
  });

  it.runIf(existsSync(COMMAND))('stops where the two versions differ, before the command', () => {
    const project = temp();
    stub(
      project,
      V,
      `export { runCommand } from ${JSON.stringify(pathToFileURL(COMMAND).href)};\n`,
    );
    const tool = temp();
    const bin = launcher(tool);
    writeFileSync(
      join(tool, 'node_modules/@typeshade/cli/package.json'),
      JSON.stringify({ ...cli, version: '9.9.9' }),
    );
    const result = run(bin, project);
    expect(result.status, result.stdout).toBe(2);
    expect(result.stderr).toContain(`this project has typeshade ${V}, and @typeshade/cli is 9.9.9`);
    expect(result.stderr).toContain(`npx @typeshade/cli@${V}`);
  });
});
