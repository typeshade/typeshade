import { notMigrated } from '../service/not-migrated.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeLocation } from '../types.js';

export function getReferences(
  _view: ProgramView,
  _uri: string,
  _offset: number,
  _options?: { includeDeclaration?: boolean },
): readonly TypeshadeLocation[] {
  return notMigrated('LS-3');
}
