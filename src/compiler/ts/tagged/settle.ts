import type ts from 'typescript';
import { settleInference, settleLoweredStorageAccess } from '../storage-access.js';

export { settleLoweredStorageAccess };
import { settleTags } from './state.js';

export function settleAll(
  sourceFile: ts.SourceFile,
  result: Parameters<typeof settleInference>[1],
): boolean {
  const tagsChanged = settleTags(sourceFile);
  return settleInference(sourceFile, result) || tagsChanged;
}
