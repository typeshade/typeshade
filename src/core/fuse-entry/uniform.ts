import type { KernelFace } from '../host-kernel.js';

export function uniformFor(
  members: readonly {
    readonly k: KernelFace;
    readonly hosts: readonly unknown[];
    readonly range: { readonly start: number; readonly n: number };
  }[],
): Record<string, unknown> {
  const u: Record<string, unknown> = {};
  members.forEach((m, j) => {
    u[`c${j}__start`] = m.range.start;
    u[`c${j}__n`] = m.range.n;
    if (m.k.gpu?.loops[0]?.reduce !== undefined) {
      u[`c${j}__in`] = 0;
      u[`c${j}__out`] = 0;
    }
    m.k.params.forEach((p, i) => {
      if (p.k === 'value') u[`c${j}_${p.field ?? p.name}`] = m.hosts[i];
    });
  });
  return u;
}
