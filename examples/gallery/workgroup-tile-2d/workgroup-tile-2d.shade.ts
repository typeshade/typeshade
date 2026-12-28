"use typeshade";

// A two-dimensional workgroup (§3). `@compute([SIDE, SIDE])` gives each workgroup an 8x8 grid of
// invocations, emitted as `@workgroup_size(8, 8)`, so `global_invocation_id.xy` is the pixel
// and `local_invocation_id.xy` its place in the tile. The host dispatches
// `ceil(width / 8) x ceil(height / 8)` workgroups, the extents `reflect()` reports as
// `workgroupShape: [8, 8, 1]`.
//
// The kernel is the shape an image filter takes: load the tile into workgroup memory, wait for
// every invocation of the tile at the barrier, then read the neighbours' slots. The barrier
// sits in uniform control flow, so a pixel past the image edge is clamped rather than
// returned from, and only the final store is guarded.
//
// `TILE` is computed from `SIDE`, and it names the length of the array (§63): one number says the
// size of the workgroup, of its memory and of the step between two rows.
//
// GLSL ES 3.00 has no compute stage, so like `workgroup-scratch` `compile()` emits WGSL and no
// GLSL text for this module. The WebGL2 tier still runs the entry as a pass program (Rule 11.8).

declare const size: uniform<vec2u>;
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;

const SIDE: u32 = 8;
const TILE = SIDE * SIDE;

let tile: workgroup<array<f32, TILE>>;

@compute([SIDE, SIDE])
export function blur(
  gid: builtin<"global_invocation_id">,
  lid: builtin<"local_invocation_id">,
  li: builtin<"local_invocation_index">,
): void {
  const x: u32 = min(gid.x, size.x - 1);
  const y: u32 = min(gid.y, size.y - 1);
  tile[li] = src[y * size.x + x];
  workgroupBarrier();

  const left: u32 = max(lid.x, 1) - 1;
  const right: u32 = min(lid.x + 1, SIDE - 1);
  const up: u32 = max(lid.y, 1) - 1;
  const down: u32 = min(lid.y + 1, SIDE - 1);
  const sum =
    tile[li] +
    tile[lid.y * SIDE + left] +
    tile[lid.y * SIDE + right] +
    tile[up * SIDE + lid.x] +
    tile[down * SIDE + lid.x];
  if (gid.x < size.x && gid.y < size.y) {
    dst[gid.y * size.x + gid.x] = sum / 5;
  }
}
