import type ts from 'typescript';
import { settleInference, settleLoweredStorageAccess } from '../storage-access.js';

export { settleLoweredStorageAccess };
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { CompileTsSourceResult } from '../source-file.js';
import { refuseTaggedHostLayouts } from './host-layout.js';
import { settleLostClasses } from './lost-classes.js';
import { settleTags } from './state.js';
import { settleFunctionValues } from '../function-values/state.js';
import { settleCells } from '../function-values/cells/registry.js';
import { settleLiteralClasses } from '../object-classes/registry.js';

export function settleAll(
  sourceFile: ts.SourceFile,
  result: Parameters<typeof settleInference>[1],
): boolean {
  const lost = settleLostClasses(sourceFile);
  const cellsChanged = settleCells(sourceFile);
  const tagsChanged =
    settleTags(sourceFile) ||
    settleFunctionValues(sourceFile) ||
    settleLiteralClasses(sourceFile) ||
    cellsChanged;
  if (!tagsChanged) {
    refuseTaggedHostLayouts(sourceFile, result as CompileTsSourceResult);
    (result.diagnostics as TsCompilerDiagnostic[]).push(...lost);
  }
  return settleInference(sourceFile, result) || tagsChanged;
}
