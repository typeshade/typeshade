import { notMigrated } from '../service/not-migrated.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeRange, TypeshadeTextEdit } from '../types.js';

export function prepareRename(
  _view: ProgramView,
  _uri: string,
  _offset: number,
): { range: TypeshadeRange; placeholder: string } | undefined {
  return notMigrated('LS-3');
}

export function rename(
  _view: ProgramView,
  _uri: string,
  _offset: number,
  _newName: string,
): Readonly<Record<string, readonly TypeshadeTextEdit[]>> {
  return notMigrated('LS-3');
}
