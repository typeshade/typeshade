import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'bun:test';
import { bothRefuse } from './testing/both-halves.js';
import { browserLikeHost } from './testing/browser-like-host.js';
import { compile } from './compiler/ts/compile.js';
import { replaceCompilerHost } from './compiler/ts/program/compiler-host.js';
import { resetCompilerTransport } from './compiler/ts/program/init-compiler.js';
import { runningReactor } from './compiler/ts/program/wasm-reactor.js';
import { initCompiler } from './wasm.js';

const ROOT = new URL('..', import.meta.url).pathname;
const PACKAGE = '@typescript/typescript-wasip1-wasm';
const NOT_INITIALIZED =
  "The compiler is not initialized in this host. Compile at build time with 'typeshade/vite'. A page that compiles at run time, such as a playground, calls 'await initCompiler()' from 'typeshade/wasm' once before compile().";
const SHADER = `"use typeshade";
export function fs(): vec4 { return vec4(1, 0, 0, 1); }
`;

interface Manifest {
  readonly dependencies: Record<string, string>;
  readonly devDependencies: Record<string, string>;
  readonly peerDependencies: Record<string, string>;
  readonly peerDependenciesMeta: Record<string, { readonly optional?: boolean }>;
  readonly exports: Record<string, unknown>;
}

const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Manifest;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

afterEach(() => {
  resetCompilerTransport();
});

describe('typeshade/wasm', () => {
  it('is a subpath of the package', () => {
    expect(manifest.exports['./wasm']).toBe('./src/wasm.ts');
  });

  it('takes the wasm build as an optional peer at the exact version of typescript', () => {
    const typescript = manifest.dependencies['typescript'];
    expect(typescript).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.peerDependencies[PACKAGE]).toBe(typescript);
    expect(manifest.peerDependenciesMeta[PACKAGE]?.optional).toBe(true);
    expect(manifest.devDependencies[PACKAGE]).toBe(typescript);
  });

  it('is the one module of src/ that imports the wasm build', () => {
    const importing = sourceFiles(join(ROOT, 'src')).filter((path) =>
      new RegExp(`(from|import\\()\\s*'${PACKAGE}`).test(readFileSync(path, 'utf8')),
    );
    expect(importing.map((path) => relative(ROOT, path))).toEqual(['src/wasm.ts']);
  });

  it('loads the installed wasm build with no argument in a host with no native binary', async () => {
    const restore = replaceCompilerHost(browserLikeHost());
    try {
      bothRefuse(SHADER, 'TS8081', NOT_INITIALIZED);
      await initCompiler();
      expect(runningReactor()).toBeDefined();
      expect(compile(SHADER).wgsl).toBeDefined();
    } finally {
      restore();
    }
  });
});
