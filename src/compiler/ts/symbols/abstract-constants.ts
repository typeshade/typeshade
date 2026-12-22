import type { SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface AbstractConstDecl {
  readonly fileName: string;
  readonly start: number;
  readonly length: number;
  readonly keyword: 'const' | 'static';
  readonly written: string;
  readonly integerWritten: boolean;
}

export interface AbstractConstRead {
  readonly start: number;
  readonly length: number;
  readonly type: ShaderType | null;
}

export interface AbstractConstTable {
  readonly decls: readonly AbstractConstDecl[];
  readonly reads: readonly AbstractConstRead[];
}

const abstractConstTables = fileRunTable<AbstractConstTable>();

export function recordAbstractConstTable(sourceFile: SourceFile, table: AbstractConstTable): void {
  abstractConstTables.set(sourceFile, table);
}

export function abstractConstTableOf(sourceFile: SourceFile): AbstractConstTable | undefined {
  return abstractConstTables.get(sourceFile);
}
