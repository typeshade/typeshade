import type { ModuleDecl, StructDecl } from '../ir/nodes.js';
import type { WorkgroupVar } from '../workgroup-memory.js';
import { typeLayout } from './layout.js';

export const workgroupVarsOf = (
  m: ModuleDecl,
  touched: ReadonlySet<string>,
  structs: ReadonlyMap<string, StructDecl>,
): WorkgroupVar[] =>
  (m.vars ?? [])
    .filter((v) => v.space === 'workgroup' && touched.has(v.name))
    .map((v) => ({
      name: v.name,
      size: typeLayout(v.type, 'std430', structs).size,
      ...(v.type.kind === 'array' && v.type.sizeOverride !== undefined
        ? { override: v.type.sizeOverride }
        : {}),
    }));
