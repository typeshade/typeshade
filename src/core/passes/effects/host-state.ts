import type { ModuleDecl } from '../../ir/index.js';
import { externFnsOf } from '../../ir/host-functions.js';
import { fnWrites, type FnWrites } from '../effects.js';

export function hostWrites(m: ModuleDecl): FnWrites | undefined {
  return externFnsOf(m).length === 0 ? undefined : fnWrites(m);
}
