import type ts from 'typescript';
import { settleInference, settleLoweredStorageAccess } from '../storage-access.js';

export { settleLoweredStorageAccess };
import type { CompileTsSourceResult } from '../source-file.js';
import { refuseTaggedHostLayouts } from './host-layout.js';
import { settleTags } from './state.js';
import { settleFunctionValues } from '../function-values/state.js';
import { settleLiteralClasses } from '../object-classes/registry.js';

export function settleAll(
  sourceFile: ts.SourceFile,
  result: Parameters<typeof settleInference>[1],
): boolean {
  const tagsChanged =
    settleTags(sourceFile) || settleFunctionValues(sourceFile) || settleLiteralClasses(sourceFile);
  if (!tagsChanged) refuseTaggedHostLayouts(sourceFile, result as CompileTsSourceResult);
  return settleInference(sourceFile, result) || tagsChanged;
}
