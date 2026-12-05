import type { ComputeProgram } from '../compute-programs.js';

export const OUT_OF_RANGE_PROGRAMS: Record<string, ComputeProgram> = {
  'a store and a load out of range, beside another buffer': {
    src: `"use typeshade";
declare const a: storage<array<u32>, "read_write">;
declare const b: storage<array<u32>, "read_write">;
declare const out: storage<array<u32>, "read_write">;
@compute([4, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  a[gid.x + 268435456] = gid.x + 100;
  a[u32(i32(gid.x) - 8)] = 101;
  a[gid.x + 4] = 102;
  out[gid.x] = a[gid.x + 268435456] + a[gid.x + 4] + a[gid.x] + b[gid.x] * 1000;
}
`,
    entry: 'main',
    workgroups: 1,
    bindings: () => ({ a: [1, 2, 3, 4], b: [11, 12, 13, 14], out: new Array(4).fill(0) }),
  },
  'a store past the last layer of a buffer': {
    src: `"use typeshade";
declare const a: storage<array<u32>, "read_write">;
@compute([4, 1, 1]) export function main(gid: builtin<"global_invocation_id">): void {
  a[gid.x + 4194304] = 7;
  a[gid.x] += 1;
}
`,
    entry: 'main',
    workgroups: 1,
    bindings: () => ({ a: [1, 2, 3, 4] }),
  },
  'a store and a load out of range in workgroup memory': {
    src: `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
let tile: workgroup<array<u32, 4>>;
@compute([4, 1, 1]) export function main(
  gid: builtin<"global_invocation_id">,
  li: builtin<"local_invocation_index">,
  wid: builtin<"workgroup_id">,
): void {
  tile[li] = gid.x + 1;
  workgroupBarrier();
  if (wid.x === 0) {
    tile[li + 4] = 900;
  }
  workgroupBarrier();
  out[gid.x] = tile[li] + tile[li + 4] * 1000;
}
`,
    entry: 'main',
    workgroups: 2,
    bindings: () => ({ out: new Array(8).fill(0) }),
  },
  'atomic operations out of range, in storage and in workgroup memory': {
    src: `"use typeshade";
declare const counts: storage<array<atomic<u32>>, "read_write">;
declare const out: storage<array<u32>, "read_write">;
let seen: workgroup<array<atomic<u32>, 2>>;
@compute([4, 1, 1]) export function main(
  gid: builtin<"global_invocation_id">,
  li: builtin<"local_invocation_index">,
): void {
  const past = atomicAdd(counts[gid.x + 8], 5);
  const beside = atomicAdd(seen[(li % 2) + 2], 7);
  const swapped = atomicCompareExchangeWeak(counts[gid.x + 268435456], 0, 9);
  atomicAdd(seen[li % 2], 1);
  atomicAdd(counts[gid.x % 4], 1);
  workgroupBarrier();
  const flag = swapped.exchanged ? u32(1000) : u32(0);
  out[gid.x] = past + beside * 10 + swapped.old_value + flag + atomicLoad(seen[li % 2]) * 100000;
}
`,
    entry: 'main',
    workgroups: 2,
    bindings: () => ({ counts: [0, 0, 0, 0], out: new Array(8).fill(0) }),
  },
};
