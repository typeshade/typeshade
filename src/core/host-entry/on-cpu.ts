import type { CpuValue } from '../cpu-runtime.js';
import type { ComputeEntry } from '../host-entry.js';
import { boxed, isBuffer } from './binding-kinds.js';
import { copy, fromCpu, toCpu } from './cpu-values.js';
import type { GeneratedCpu } from './generated-cpu.js';

export function onCpu(
  cpu: GeneratedCpu,
  e: ComputeEntry,
  values: Record<string, unknown>,
  wg: readonly [number, number, number],
): void {
  for (const b of e.bindings)
    if (isBuffer(b)) cpu.$.bindings[b.name] = toCpu(b.layout, values[b.name], boxed(b));
  const fn = cpu.F[e.fn]!;
  const init = cpu.F['$initPrivates'];
  const [sx, sy, sz] = e.wg;
  try {
    for (let wz = 0; wz < wg[2]; wz++)
      for (let wy = 0; wy < wg[1]; wy++)
        for (let wx = 0; wx < wg[0]; wx++) {
          for (const [name, zero] of Object.entries(e.workgroupZero)) cpu.$.vars[name] = copy(zero);
          for (let lz = 0; lz < sz; lz++)
            for (let ly = 0; ly < sy; ly++)
              for (let lx = 0; lx < sx; lx++) {
                const lid = [lx, ly, lz];
                const wid = [wx, wy, wz];
                const gid = [wx * sx + lx, wy * sy + ly, wz * sz + lz];
                const args = e.params.map((p): CpuValue => {
                  switch (p) {
                    case 'global_invocation_id':
                      return [...gid] as CpuValue;
                    case 'local_invocation_id':
                      return [...lid] as CpuValue;
                    case 'local_invocation_index':
                      return (lz * sy * sx + ly * sx + lx) as CpuValue;
                    case 'workgroup_id':
                      return [...wid] as CpuValue;
                    case 'num_workgroups':
                      return [...wg] as CpuValue;
                    default:
                      return 0 as CpuValue;
                  }
                });
                init?.();
                cpu.$.invocation = gid;
                fn(...args);
              }
        }
  } finally {
    cpu.$.invocation = undefined;
  }
  for (const b of e.bindings)
    if (isBuffer(b) && b.writes)
      fromCpu(b.layout, cpu.$.bindings[b.name]!, values[b.name], boxed(b));
}
