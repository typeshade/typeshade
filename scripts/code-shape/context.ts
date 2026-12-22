import { existsSync, readdirSync } from 'node:fs';
import { posix, relative, sep } from 'node:path';
import { ScriptTarget } from 'typescript/ast';
import type { SourceFile } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import type { RawCompilerOptions } from 'typescript/sync';
import { openConfiguredProject } from '../../src/compiler/ts/program/configured-project.js';
import { openProject, type OpenProject } from '../../src/compiler/ts/program/open-project.js';
import { LAYER_ORDER_PATH, LAYER_POLICY_PATH } from './layer-policy.js';
import type { ShapeContext } from './types.js';

export interface SkipRule {
  name: string;
  reason: string;
  matches(rel: string): boolean;
}

const segments = (rel: string): string[] => rel.split('/').slice(0, -1);

export const SKIP_RULES: readonly SkipRule[] = [
  {
    name: 'test files',
    reason: 'a *.test.ts file is a check of the code, not code of the product',
    matches: (rel) => rel.endsWith('.test.ts'),
  },
  {
    name: 'testing directories',
    reason: 'a testing/ directory of src holds helpers that only tests load',
    matches: (rel) => segments(rel).includes('testing'),
  },
  {
    name: 'api directory',
    reason: 'src/__api__/ holds the baked API documents, not code',
    matches: (rel) => rel.startsWith('src/__api__/'),
  },
  {
    name: 'fixtures directories',
    reason: 'a fixtures/ directory holds inputs of tests',
    matches: (rel) => segments(rel).some((name) => name === 'fixtures' || name === 'fixture'),
  },
  {
    name: 'generated files',
    reason: 'a *.generated.ts file is written by a bake script (bun run bake:libm)',
    matches: (rel) => rel.endsWith('.generated.ts'),
  },
  {
    name: 'shade sources',
    reason: 'a *.shade.ts file is "use typeshade" source, not TypeScript of the compiler',
    matches: (rel) => rel.endsWith('.shade.ts'),
  },
];

export interface ContextOptions {
  root: string;
  files?: readonly string[];
}

const VIRTUAL_ROOT = '/virtual';

const toPosix = (path: string): string => path.split(sep).join('/');

const REPO_OPTION_OVERRIDES: RawCompilerOptions = {
  noEmit: true,
  resolveJsonModule: true,
  composite: false,
  incremental: false,
  declaration: false,
  declarationMap: false,
  sourceMap: false,
};

const MEMORY_OPTIONS: RawCompilerOptions = {
  target: ScriptTarget.ES2022,
  module: ModuleKind.NodeNext,
  moduleResolution: ModuleResolutionKind.NodeNext,
  strict: true,
  noEmit: true,
  resolveJsonModule: true,
  noLib: true,
  types: [],
};

function assemble(
  root: string,
  open: OpenProject,
  only: readonly string[] | undefined,
): ShapeContext {
  const { program, checker } = open.use((held) => ({
    program: held.program,
    checker: held.checker,
  }));
  const rel = (sf: SourceFile): string =>
    sf.fileName.startsWith(`${root}/`) ? sf.fileName.slice(root.length + 1) : sf.fileName;
  const all = open.use(() =>
    program
      .getSourceFileNames()
      .filter((name) => name.startsWith(`${root}/src/`))
      .flatMap((name) => program.getSourceFile(name) ?? [])
      .filter((sf) => !sf.isDeclarationFile),
  );
  const skipped: Record<string, number> = Object.fromEntries(
    SKIP_RULES.map((rule) => [rule.name, 0]),
  );
  const kept = all.filter((sf) => {
    const rule = SKIP_RULES.find((candidate) => candidate.matches(rel(sf)));
    if (rule === undefined) return true;
    skipped[rule.name] = (skipped[rule.name] ?? 0) + 1;
    return false;
  });
  const wanted = only === undefined ? undefined : new Set(only);
  const keptNames = new Set(kept.map(rel));
  return {
    root,
    open,
    program,
    checker,
    analysed: wanted === undefined ? kept : kept.filter((sf) => wanted.has(rel(sf))),
    all,
    product: kept,
    wanted,
    unmatched: only === undefined ? [] : only.filter((path) => !keptNames.has(path)),
    rel,
    skipped,
  };
}

const sourceFileNamesUnder = (directory: string): string[] =>
  readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => posix.join(directory, toPosix(name)));

export function createContext(options: ContextOptions): ShapeContext {
  const root = toPosix(options.root);
  const config = posix.join(root, 'tsconfig.json');
  const rootFiles = [
    ...sourceFileNamesUnder(posix.join(root, 'src')),
    posix.join(root, LAYER_POLICY_PATH),
    posix.join(root, LAYER_ORDER_PATH),
  ];
  const open = existsSync(config)
    ? openConfiguredProject(config, { rootFiles, compilerOptions: REPO_OPTION_OVERRIDES })
    : openProject({ files: [], rootFiles, compilerOptions: REPO_OPTION_OVERRIDES, disk: 'read' });
  return assemble(root, open, options.files);
}

export function createContextFromSources(
  sources: Record<string, string>,
  files?: readonly string[],
): ShapeContext {
  const open = openProject({
    files: Object.entries(sources).map(([path, text]) => ({
      fileName: posix.join(VIRTUAL_ROOT, path),
      text,
    })),
    compilerOptions: MEMORY_OPTIONS,
    disk: 'unread',
  });
  return assemble(VIRTUAL_ROOT, open, files);
}

export const relativeToRoot = (root: string, path: string): string =>
  toPosix(relative(root, posix.resolve(root, toPosix(path))));
