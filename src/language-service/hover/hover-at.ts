import { notMigrated } from '../service/not-migrated.js';
import type { DocumentAnalysis } from '../service/types.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeHover } from '../types.js';
import type { HoverPrograms } from './types.js';

export function getHover(
  _view: ProgramView,
  _uri: string,
  _offset: number,
  _analysis: DocumentAnalysis,
  _programs: HoverPrograms,
): TypeshadeHover | undefined {
  return notMigrated('LS-2');
}
