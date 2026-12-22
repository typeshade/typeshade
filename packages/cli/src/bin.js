#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

function readManifest(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

const own = readManifest(new URL('../package.json', import.meta.url)).version;
const install = (version) => `npm install -D typeshade@${version} @typeshade/cli@${version}`;

function stop(message) {
  process.stderr.write(`typeshade: ${message}\n`);
  process.exitCode = 2;
}

function resolved(require) {
  try {
    return require.resolve('typeshade/cli');
  } catch {
    return undefined;
  }
}

function installedManifest(require) {
  return (require.resolve.paths('typeshade') ?? [])
    .map((directory) => join(directory, 'typeshade', 'package.json'))
    .find((path) => existsSync(path));
}

function manifestAbove(path) {
  for (let directory = dirname(path); ; directory = dirname(directory)) {
    const manifest = join(directory, 'package.json');
    if (readManifest(manifest).name === 'typeshade') return manifest;
    if (directory === dirname(directory)) return undefined;
  }
}

async function load(path) {
  try {
    const module = await import(pathToFileURL(path).href);
    if (typeof module.runCommand === 'function') return { run: module.runCommand };
    return { reason: 'it exports no runCommand' };
  } catch (error) {
    return {
      reason: error instanceof Error ? error.message : String(error),
      code: error?.code,
      missing: /^Cannot find package '([^']+)'/.exec(error?.message)?.[1],
    };
  }
}

function remedy({ code, missing }, version) {
  if (version !== own)
    return (
      `Install one version of both: ${install(own)}` +
      (version === undefined
        ? ''
        : `\nOr run the command of the project's version: npx @typeshade/cli@${version}`)
    );
  if (code === 'ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING')
    return 'It is a source install, which Node does not run. Run it with Bun: bun node_modules/typeshade/src/cli/bin.ts';
  if (missing !== undefined) return `Install the missing package: npm install -D ${missing}`;
  return 'Install the packages of the project again.';
}

async function main() {
  const project = createRequire(join(process.cwd(), 'package.json'));
  let path = resolved(project);
  const manifest = path === undefined ? installedManifest(project) : undefined;
  if (path === undefined && manifest === undefined) {
    path = resolved(createRequire(import.meta.url));
    if (path === undefined)
      return stop(`no package "typeshade" is installed here. Install both: ${install(own)}`);
  }
  if (path === undefined) {
    const { version = 'of an unknown version' } = readManifest(manifest);
    return stop(
      `the typeshade ${version} found here has no command.\n` +
        `Install one version of both: ${install(own)}`,
    );
  }
  const command = await load(path);
  if (command.run !== undefined) return command.run(own);
  const { version } = readManifest(manifestAbove(path) ?? path);
  return stop(
    `the command of the typeshade ${version ?? 'of an unknown version'} found here did not load ` +
      `(${command.reason}).\n${remedy(command, version)}`,
  );
}

await main();
