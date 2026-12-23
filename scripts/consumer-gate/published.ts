import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { derivePublishManifest } from '../publish-manifest.js';
import { SKIPPED_EXPORTS } from './entries.js';

const OUTPUT_LIMIT_BYTES = 256 * 1024 * 1024;

export const PUBLISHED_COMPILER_OPTIONS = {
  target: 'ES2022',
  module: 'ESNext',
  moduleResolution: 'bundler',
  lib: ['ES2022', 'DOM', 'DOM.Iterable'],
  strict: true,
  skipLibCheck: false,
  noEmit: true,
} as const;

export function publishedSpecifiers(root: string): string[] {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    exports: Record<string, unknown>;
  };
  return Object.keys(pkg.exports)
    .filter((name) => !SKIPPED_EXPORTS.includes(name))
    .map((name) => (name === '.' ? 'typeshade' : `typeshade/${name.slice(2)}`));
}

export function typesFor(tscVersion: string): string[] {
  const major = Number(tscVersion.split('.')[0]);
  return major >= 6 ? [] : ['@webgpu/types'];
}

export function versionOfTsc(tscBin: string): string {
  const manifest = join(dirname(tscBin), '..', 'package.json');
  return (JSON.parse(readFileSync(manifest, 'utf8')) as { version: string }).version;
}

function linkPackage(root: string, modules: string, name: string): void {
  const target = join(modules, name);
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(resolve(root, 'node_modules', name), target, 'junction');
}

export function stagePublishedConsumer(
  root: string,
  work: string,
  types: readonly string[],
): string {
  const consumer = join(work, 'consumer');
  const modules = join(consumer, 'node_modules');
  const installed = join(modules, 'typeshade');
  mkdirSync(installed, { recursive: true });
  writeFileSync(
    join(consumer, 'package.json'),
    `${JSON.stringify({ name: 'published-consumer', private: true, type: 'module' })}\n`,
  );
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Parameters<
    typeof derivePublishManifest
  >[0];
  cpSync(join(root, 'dist'), join(installed, 'dist'), {
    recursive: true,
    filter: (from) => !from.endsWith('.js') && !from.endsWith('.map'),
  });
  writeFileSync(
    join(installed, 'package.json'),
    `${JSON.stringify(derivePublishManifest(pkg), null, 2)}\n`,
  );
  linkPackage(root, join(installed, 'node_modules'), 'typescript');
  linkPackage(root, modules, 'vite');
  for (const name of types) linkPackage(root, modules, name);
  const specifiers = publishedSpecifiers(root);
  const files = specifiers.map((specifier, index) => {
    const file = join(consumer, `entry-${index}.ts`);
    writeFileSync(file, `export * as entry from '${specifier}';\n`);
    return file;
  });
  writeFileSync(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: { ...PUBLISHED_COMPILER_OPTIONS, types },
      files,
    }),
  );
  return consumer;
}

export function publishedConsumerErrors(root: string, tscBin: string): string[] {
  const work = mkdtempSync(join(tmpdir(), 'typeshade-published-consumer-'));
  try {
    const consumer = stagePublishedConsumer(root, work, typesFor(versionOfTsc(tscBin)));
    const run = spawnSync(
      process.execPath,
      [resolve(tscBin), '-p', join(consumer, 'tsconfig.json'), '--pretty', 'false'],
      { cwd: consumer, encoding: 'utf8', maxBuffer: OUTPUT_LIMIT_BYTES },
    );
    if (run.error !== undefined) throw run.error;
    const errors = run.stdout.split(/\r?\n/).filter((line) => /error TS\d+/.test(line));
    if (run.status !== 0 && errors.length === 0)
      throw new Error(
        `${tscBin} exited ${run.status} with no error line:\n${run.stdout}${run.stderr}`,
      );
    return errors;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
