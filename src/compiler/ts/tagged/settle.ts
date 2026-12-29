import type { SourceFile } from 'typescript/ast';
import { settleInference, settleLoweredStorageAccess } from '../storage-access.js';

export { settleLoweredStorageAccess };
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { CompileTsSourceResult } from '../source-file.js';
import { refuseTaggedHostLayouts } from './host-layout.js';
import { settleLostClasses } from './lost-classes.js';
import { settleTags } from './state.js';
import { forgetAskedMembers, settleFunctionValues } from '../function-values/state.js';
import { settleCells } from '../function-values/cells/registry.js';
import { settleStoredFields } from '../structs/stored-fields.js';
import { settleLiteralClasses } from '../object-classes/registry.js';
import { settleRunningDoubles } from '../use-inference/running-double.js';

export function settleAll(
  sourceFile: SourceFile,
  result: Parameters<typeof settleInference>[1],
  lastPass: boolean,
): boolean {
  const lost = settleLostClasses(sourceFile);
  const cellsChanged = settleCells(sourceFile);
  const fieldsChanged = settleStoredFields(sourceFile);
  const classesChanged = settleTags(sourceFile) || lost.again;
  const outcome = {
    made: new Set(result.funcs.map((f) => f.name)),
    isRefused: result.diagnostics.some((d) => d.category === 'error'),
  };
  const tagsChanged =
    classesChanged ||
    settleFunctionValues(sourceFile, outcome) ||
    settleLiteralClasses(sourceFile) ||
    fieldsChanged ||
    cellsChanged;
  forgetAskedMembers(sourceFile);
  if (!tagsChanged) {
    refuseTaggedHostLayouts(sourceFile, result as CompileTsSourceResult);
    (result.diagnostics as TsCompilerDiagnostic[]).push(...lost.refusals);
  }
  const othersChanged = settleInference(sourceFile, result) || tagsChanged;
  const changed = settleRunningDoubles(sourceFile, othersChanged) || othersChanged;
  return classesChanged || (changed && !lastPass);
}
