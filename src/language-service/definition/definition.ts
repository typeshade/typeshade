import { notMigrated } from '../service/not-migrated.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeLocation } from '../types.js';

export function getDefinition(
  _view: ProgramView,
  _uri: string,
  _offset: number,
): readonly TypeshadeLocation[] {
  return notMigrated('LS-2');
}
