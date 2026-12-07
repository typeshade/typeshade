import type { FuncDecl } from '../../ir/nodes.js';

type Param = FuncDecl['params'][number];

export function plainParam(q: Param): Param {
  return { name: q.name, type: q.type, ...(q.mode !== undefined ? { mode: q.mode } : {}) };
}
