import { notMigrated } from '../service/not-migrated.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeCompletionItem } from '../types.js';

export function getCompletions(
  _view: ProgramView,
  _uri: string,
  _offset: number,
): readonly TypeshadeCompletionItem[] {
  return notMigrated('LS-4');
}
