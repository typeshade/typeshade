import type { SourceFile } from 'typescript/ast';
import type { CompileTsSourceOptions, CompileTsSourceResult } from '../source-file.js';
import type { LinkRoot, LinkedProgram } from '../link/types.js';
import type { SourceUnit } from '../program/compile-unit.js';
import type { DeclaredSymbol } from '../symbols.js';
import type { ByParts } from '../patterns/by-parts.js';
import type { SlotNumbering } from '../bindings/numbering.js';

export interface LinkedCompile {
  readonly linked: LinkedProgram;
  readonly sourceFile: SourceFile;
  readonly symbols: readonly DeclaredSymbol[];
}

export interface ProjectedAnnotations {
  readonly starts: readonly number[];
  readonly lengths?: readonly number[] | undefined;
}

export type ProgramOptions = CompileTsSourceOptions & {
  readonly projection?: ProjectedAnnotations | undefined;
  readonly roots?: readonly LinkRoot[] | undefined;
  readonly unit?: SourceUnit | undefined;
  readonly numbering?: SlotNumbering | undefined;
  readonly exportedConstants?: ReadonlySet<string> | undefined;
  readonly byParts?: ByParts | undefined;
  readonly refusedNames?: ReadonlySet<string> | undefined;
};

export type ProgramCompile = {
  readonly result: CompileTsSourceResult;
  readonly linked?: LinkedCompile;
};

export type HostedCompile = ProgramCompile & {
  readonly hostName: string;
  readonly sourceFile: SourceFile;
};
