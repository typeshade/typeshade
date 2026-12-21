import type { CompileTsSourceOptions, CompileTsSourceResult } from '../source-file.js';
import type { LinkedCompile } from './compile-linked.js';
import type { LinkRoot } from '../link/types.js';
import type { SourceUnit } from '../program/compile-unit.js';

export type ProgramOptions = CompileTsSourceOptions & {
  readonly roots?: readonly LinkRoot[] | undefined;
  readonly unit?: SourceUnit | undefined;
};

export type ProgramCompile = {
  readonly result: CompileTsSourceResult;
  readonly linked?: LinkedCompile;
};
