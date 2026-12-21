import { notMigrated } from '../service/not-migrated.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSignatureHelp } from '../types.js';

export function getSignatureHelp(
  _view: ProgramView,
  _uri: string,
  _offset: number,
): TypeshadeSignatureHelp | undefined {
  return notMigrated('LS-3');
}
