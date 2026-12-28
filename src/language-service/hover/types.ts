import type { SourceFile } from 'typescript/ast';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';

export interface HoverProgram {
  readonly uri: string;
  readonly analysis: CompileTsSourceResult;
  readonly tree: SourceFile;
}

export interface HoverPrograms {
  linking(declaringUri: string): readonly HoverProgram[];
  of(uri: string): HoverProgram | undefined;
}

export interface DefinitionPlace {
  readonly fileName: string;
  readonly start: number;
  readonly length: number;
}

export interface StructNames {
  (emitted: string): string;
  readonly library?: (name: string) => string;
}
