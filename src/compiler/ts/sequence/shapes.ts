import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';

export function isHandle(t: ShaderType): boolean {
  return (
    t.kind === 'texture' ||
    t.kind === 'storage-texture' ||
    t.kind === 'depth-texture' ||
    t.kind === 'sampler' ||
    t.kind === 'sampler-comparison' ||
    t.kind === 'void'
  );
}

export function isPlace(e: Expr): boolean {
  if (e.op === 'varref' || e.op === 'param') return true;
  if (e.op === 'member' || e.op === 'index') return isPlace(e.base);
  return false;
}
