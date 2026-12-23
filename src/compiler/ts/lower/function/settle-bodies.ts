import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, ModuleDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { FileFunctions } from '../../file-functions.js';
import { uncountBoundsCallsWrite } from '../../loop-bound/called-bound-writes.js';
import { propagateCaptureRefs } from '../local-functions/captures.js';
import { settleMadeArray } from '../made-array/settle.js';

export function settleBodies(
  funcs: readonly FuncDecl[],
  callees: ReadonlyMap<string, FuncDecl>,
  file: FileFunctions,
  state: Pick<ModuleDecl, 'bindings' | 'vars'>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  propagateCaptureRefs(
    [...file.captures.keys()].flatMap((n) => {
      const f = callees.get(n);
      return f === undefined ? [] : [f];
    }),
    callees,
    file,
  );
  uncountBoundsCallsWrite(funcs, state);
  for (const f of funcs) settleMadeArray(f, sourceFile, diagnostics);
}
