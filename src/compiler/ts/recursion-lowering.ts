import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, ModuleDecl, ModuleVarDecl } from '../../core/ir/nodes.js';
import { UnsupportedFeatureError } from '../../core/backend.js';
import { lowerRecursion, RecursionRefusal } from '../../core/passes/recursion.js';
import { TS_CODES } from './codes.js';
import { backendDiagnostic, diagnosticAtSpan } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { renamedOf } from './host-functions/registry.js';
import { emittedStructDecls } from './structs.js';
import type { CollectedStruct } from './struct-model.js';
import { recursionSentence } from './recursion-sentence.js';
import { writtenFunctionsOf } from './written-functions.js';

export function lowerCallCycles(
  sourceFile: SourceFile,
  funcs: FuncDecl[],
  module: ModuleDecl,
  structs: CollectedStruct[],
  diagnostics: TsCompilerDiagnostic[],
): readonly ModuleVarDecl[] {
  const vars = module.vars ?? [];
  if (diagnostics.some((d) => d.category === 'error')) return vars;
  try {
    const declared = emittedStructDecls(structs);
    const reserved = [...renamedOf(sourceFile).values()];
    const lowered = lowerRecursion({ ...module, funcs, vars, structs: declared, reserved });
    for (const decl of lowered.structs.slice(declared.length))
      structs.push({ decl, packing: 'wgsl', spelling: 'interface' });
    if (lowered.funcs !== funcs) funcs.splice(0, funcs.length, ...lowered.funcs);
    return lowered.vars;
  } catch (e) {
    if (e instanceof RecursionRefusal) {
      const { fn, sentence } = recursionSentence(e, writtenFunctionsOf(sourceFile));
      const at = funcs.find((f) => f.name === fn);
      diagnostics.push(
        diagnosticAtSpan(
          sourceFile,
          at?.nameSpan ?? at?.span,
          undefined,
          sentence,
          TS_CODES.RECURSION,
        ),
      );
      return vars;
    }
    if (e instanceof UnsupportedFeatureError) {
      diagnostics.push(backendDiagnostic(sourceFile, e));
      return vars;
    }
    throw e;
  }
}
