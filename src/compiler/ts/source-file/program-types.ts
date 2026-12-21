import type { SourceFile } from 'typescript/ast';
import type { CompileTsSourceOptions, CompileTsSourceResult } from '../source-file.js';
import type { LinkRoot, LinkedProgram } from '../link/types.js';
import type { DeclaredSymbol } from '../symbols.js';

export interface LinkedCompile {
  readonly linked: LinkedProgram;
  readonly sourceFile: SourceFile;
  readonly symbols: readonly DeclaredSymbol[];
}

export type ProgramOptions = CompileTsSourceOptions & {
  readonly roots?: readonly LinkRoot[] | undefined;
};

export type ProgramCompile = {
  readonly result: CompileTsSourceResult;
  readonly linked?: LinkedCompile;
};
