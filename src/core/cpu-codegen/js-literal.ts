import { treeIdentity } from '../kernel-tree.js';
import type { LoopReduction } from '../passes/parallel-loop.js';

export class CodegenUnsupported extends Error {}

export function jsNum(v: number | boolean): string {
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Infinity';
  if (v === -Infinity) return '-Infinity';
  if (Object.is(v, -0)) return '-0';
  return String(v);
}

export function identityJs(r: LoopReduction): string {
  const t = r.type;
  const scalar =
    t.kind === 'scalar'
      ? t.scalar
      : t.kind === 'vec'
        ? t.elem
        : t.kind === 'f64' || t.kind === 'vec64'
          ? 'f64'
          : undefined;
  if (scalar === undefined) throw new CodegenUnsupported(`a ${t.kind} reduction`);
  const one = jsNum(treeIdentity(r.op, scalar));
  return t.kind === 'vec' || t.kind === 'vec64'
    ? `[${new Array<string>(t.n).fill(one).join(', ')}]`
    : one;
}
