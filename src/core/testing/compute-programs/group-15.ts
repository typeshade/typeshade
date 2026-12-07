import type { ComputeProgram } from '../compute-programs.js';

export const GROUP_15_PROGRAMS: Record<string, ComputeProgram> = {
  'each storage atomic, a storage barrier and num_workgroups, per workgroup': {
    src: `"use typeshade";
declare const acc: storage<array<atomic<u32>>, "read_write">;
declare const out: storage<array<u32>, "read_write">;
@compute([4, 1, 1]) export function main(
  gid: builtin<"global_invocation_id">,
  li: builtin<"local_invocation_index">,
  wid: builtin<"workgroup_id">,
  nwg: builtin<"num_workgroups">,
): void {
  const b = wid.x * 6;
  const bit = u32(1) << li;
  atomicAnd(acc[b], ~bit);
  atomicOr(acc[b + 1], bit);
  atomicXor(acc[b + 2], bit | 16);
  atomicSub(acc[b + 3], li + 1);
  atomicMin(acc[b + 4], li + wid.x + 10);
  atomicExchange(acc[b + 5], wid.x + 7);
  storageBarrier();
  out[gid.x * 2] = atomicLoad(acc[b + li]);
  out[gid.x * 2 + 1] = atomicLoad(acc[b + li + 2]) + nwg.x * 1000;
}
`,
    entry: 'main',
    workgroups: 2,
    bindings: () => ({
      acc: [255, 0, 0, 100, 50, 3, 255, 0, 0, 100, 50, 3],
      out: new Array(16).fill(0),
    }),
  },
};
