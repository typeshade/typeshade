import type { Node, SourceFile } from 'typescript/ast';
import type { FuncDecl, SourceSpan } from '../../core/ir/index.js';

export type NameOf = (f: FuncDecl) => string;

export interface Declarations {
  readonly at: (sourceFile: SourceFile, span: SourceSpan) => Node | undefined;
  readonly describe: (n: Node, sourceFile: SourceFile) => string;
}
