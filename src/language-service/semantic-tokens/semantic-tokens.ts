import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { notMigrated } from '../service/not-migrated.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeRange, TypeshadeSemanticToken } from '../types.js';

export function getSemanticTokens(
  _view: ProgramView,
  _uri: string,
  _analysis: CompileTsSourceResult,
  _range?: TypeshadeRange,
): readonly TypeshadeSemanticToken[] {
  return notMigrated('LS-4');
}
