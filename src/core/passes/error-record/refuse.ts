import type { ModuleDecl } from '../../ir/index.js';
import { hasCheck } from './rewrite.js';

export function refuseCheckedManifest(m: ModuleDecl, caller: string): void {
  if (m.funcs.some((f) => hasCheck(f.body)))
    throw new TypeError(
      `${caller}(): a program with an unproved "as" cast is not supported yet in a manifest (change 0161): the manifest has no error record.`,
    );
}
