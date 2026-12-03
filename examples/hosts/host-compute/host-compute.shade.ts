"use typeshade";

/* @example
{
  "title": "Host: dispatch a compute entry",
  "blurb": "A compute entry whose `override` constants the host can change on each call: `WIDTH` selects the workgroup size and `GAIN` scales the output. `run()` uses the authored defaults. The extra `runSpecialized` in `host.ts` passes `{ constants }` to a direct call and to an entry inside `device.fuse()`, calculates the group count from the selected width, keeps the plan's arrays resident, reads the result and returns the dispatch report, which `check.ts` holds to what each tier does (Rule 8.24). WebGPU and the CPU tier use 32 lanes; WebGL2 keeps the default 64 lanes and still selects `GAIN`.",
  "renderable": false,
  "reason": "missing capabilities: storageBuffer, compute"
}
*/

const WIDTH: override<u32> = 64;
const GAIN: override<f32> = 1.;

declare const k: uniform<f32>;
declare const xs: storage<array<f32>>;
declare const ys: storage<array<f32>, "read_write">;

// One invocation for each element. The entry checks its own bound, as WGSL runs it: the host
// dispatches whole workgroups of WIDTH, including a partly occupied last group.
@compute([WIDTH])
export function scale(gid: builtin<"global_invocation_id">) {
  if (gid.x >= xs.length) {
    return;
  }
  ys[gid.x] = xs[gid.x] * k * GAIN;
}
