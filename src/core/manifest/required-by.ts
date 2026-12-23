import type { ModuleDecl } from '../ir/nodes.js';
import { moduleFileOf } from '../host-module-file.js';
import type { Pack } from '../manifest-types.js';

export function requiredBy(
  m: ModuleDecl,
  requires: NonNullable<Pack['requires']>,
): Pick<Pack, 'requires' | 'file'> {
  if (requires.length === 0) return {};
  const file = moduleFileOf(m);
  return { requires, ...(file !== undefined ? { file } : {}) };
}
