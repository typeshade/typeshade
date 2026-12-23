import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { openLoopsWhoseBoundACallWrites } from '../loop-bound/settle-counted.js';
import { settleMadeArray } from './made-array/settle.js';

export function settleLoops(
  funcs: readonly FuncDecl[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  openLoopsWhoseBoundACallWrites(funcs);
  for (const f of funcs) settleMadeArray(f, funcs, sourceFile, diagnostics);
}
