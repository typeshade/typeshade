import type { ModuleDecl } from '../../core/ir/nodes.js';
import { moduleFileOf } from '../../core/host-module-file.js';
import type { Pack } from '../../core/manifest-types.js';

export function withModuleFile(pack: Pack, m: ModuleDecl): Pack {
  const file = moduleFileOf(m);
  if (pack.requires === undefined || file === undefined) return pack;
  const { ir, ...rest } = pack;
  return { ...rest, file, ...(ir !== undefined ? { ir } : {}) };
}
