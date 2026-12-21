import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { notMigrated } from '../service/not-migrated.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeDocumentSymbol } from '../types.js';

export function getDocumentSymbols(
  _view: ProgramView,
  _uri: string,
  _analysis: CompileTsSourceResult,
): readonly TypeshadeDocumentSymbol[] {
  return notMigrated('LS-3');
}
