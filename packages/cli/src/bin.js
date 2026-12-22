#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const readVersion = (path) => JSON.parse(readFileSync(path, 'utf8')).version;
const own = readVersion(new URL('../package.json', import.meta.url));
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
    if (existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).name === 'typeshade')
      return manifest;
    if (directory === dirname(directory)) return undefined;
  }
}

async function load(path) {
  try {
    const module = await import(pathToFileURL(path).href);
    if (typeof module.runCommand === 'function') return { run: module.runCommand };
    return { reason: 'it exports no runCommand' };
  } catch (error) {
    return { reason: error instanceof Error ? error.message : String(error) };
  }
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
  const command = path === undefined ? { reason: 'the package has none' } : await load(path);
  if (command.run !== undefined) return command.run(own);
  const found = manifest ?? manifestAbove(path);
  const version = found === undefined ? 'unknown' : readVersion(found);
  return stop(
    `the typeshade ${version} found here has no "typeshade/cli" that @typeshade/cli ${own} can run ` +
      `(${command.reason}).\nInstall one version of both: ${install(own)}\n` +
      `Or run the command of the project's version: npx @typeshade/cli@${version}`,
  );
}

await main();
