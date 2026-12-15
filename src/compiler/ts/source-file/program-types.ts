import type {
  CompileTsSourceOptions,
  CompileTsSourceResult,
  LinkedCompile,
} from '../source-file.js';
import type { LinkRoot } from '../link/types.js';

export type ProgramOptions = CompileTsSourceOptions & {
  readonly roots?: readonly LinkRoot[] | undefined;
};

export type ProgramCompile = {
  readonly result: CompileTsSourceResult;
  readonly linked?: LinkedCompile;
};
