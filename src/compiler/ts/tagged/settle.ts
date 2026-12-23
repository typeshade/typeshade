import type { SourceFile } from 'typescript/ast';
import { settleInference, settleLoweredStorageAccess } from '../storage-access.js';

export { settleLoweredStorageAccess };
import type { CompileTsSourceResult } from '../source-file.js';
import { refuseTaggedHostLayouts } from './host-layout.js';
import { settleTags } from './state.js';
import { settleFunctionValues } from '../function-values/state.js';
import { settleCells } from '../function-values/cells/registry.js';
import { settleStoredFields } from '../structs/stored-fields.js';
import { settleLiteralClasses } from '../object-classes/registry.js';
import { settleRunningDoubles } from '../use-inference/running-double.js';

export function settleAll(
  sourceFile: SourceFile,
  result: Parameters<typeof settleInference>[1],
): boolean {
  const cellsChanged = settleCells(sourceFile);
  const fieldsChanged = settleStoredFields(sourceFile);
  const tagsChanged =
    settleTags(sourceFile) ||
    settleFunctionValues(sourceFile) ||
    settleLiteralClasses(sourceFile) ||
    fieldsChanged ||
    cellsChanged;
  if (!tagsChanged) refuseTaggedHostLayouts(sourceFile, result as CompileTsSourceResult);
  const othersChanged = settleInference(sourceFile, result) || tagsChanged;
  return settleRunningDoubles(sourceFile, othersChanged) || othersChanged;
}
