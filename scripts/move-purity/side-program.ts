import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ScriptTarget } from 'typescript/ast';
import type { SourceFile } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { Checker, Program, RawCompilerOptions } from 'typescript/sync';
import {
  openProject,
  type OpenProject,
  type ProjectRequest,
} from '../../src/compiler/ts/program/open-project.js';
import { packageEntries } from './package-entries.js';
import { withoutByteOrderMark } from './units.js';

export interface Side {
  readonly root: string;
  readonly texts: ReadonlyMap<string, string>;
  readonly open: OpenProject;
  readonly program: Program;
  readonly checker: Checker;
  sourceOf(path: string): SourceFile | undefined;
  pathOf(fileName: string): string | undefined;
  resolveModule(specifier: string, from: SourceFile): string | undefined;
  close(): void;
}

const PROGRAM_OPTIONS: RawCompilerOptions = {
  target: ScriptTarget.ES2022,
  module: ModuleKind.ESNext,
  moduleResolution: ModuleResolutionKind.Bundler,
  noEmit: true,
  noLib: true,
  types: [],
  skipLibCheck: true,
  strict: true,
  allowImportingTsExtensions: true,
};

function diskOf(root: string): ProjectRequest['disk'] {
  if (!existsSync(root)) return 'unread';
  const hidden = readdirSync(root).filter((name) => name !== 'node_modules');
  return { readExcept: hidden.map((name) => join(root, name)) };
}

export function createSide(
  root: string,
  texts: ReadonlyMap<string, string>,
  baseOptions: RawCompilerOptions = PROGRAM_OPTIONS,
): Side {
  const prefix = `${root}/`;
  const entries = packageEntries(texts);
  const compilerOptions: RawCompilerOptions = {
    ...baseOptions,
    paths: Object.fromEntries(
      [...entries].map(([specifier, file]) => [specifier, [`${prefix}${file}`]]),
    ),
  };
  const files = [...texts]
    .filter(([path]) => path.endsWith('.ts'))
    .map(([path, text]) => ({ fileName: `${prefix}${path}`, text: withoutByteOrderMark(text) }));
  const names = new Set(files.map((file) => file.fileName));
  const open = openProject({ files, compilerOptions, disk: diskOf(root) });
  const { program, checker } = open.use((project) => project);
  const pathOf = (fileName: string): string | undefined =>
    fileName.startsWith(prefix) && names.has(fileName) ? fileName.slice(prefix.length) : undefined;
  return {
    root,
    texts,
    open,
    program,
    checker,
    sourceOf: (path) => program.getSourceFile(`${prefix}${path}`),
    pathOf,
    resolveModule: (specifier, from) =>
      program.getResolvedModule(from.fileName, specifier, ModuleKind.ESNext)?.resolvedFileName,
    close: () => open.close(),
  };
}

export function withSide<T>(
  root: string,
  texts: ReadonlyMap<string, string>,
  use: (side: Side) => T,
): T {
  const side = createSide(root, texts);
  try {
    return side.open.use(() => use(side));
  } finally {
    side.close();
  }
}

export function withSides<T>(
  root: string,
  base: ReadonlyMap<string, string>,
  head: ReadonlyMap<string, string>,
  use: (baseSide: Side, headSide: Side) => T,
): T {
  return withSide(root, base, (baseSide) =>
    withSide(root, head, (headSide) => use(baseSide, headSide)),
  );
}
