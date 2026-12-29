import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { writtenFunctionOf } from '../namespaces.js';
import { isRenamed, unnumberedName } from './table.js';

export const ownNameOf = (f: FuncDecl): string | undefined =>
  classFunctionOf(f)?.shown.replace(/^ObjectLiteral_\d+\./, '') ?? writtenFunctionOf(f);

export const writtenFnName = (sourceFile: SourceFile, f: FuncDecl): string =>
  (isRenamed(sourceFile, f.name) ? ownNameOf(f) : undefined) ?? unnumberedName(sourceFile, f.name);
