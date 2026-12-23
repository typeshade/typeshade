import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, ModuleDecl } from '../../../../core/ir/nodes.js';
import { touchedNames } from '../../../../core/passes/touched-names.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { FileFunctions } from '../../file-functions.js';
import { uncountBoundsCallsWrite } from '../../loop-bound/called-bound-writes.js';
import { propagateCaptureRefs } from '../local-functions/captures.js';
import { settleMadeArray } from '../made-array/settle.js';

export function settleBodies(
  funcs: readonly FuncDecl[],
  callees: ReadonlyMap<string, FuncDecl>,
  file: FileFunctions,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  state: Pick<ModuleDecl, 'bindings' | 'vars'> = { bindings: [], vars: [] },
): void {
  propagateCaptureRefs(
    [...file.captures.keys()].flatMap((n) => {
      const f = callees.get(n);
      return f === undefined ? [] : [f];
    }),
    callees,
    file,
  );
  const module: ModuleDecl = { structs: [], consts: [], ...state, funcs };
  for (const f of funcs) {
    const touched = touchedNames(module, f);
    uncountBoundsCallsWrite(f, touched);
    settleMadeArray(f, touched, sourceFile, diagnostics);
  }
}
